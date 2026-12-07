-- ============================================================================
-- SQUAD HUB (v2) — Profile ekipy, konta Main/Smurf, rangi, historia LP,
-- Live Match z LP Average, Duo Synergy.
-- Wklej w Supabase -> SQL Editor -> Run. Nie rusza Int Listy ani hasła ekipy.
-- ============================================================================

-- 1. Profile kolegów
create table if not exists public.squad_members (
  id uuid primary key default gen_random_uuid(),
  nickname text unique not null,
  role_main text not null default 'FILL',
  avatar_champion_id integer not null default 157,
  pin_hash text,
  avatar_icon_id integer,
  avatar_custom_url text,
  banner_champion_id integer,
  banner_skin_id integer,
  banner_skin_name text,
  created_at timestamptz not null default now()
);
alter table public.squad_members add column if not exists avatar_icon_id integer;
alter table public.squad_members add column if not exists avatar_custom_url text;
alter table public.squad_members add column if not exists banner_champion_id integer;
alter table public.squad_members add column if not exists banner_skin_id integer;
alter table public.squad_members add column if not exists banner_skin_name text;
alter table public.squad_members enable row level security;

drop policy if exists "Team full access on squad_members" on public.squad_members;
create policy "Team full access on squad_members"
  on public.squad_members for all to anon, authenticated
  using (public.is_team_member()) with check (public.is_team_member());

-- 2. Konta Riot przypięte do profilu
create table if not exists public.riot_accounts (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.squad_members(id) on delete cascade,
  puuid text unique,
  game_name text not null,
  tag_line text not null,
  region text not null default 'EUNE',
  account_kind text not null default 'MAIN' check (account_kind in ('MAIN', 'SMURF', 'ALT')),
  profile_icon_id integer not null default 29,
  summoner_level integer not null default 0,
  solo_tier text not null default 'UNRANKED',
  solo_division text not null default '',
  solo_lp integer not null default 0,
  solo_wins integer not null default 0,
  solo_losses integer not null default 0,
  solo_lp_total integer not null default -1,
  peak_lp_total integer not null default -1,
  flex_tier text not null default 'UNRANKED',
  flex_division text not null default '',
  flex_lp integer not null default 0,
  live_status text not null default 'OFFLINE',
  live_match jsonb,
  live_updated_at timestamptz not null default now(),
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.riot_accounts enable row level security;

create index if not exists idx_riot_accounts_member_id on public.riot_accounts (member_id);

drop policy if exists "Team full access on riot_accounts" on public.riot_accounts;
create policy "Team full access on riot_accounts"
  on public.riot_accounts for all to anon, authenticated
  using (public.is_team_member()) with check (public.is_team_member());

-- 3. Historia LP (wykresy, bilans dnia, kalkulator MMR)
create table if not exists public.lp_snapshots (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.riot_accounts(id) on delete cascade,
  tier text not null,
  division text not null default '',
  lp integer not null default 0,
  lp_total integer not null,
  delta_lp integer not null default 0,
  games_delta integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  recorded_at timestamptz not null default now()
);
alter table public.lp_snapshots enable row level security;

create index if not exists idx_lp_snapshots_account_time on public.lp_snapshots (account_id, recorded_at desc);

drop policy if exists "Team full access on lp_snapshots" on public.lp_snapshots;
create policy "Team full access on lp_snapshots"
  on public.lp_snapshots for all to anon, authenticated
  using (public.is_team_member()) with check (public.is_team_member());

-- 4. Mecze (1 wiersz = 1 gracz ekipy w 1 meczu) -> Duo Synergy, streaki, top championy
create table if not exists public.match_entries (
  game_id bigint not null,
  puuid text not null,
  queue_id integer not null default 420,
  played_at timestamptz not null,
  duration_sec integer not null default 0,
  team_id integer not null default 100,
  champion_id integer not null default 0,
  win boolean not null default false,
  kills integer not null default 0,
  deaths integer not null default 0,
  assists integer not null default 0,
  cs integer not null default 0,
  primary key (game_id, puuid)
);
alter table public.match_entries enable row level security;

create index if not exists idx_match_entries_played_at on public.match_entries (played_at desc);
create index if not exists idx_match_entries_puuid on public.match_entries (puuid);

drop policy if exists "Team full access on match_entries" on public.match_entries;
create policy "Team full access on match_entries"
  on public.match_entries for all to anon, authenticated
  using (public.is_team_member()) with check (public.is_team_member());

-- 5. RPC: atomowa synchronizacja rangi (blokuje wiersz -> brak duplikatów,
--    gdy kilku kumpli ma apkę włączoną jednocześnie)
create or replace function public.sync_account_rank(
  p_account_id uuid,
  p_game_name text,
  p_tag_line text,
  p_icon integer,
  p_level integer,
  p_tier text,
  p_division text,
  p_lp integer,
  p_wins integer,
  p_losses integer,
  p_lp_total integer,
  p_flex_tier text,
  p_flex_division text,
  p_flex_lp integer
)
returns jsonb
language plpgsql
security invoker
as $fn$
declare
  v_acc public.riot_accounts%rowtype;
  v_new_games integer := coalesce(p_wins, 0) + coalesce(p_losses, 0);
  v_games_delta integer;
  v_delta integer := 0;
  v_changed boolean := false;
begin
  if not public.is_team_member() then
    raise exception 'Brak autoryzacji: nieprawidłowy Kod Ekipy.';
  end if;

  select * into v_acc from public.riot_accounts where id = p_account_id for update;
  if v_acc.id is null then
    raise exception 'Nie znaleziono konta.';
  end if;

  v_games_delta := v_new_games - (v_acc.solo_wins + v_acc.solo_losses);

  -- Odrzuć nieświeże dane (mniej gier niż zapisane), chyba że reset sezonu (0 gier)
  if v_games_delta < 0 and v_new_games > 0 then
    return jsonb_build_object('changed', false, 'stale', true);
  end if;

  if p_lp_total <> v_acc.solo_lp_total or v_games_delta <> 0 or p_tier <> v_acc.solo_tier then
    v_changed := true;
    if v_acc.solo_lp_total >= 0 and p_lp_total >= 0 then
      v_delta := p_lp_total - v_acc.solo_lp_total;
    end if;

    insert into public.lp_snapshots (account_id, tier, division, lp, lp_total, delta_lp, games_delta, wins, losses)
    values (v_acc.id, p_tier, coalesce(p_division, ''), coalesce(p_lp, 0), p_lp_total, v_delta,
            greatest(v_games_delta, 0), coalesce(p_wins, 0), coalesce(p_losses, 0));
  end if;

  update public.riot_accounts set
    game_name = coalesce(nullif(trim(p_game_name), ''), game_name),
    tag_line = coalesce(nullif(trim(p_tag_line), ''), tag_line),
    profile_icon_id = coalesce(p_icon, profile_icon_id),
    summoner_level = coalesce(p_level, summoner_level),
    solo_tier = p_tier,
    solo_division = coalesce(p_division, ''),
    solo_lp = coalesce(p_lp, 0),
    solo_wins = coalesce(p_wins, 0),
    solo_losses = coalesce(p_losses, 0),
    solo_lp_total = p_lp_total,
    peak_lp_total = greatest(peak_lp_total, p_lp_total),
    flex_tier = coalesce(p_flex_tier, 'UNRANKED'),
    flex_division = coalesce(p_flex_division, ''),
    flex_lp = coalesce(p_flex_lp, 0),
    last_synced_at = now()
  where id = v_acc.id;

  return jsonb_build_object(
    'changed', v_changed,
    'delta', v_delta,
    'games_delta', v_games_delta,
    'old_tier', v_acc.solo_tier,
    'old_division', v_acc.solo_division,
    'old_lp_total', v_acc.solo_lp_total,
    'new_tier', p_tier,
    'new_division', coalesce(p_division, ''),
    'new_lp_total', p_lp_total
  );
end;
$fn$;
