-- ============================================================================
-- INT LISTA (Reveal Companion) — Schemat bazy danych Supabase (PostgreSQL)
-- ============================================================================

create extension if not exists pgcrypto;

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create table if not exists app_private.settings (
  key text primary key,
  value text not null
);
alter table app_private.settings enable row level security;
revoke all on all tables in schema app_private from public, anon, authenticated;

-- >>> ZMIEŃ HASŁO EKIPY TUTAJ <<<
insert into app_private.settings (key, value)
values ('team_secret', 'twoje-tajne-haslo-ekipy')
on conflict (key) do update set value = excluded.value;

create or replace function public.is_team_member()
returns boolean
language plpgsql
security definer
stable
set search_path = public, app_private
as $fn$
declare
  req_headers json;
  provided_secret text;
  expected_secret text;
begin
  begin
    req_headers := current_setting('request.headers', true)::json;
    provided_secret := req_headers ->> 'x-team-secret';
  exception when others then
    return false;
  end;

  select value into expected_secret
  from app_private.settings
  where key = 'team_secret';

  return provided_secret is not null
     and expected_secret is not null
     and provided_secret = expected_secret;
end;
$fn$;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  puuid text unique,
  game_name text not null,
  tag_line text not null,
  region text default 'EUNE',
  previous_aliases jsonb not null default '[]'::jsonb,
  encounters_count integer not null default 1,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_players_puuid on public.players (puuid) where puuid is not null;
create index if not exists idx_players_riot_id_lower on public.players (lower(game_name), lower(tag_line));

create table if not exists public.player_notes (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  tag text not null check (tag in ('INT', 'AFK', 'DODGE', 'TOXIC', 'TROLL', 'INFO')),
  severity smallint not null default 2 check (severity between 1 and 3),
  reason text not null,
  champion_played text,
  added_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_player_notes_player_id on public.player_notes (player_id);
create index if not exists idx_player_notes_created_at on public.player_notes (created_at desc);

alter table public.players enable row level security;
alter table public.player_notes enable row level security;

drop policy if exists "Team full access on players" on public.players;
create policy "Team full access on players"
  on public.players
  for all
  to anon, authenticated
  using (public.is_team_member())
  with check (public.is_team_member());

drop policy if exists "Team full access on player_notes" on public.player_notes;
create policy "Team full access on player_notes"
  on public.player_notes
  for all
  to anon, authenticated
  using (public.is_team_member())
  with check (public.is_team_member());

create or replace function public.upsert_player_and_note(
  p_puuid text,
  p_game_name text,
  p_tag_line text,
  p_region text,
  p_tag text,
  p_severity smallint,
  p_reason text,
  p_champion_played text,
  p_added_by text
)
returns uuid
language plpgsql
security invoker
as $fn$
declare
  v_player public.players%rowtype;
  v_clean_puuid text := nullif(trim(coalesce(p_puuid, '')), '');
  v_clean_name text := trim(p_game_name);
  v_clean_tag text := upper(replace(trim(p_tag_line), '#', ''));
  v_old_alias text;
  v_note_id uuid;
begin
  if not public.is_team_member() then
    raise exception 'Brak autoryzacji: nieprawidłowy Kod Ekipy (x-team-secret).';
  end if;

  if v_clean_puuid is not null then
    select * into v_player from public.players where puuid = v_clean_puuid limit 1;
  end if;

  if v_player.id is null then
    select * into v_player
    from public.players
    where lower(game_name) = lower(v_clean_name)
      and lower(tag_line) = lower(v_clean_tag)
      and (puuid is null or v_clean_puuid is null or puuid = v_clean_puuid)
    limit 1;
  end if;

  if v_player.id is null then
    insert into public.players (puuid, game_name, tag_line, region)
    values (v_clean_puuid, v_clean_name, v_clean_tag, coalesce(nullif(p_region, ''), 'EUNE'))
    returning * into v_player;
  else
    v_old_alias := v_player.game_name || '#' || v_player.tag_line;
    if lower(v_player.game_name) <> lower(v_clean_name)
       or lower(v_player.tag_line) <> lower(v_clean_tag) then
      if not (v_player.previous_aliases @> to_jsonb(array[v_old_alias])) then
        v_player.previous_aliases := v_player.previous_aliases || to_jsonb(v_old_alias);
      end if;
    end if;

    update public.players
    set puuid = coalesce(public.players.puuid, v_clean_puuid),
        game_name = v_clean_name,
        tag_line = v_clean_tag,
        previous_aliases = v_player.previous_aliases,
        last_seen_at = now(),
        updated_at = now()
    where id = v_player.id;
  end if;

  insert into public.player_notes (
    player_id, tag, severity, reason, champion_played, added_by
  )
  values (
    v_player.id, p_tag, p_severity, trim(p_reason), nullif(trim(coalesce(p_champion_played, '')), ''), trim(p_added_by)
  )
  returning id into v_note_id;

  return v_note_id;
end;
$fn$;

create or replace function public.check_and_sync_lobby(p_candidates jsonb)
returns jsonb
language plpgsql
security invoker
as $fn$
declare
  item jsonb;
  v_puuid text;
  v_name text;
  v_tag text;
  v_player public.players%rowtype;
  v_old_alias text;
  v_matched_ids uuid[] := array[]::uuid[];
  v_result jsonb;
begin
  if not public.is_team_member() then
    raise exception 'Brak autoryzacji: nieprawidłowy Kod Ekipy (x-team-secret).';
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_candidates, '[]'::jsonb))
  loop
    v_puuid := nullif(trim(coalesce(item ->> 'puuid', '')), '');
    v_name := trim(coalesce(item ->> 'gameName', ''));
    v_tag := upper(replace(trim(coalesce(item ->> 'tagLine', '')), '#', ''));
    v_player := null;

    if v_puuid is not null then
      select * into v_player from public.players where puuid = v_puuid limit 1;
    end if;

    if v_player.id is null and v_name <> '' and v_tag <> '' then
      select * into v_player
      from public.players
      where lower(game_name) = lower(v_name)
        and lower(tag_line) = lower(v_tag)
      limit 1;
    end if;

    if v_player.id is not null then
      v_old_alias := v_player.game_name || '#' || v_player.tag_line;

      if v_name <> '' and v_tag <> '' and (
        lower(v_player.game_name) <> lower(v_name) or lower(v_player.tag_line) <> lower(v_tag)
      ) then
        if not (v_player.previous_aliases @> to_jsonb(array[v_old_alias])) then
          v_player.previous_aliases := v_player.previous_aliases || to_jsonb(v_old_alias);
        end if;

        update public.players
        set puuid = coalesce(public.players.puuid, v_puuid),
            game_name = v_name,
            tag_line = v_tag,
            previous_aliases = v_player.previous_aliases,
            encounters_count = public.players.encounters_count + 1,
            last_seen_at = now(),
            updated_at = now()
        where id = v_player.id;
      else
        update public.players
        set puuid = coalesce(public.players.puuid, v_puuid),
            encounters_count = public.players.encounters_count + 1,
            last_seen_at = now(),
            updated_at = now()
        where id = v_player.id;
      end if;

      v_matched_ids := array_append(v_matched_ids, v_player.id);
    end if;
  end loop;

  select coalesce(jsonb_agg(row_to_json(q)), '[]'::jsonb)
  into v_result
  from (
    select
      p.id,
      p.puuid,
      p.game_name,
      p.tag_line,
      p.region,
      p.previous_aliases,
      p.encounters_count,
      p.last_seen_at,
      p.created_at,
      coalesce(
        (
          select jsonb_agg(row_to_json(n) order by n.severity desc, n.created_at desc)
          from public.player_notes n
          where n.player_id = p.id
        ),
        '[]'::jsonb
      ) as notes
    from public.players p
    where p.id = any(v_matched_ids)
  ) q;

  return v_result;
end;
$fn$;

do $fn$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'players'
  ) then
    alter publication supabase_realtime add table public.players;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'player_notes'
  ) then
    alter publication supabase_realtime add table public.player_notes;
  end if;
end $fn$;
