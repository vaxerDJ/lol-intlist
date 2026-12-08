import {
  AccountKind,
  AppSettings,
  LcuSnapshot,
  LiveStatus,
  LpSnapshot,
  MatchEntry,
  RiotAccount,
  SquadData,
  SquadMember,
} from "../types";
import { getSupabaseClient, notifyTeamBroadcast } from "./supabase";
import { formatRank, formatRankShort, rankStep } from "./ranks";
import {
  asNum,
  asObj,
  asStr,
  buildLiveMatchPayload,
  parseMatchHistory,
  parseRankedStats,
} from "./lcuData";
import {
  lcuGet,
  lookupRiotId,
  sendDiscordNotification,
} from "./tauriBridge";

const LOCAL_SQUAD_STORAGE_KEY = "squad_hub_local_v1";

interface PackedProfileMeta {
  ai?: number; // avatar_icon_id
  au?: string; // avatar_custom_url
  atu?: string; // avatar_tile_url
  bc?: number; // banner_champion_id
  bs?: number; // banner_skin_id
  bn?: string; // banner_skin_name
  bsu?: string; // banner_splash_url
}

export interface AccountSyncResult {
  accountId: string;
  riotId: string;
  ok: boolean;
  status: "SYNCED" | "UNRANKED" | "NO_PUUID" | "NO_RANKED_DATA" | "DB_ERROR";
  rankLabel: string;
  detail: string;
}

export function normalizeMemberRow(raw: Record<string, unknown>): SquadMember {
  const rawRoleStr = String(raw.role_main ?? "FILL");
  let cleanRole = rawRoleStr;
  let packed: PackedProfileMeta = {};

  const sepIdx = rawRoleStr.indexOf("||");
  if (sepIdx >= 0) {
    cleanRole = rawRoleStr.slice(0, sepIdx) || "FILL";
    try {
      packed = JSON.parse(rawRoleStr.slice(sepIdx + 2)) as PackedProfileMeta;
    } catch {
      packed = {};
    }
  }

  const avatarChamp = Number(raw.avatar_champion_id ?? 157) || 157;
  const defaultBannerChamp =
    avatarChamp >= 1000 ? Math.floor(avatarChamp / 1000) : avatarChamp;

  const avatarIcon =
    raw.avatar_icon_id !== undefined && raw.avatar_icon_id !== null
      ? Number(raw.avatar_icon_id)
      : packed.ai ?? 0;

  const avatarCustom =
    typeof raw.avatar_custom_url === "string" && raw.avatar_custom_url.trim()
      ? raw.avatar_custom_url.trim()
      : packed.au || null;

  const avatarTileUrl =
    typeof raw.avatar_tile_url === "string" && raw.avatar_tile_url.trim()
      ? raw.avatar_tile_url.trim()
      : packed.atu || null;

  const bannerChamp =
    raw.banner_champion_id !== undefined &&
    raw.banner_champion_id !== null &&
    Number(raw.banner_champion_id) > 0
      ? Number(raw.banner_champion_id)
      : packed.bc && packed.bc > 0
      ? packed.bc
      : defaultBannerChamp;

  const bannerSkin =
    raw.banner_skin_id !== undefined &&
    raw.banner_skin_id !== null &&
    Number(raw.banner_skin_id) >= 1000
      ? Number(raw.banner_skin_id)
      : packed.bs && packed.bs >= 1000
      ? packed.bs
      : avatarChamp >= 1000 && Math.floor(avatarChamp / 1000) === bannerChamp
      ? avatarChamp
      : bannerChamp * 1000;

  const bannerSkinName =
    typeof raw.banner_skin_name === "string" && raw.banner_skin_name.trim()
      ? raw.banner_skin_name.trim()
      : packed.bn || null;

  const bannerSplashUrl =
    typeof raw.banner_splash_url === "string" && raw.banner_splash_url.trim()
      ? raw.banner_splash_url.trim()
      : packed.bsu || null;

  return {
    id: String(raw.id ?? ""),
    nickname: String(raw.nickname ?? ""),
    role_main: cleanRole,
    avatar_champion_id: avatarChamp,
    avatar_icon_id: avatarIcon > 0 ? avatarIcon : null,
    avatar_custom_url: avatarCustom,
    avatar_tile_url: avatarTileUrl,
    banner_champion_id: bannerChamp,
    banner_skin_id: bannerSkin,
    banner_skin_name: bannerSkinName,
    banner_splash_url: bannerSplashUrl,
    pin_hash:
      typeof raw.pin_hash === "string" && raw.pin_hash ? raw.pin_hash : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

function packRoleWithProfileMeta(
  cleanRole: string,
  meta: PackedProfileMeta
): string {
  const compact: PackedProfileMeta = {};
  if (meta.ai && meta.ai > 0) compact.ai = meta.ai;
  if (meta.au && meta.au.trim()) compact.au = meta.au.trim();
  if (meta.atu && meta.atu.trim()) compact.atu = meta.atu.trim();
  if (meta.bc && meta.bc > 0) compact.bc = meta.bc;
  if (meta.bs && meta.bs >= 1000) compact.bs = meta.bs;
  if (meta.bn && meta.bn.trim()) compact.bn = meta.bn.trim();
  if (meta.bsu && meta.bsu.trim()) compact.bsu = meta.bsu.trim();

  if (Object.keys(compact).length === 0) return cleanRole || "FILL";
  return `${cleanRole || "FILL"}||${JSON.stringify(compact)}`;
}

// ============================================================================
// Prosty skrót PIN-u (chroni przed przypadkowym skasowaniem profilu przez kolegów)
// ============================================================================
export function hashPin(pin: string): string {
  const clean = pin.trim();
  if (!clean) return "";
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `pin_${(h >>> 0).toString(16)}`;
}

const EMPTY_LOCAL_SQUAD: SquadData = {
  members: [],
  accounts: [],
  snapshots: [],
  entries: [],
};

function loadLocalSquad(): SquadData {
  try {
    const raw = localStorage.getItem(LOCAL_SQUAD_STORAGE_KEY);
    if (!raw) return { ...EMPTY_LOCAL_SQUAD };
    const parsed = JSON.parse(raw) as SquadData;
    return {
      members: (parsed.members ?? []).map((m) =>
        normalizeMemberRow(m as unknown as Record<string, unknown>)
      ),
      accounts: parsed.accounts ?? [],
      snapshots: parsed.snapshots ?? [],
      entries: parsed.entries ?? [],
    };
  } catch {
    return { ...EMPTY_LOCAL_SQUAD };
  }
}

function saveLocalSquad(data: SquadData): void {
  localStorage.setItem(LOCAL_SQUAD_STORAGE_KEY, JSON.stringify(data));
}

// ============================================================================
// Pobieranie pełnego stanu Squad Huba
// ============================================================================
export async function fetchSquadData(settings: AppSettings): Promise<SquadData> {
  const client = getSupabaseClient(settings);
  if (!client) {
    return loadLocalSquad();
  }

  const [mRes, aRes, sRes, eRes] = await Promise.all([
    client.from("squad_members").select("*").order("created_at", { ascending: true }),
    client.from("riot_accounts").select("*").order("solo_lp_total", { ascending: false }),
    client
      .from("lp_snapshots")
      .select("*")
      .gte("recorded_at", new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString())
      .order("recorded_at", { ascending: true }),
    client
      .from("match_entries")
      .select("*")
      .order("played_at", { ascending: false })
      .limit(400),
  ]);

  // Jeśli użytkownik nie odpalił jeszcze upgrade_squad_hub.sql, zwróć czytelny błąd
  if (mRes.error) {
    throw new Error(
      `Brak nowych tabel Squad Huba w Supabase (${mRes.error.message}). Wklej plik supabase/upgrade_squad_hub.sql w SQL Editorze!`
    );
  }

  return {
    members: ((mRes.data ?? []) as Array<Record<string, unknown>>).map(
      normalizeMemberRow
    ),
    accounts: (aRes.data ?? []) as RiotAccount[],
    snapshots: (sRes.data ?? []) as LpSnapshot[],
    entries: (eRes.data ?? []) as MatchEntry[],
  };
}

// ============================================================================
// Tworzenie / usuwanie profili i kont Riot
// ============================================================================
export async function createSquadMember(
  settings: AppSettings,
  input: {
    nickname: string;
    roleMain: string;
    avatarChampionId: number;
    pinCode?: string;
  }
): Promise<SquadMember> {
  const nickname = input.nickname.trim();
  const pinHash = input.pinCode?.trim() ? hashPin(input.pinCode) : null;
  const client = getSupabaseClient(settings);

  if (client) {
    const { data, error } = await client
      .from("squad_members")
      .insert({
        nickname,
        role_main: input.roleMain || "FILL",
        avatar_champion_id: input.avatarChampionId || 157,
        pin_hash: pinHash,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    notifyTeamBroadcast();
    return normalizeMemberRow(data as unknown as Record<string, unknown>);
  }

  const local = loadLocalSquad();
  const baseChamp =
    input.avatarChampionId >= 1000
      ? Math.floor(input.avatarChampionId / 1000)
      : input.avatarChampionId || 157;
  const created: SquadMember = {
    id: `m-${Date.now()}`,
    nickname,
    role_main: input.roleMain || "FILL",
    avatar_champion_id: input.avatarChampionId || 157,
    avatar_icon_id: null,
    avatar_custom_url: null,
    banner_champion_id: baseChamp,
    banner_skin_id:
      input.avatarChampionId >= 1000 ? input.avatarChampionId : baseChamp * 1000,
    banner_skin_name: null,
    pin_hash: pinHash,
    created_at: new Date().toISOString(),
  };
  local.members.push(created);
  saveLocalSquad(local);
  return created;
}

export interface UpdateMemberProfileInput {
  memberId: string;
  nickname: string;
  roleMain: string;
  avatarChampionId: number;
  avatarIconId: number | null;
  avatarCustomUrl: string | null;
  avatarTileUrl?: string | null;
  bannerChampionId: number;
  bannerSkinId: number;
  bannerSkinName: string | null;
  bannerSplashUrl?: string | null;
  newPinCode?: string;
}

export async function updateSquadMemberProfile(
  settings: AppSettings,
  input: UpdateMemberProfileInput
): Promise<SquadMember> {
  const cleanNick = input.nickname.trim();
  if (!cleanNick) {
    throw new Error("Nick profilu nie może być pusty.");
  }
  const cleanRole = (input.roleMain || "FILL").split("||")[0].trim() || "FILL";
  const cleanCustomUrl = input.avatarCustomUrl?.trim() || null;
  const cleanAvatarTile = input.avatarTileUrl?.trim() || null;
  const cleanIconId =
    input.avatarIconId && input.avatarIconId > 0 ? input.avatarIconId : null;
  const cleanAvatarChamp = input.avatarChampionId || 157;
  const cleanBannerChamp = input.bannerChampionId || 157;
  const cleanBannerSkin =
    input.bannerSkinId && input.bannerSkinId >= 1000
      ? input.bannerSkinId
      : cleanBannerChamp * 1000;
  const cleanBannerName = input.bannerSkinName?.trim() || null;
  const cleanBannerSplash = input.bannerSplashUrl?.trim() || null;
  const nextPinHash = input.newPinCode?.trim() ? hashPin(input.newPinCode) : undefined;

  // Zachowaj dokładne URL-e banera/kafelka w role_main (normalizeMemberRow wyodrębnia czystą rolę)
  const roleWithUrls = packRoleWithProfileMeta(cleanRole, {
    atu: cleanAvatarTile ?? undefined,
    bsu: cleanBannerSplash ?? undefined,
  });

  const client = getSupabaseClient(settings);
  if (client) {
    // 1. Najpierw zapisz do natywnych kolumn (jeśli użytkownik uruchomił najnowsze upgrade_squad_hub.sql)
    const fullUpdate = await client
      .from("squad_members")
      .update({
        nickname: cleanNick,
        role_main: roleWithUrls,
        avatar_champion_id: cleanAvatarChamp,
        avatar_icon_id: cleanIconId,
        avatar_custom_url: cleanCustomUrl,
        banner_champion_id: cleanBannerChamp,
        banner_skin_id: cleanBannerSkin,
        banner_skin_name: cleanBannerName,
        ...(nextPinHash ? { pin_hash: nextPinHash } : {}),
      })
      .eq("id", input.memberId)
      .select("*")
      .single();

    if (!fullUpdate.error && fullUpdate.data) {
      notifyTeamBroadcast();
      return normalizeMemberRow(
        fullUpdate.data as unknown as Record<string, unknown>
      );
    }

    // 2. Kompatybilny fallback: jeśli tabela w Supabase ma jeszcze starszy schemat bez kolumn banner_*,
    //    zapisz metadane w kolumnie role_main, aby personalizacja działała w chmurze natychmiast bez migracji SQL!
    const packedRole = packRoleWithProfileMeta(cleanRole, {
      ai: cleanIconId ?? undefined,
      au: cleanCustomUrl ?? undefined,
      atu: cleanAvatarTile ?? undefined,
      bc: cleanBannerChamp,
      bs: cleanBannerSkin,
      bn: cleanBannerName ?? undefined,
      bsu: cleanBannerSplash ?? undefined,
    });

    const compatUpdate = await client
      .from("squad_members")
      .update({
        nickname: cleanNick,
        role_main: packedRole,
        avatar_champion_id: cleanAvatarChamp,
        ...(nextPinHash ? { pin_hash: nextPinHash } : {}),
      })
      .eq("id", input.memberId)
      .select("*")
      .single();

    if (compatUpdate.error) {
      throw new Error(compatUpdate.error.message);
    }
    notifyTeamBroadcast();
    return normalizeMemberRow(
      compatUpdate.data as unknown as Record<string, unknown>
    );
  }

  // 3. Tryb lokalny (localStorage)
  const local = loadLocalSquad();
  const idx = local.members.findIndex((m) => m.id === input.memberId);
  if (idx < 0) {
    throw new Error("Nie znaleziono profilu.");
  }
  const updated: SquadMember = {
    ...local.members[idx],
    nickname: cleanNick,
    role_main: cleanRole,
    avatar_champion_id: cleanAvatarChamp,
    avatar_icon_id: cleanIconId,
    avatar_custom_url: cleanCustomUrl,
    avatar_tile_url: cleanAvatarTile,
    banner_champion_id: cleanBannerChamp,
    banner_skin_id: cleanBannerSkin,
    banner_skin_name: cleanBannerName,
    banner_splash_url: cleanBannerSplash,
    ...(nextPinHash ? { pin_hash: nextPinHash } : {}),
  };
  local.members[idx] = updated;
  saveLocalSquad(local);
  return updated;
}

export async function addRiotAccount(
  settings: AppSettings,
  input: {
    memberId: string;
    gameName: string;
    tagLine: string;
    region: string;
    accountKind: AccountKind;
    knownPuuid?: string | null;
  },
  currentLcuPuuid?: string | null,
  currentLcuSummoner?: string | null
): Promise<{ account: RiotAccount; syncResult: AccountSyncResult | null }> {
  let cleanName = input.gameName.trim();
  let cleanTag = input.tagLine.trim().replace(/^#/, "").toUpperCase();
  let puuid: string | null = input.knownPuuid?.trim() || null;

  if (
    !puuid &&
    currentLcuPuuid &&
    currentLcuSummoner &&
    currentLcuSummoner.toLowerCase() === `${cleanName}#${cleanTag}`.toLowerCase()
  ) {
    puuid = currentLcuPuuid;
  }

  // Spróbuj od razu pobrać PUUID jeśli klient LoL jest włączony
  if (!puuid) {
    const lookedUp = await lookupRiotId(cleanName, cleanTag);
    if (lookedUp?.puuid) {
      puuid = lookedUp.puuid;
      cleanName = lookedUp.gameName;
      cleanTag = lookedUp.tagLine;
    }
  }

  const client = getSupabaseClient(settings);
  if (client) {
    const { data, error } = await client
      .from("riot_accounts")
      .insert({
        member_id: input.memberId,
        puuid,
        game_name: cleanName,
        tag_line: cleanTag,
        region: input.region.toUpperCase() || "EUNE",
        account_kind: input.accountKind,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    const created = data as RiotAccount;

    const syncResult = await syncSingleAccountViaLcu(
      settings,
      created,
      undefined,
      currentLcuPuuid,
      currentLcuSummoner
    ).catch((err) => ({
      accountId: created.id,
      riotId: `${created.game_name}#${created.tag_line}`,
      ok: false,
      status: "NO_RANKED_DATA" as const,
      rankLabel: "Unranked",
      detail: err instanceof Error ? err.message : "Błąd synchronizacji z LCU.",
    }));

    notifyTeamBroadcast();
    return { account: created, syncResult };
  }

  const local = loadLocalSquad();
  const created: RiotAccount = {
    id: `acc-${Date.now()}`,
    member_id: input.memberId,
    puuid: puuid ?? null,
    game_name: cleanName,
    tag_line: cleanTag,
    region: input.region.toUpperCase() || "EUNE",
    account_kind: input.accountKind,
    profile_icon_id: 29,
    summoner_level: 100,
    solo_tier: "UNRANKED",
    solo_division: "",
    solo_lp: 0,
    solo_wins: 0,
    solo_losses: 0,
    solo_lp_total: -1,
    peak_lp_total: -1,
    flex_tier: "UNRANKED",
    flex_division: "",
    flex_lp: 0,
    live_status: "OFFLINE",
    live_match: null,
    live_updated_at: new Date().toISOString(),
    last_synced_at: null,
    created_at: new Date().toISOString(),
  };
  local.accounts.push(created);
  saveLocalSquad(local);

  const syncResult = puuid
    ? await syncSingleAccountViaLcu(
        settings,
        created,
        undefined,
        currentLcuPuuid,
        currentLcuSummoner
      ).catch(() => null)
    : {
        accountId: created.id,
        riotId: `${created.game_name}#${created.tag_line}`,
        ok: false,
        status: "NO_PUUID" as const,
        rankLabel: "Unranked",
        detail:
          "Dodano w trybie offline — włącz klienta LoL na właściwym regionie, aby pobrać rangę i LP.",
      };
  return { account: created, syncResult };
}

export async function removeRiotAccount(
  settings: AppSettings,
  accountId: string
): Promise<void> {
  const client = getSupabaseClient(settings);
  if (client) {
    const { error } = await client.from("riot_accounts").delete().eq("id", accountId);
    if (error) throw new Error(error.message);
    notifyTeamBroadcast();
    return;
  }
  const local = loadLocalSquad();
  local.accounts = local.accounts.filter((a) => a.id !== accountId);
  local.snapshots = local.snapshots.filter((s) => s.account_id !== accountId);
  saveLocalSquad(local);
}

// ============================================================================
// Synchronizacja kont ekipy przez LCU (bez kluczy Riot API!)
// ============================================================================
export async function syncSingleAccountViaLcu(
  settings: AppSettings,
  account: RiotAccount,
  memberNickname?: string,
  currentLcuPuuid?: string | null,
  currentLcuSummoner?: string | null
): Promise<AccountSyncResult> {
  const client = getSupabaseClient(settings);
  const riotIdDisplay = `${account.game_name}#${account.tag_line}`;

  let puuid = account.puuid;
  let gameName = account.game_name;
  let tagLine = account.tag_line;

  if (!puuid || puuid.startsWith("demo-puuid-")) {
    if (
      currentLcuPuuid &&
      currentLcuSummoner &&
      currentLcuSummoner.toLowerCase() === `${gameName}#${tagLine}`.toLowerCase()
    ) {
      puuid = currentLcuPuuid;
    } else {
      const resolved = await lookupRiotId(gameName, tagLine);
      if (resolved?.puuid) {
        puuid = resolved.puuid;
        gameName = resolved.gameName;
        tagLine = resolved.tagLine;
      }
    }

    if (puuid && !puuid.startsWith("demo-puuid-") && client) {
      await client
        .from("riot_accounts")
        .update({ puuid, game_name: gameName, tag_line: tagLine })
        .eq("id", account.id);
    }
  }

  if (!puuid || puuid.startsWith("demo-puuid-")) {
    return {
      accountId: account.id,
      riotId: riotIdDisplay,
      ok: false,
      status: "NO_PUUID",
      rankLabel: "Unranked",
      detail:
        "Nie znaleziono PUUID konta w kliencie LoL (upewnij się, że LoL jest włączony i na tym samym regionie EUNE/EUW).",
    };
  }

  const enc = encodeURIComponent(puuid);
  const isSelf = Boolean(currentLcuPuuid && puuid === currentLcuPuuid);

  // 1. Pobierz profil summonera (ikona + poziom + summonerId + ewentualnie zmieniony nick!)
  const sumPaths = isSelf
    ? [
        "/lol-summoner/v1/current-summoner",
        `/lol-summoner/v2/summoners/puuid/${enc}`,
        `/lol-summoner/v1/summoners-by-puuid-cached/${enc}`,
      ]
    : [
        `/lol-summoner/v2/summoners/puuid/${enc}`,
        `/lol-summoner/v1/summoners-by-puuid-cached/${enc}`,
      ];

  let iconId = account.profile_icon_id;
  let level = account.summoner_level;
  let summonerId = 0;

  for (const sp of sumPaths) {
    const sumRaw = await lcuGet(sp);
    if (!sumRaw) continue;
    const sObj = asObj(sumRaw);
    iconId = asNum(sObj.profileIconId, iconId);
    level = asNum(sObj.summonerLevel, level);
    summonerId = asNum(sObj.summonerId, summonerId);
    const freshName = asStr(sObj.gameName);
    const freshTag = asStr(sObj.tagLine);
    if (freshName) gameName = freshName;
    if (freshTag) tagLine = freshTag.toUpperCase();
    break;
  }

  // 2. Kaskada pobierania rang SoloQ i Flex z LCU (4 źródła)
  const rankedPaths: string[] = [];
  if (isSelf) {
    rankedPaths.push("/lol-ranked/v1/current-ranked-stats");
  }
  rankedPaths.push(
    `/lol-ranked/v1/ranked-stats/${enc}`,
    `/lol-ranked/v1/cached-ranked-stats/${enc}`
  );
  if (summonerId > 0) {
    rankedPaths.push(`/lol-ranked-stats/v1/stats/${summonerId}`);
  }

  let rankedRaw: unknown = null;
  let fallbackUnrankedRaw: unknown = null;

  for (const rp of rankedPaths) {
    const raw = await lcuGet(rp);
    if (!raw) continue;
    const parsedCheck = parseRankedStats(raw);
    if (parsedCheck.soloLpTotal >= 0 || parsedCheck.flexTier !== "UNRANKED") {
      rankedRaw = raw;
      break;
    }
    if (!fallbackUnrankedRaw) {
      fallbackUnrankedRaw = raw;
    }
  }
  if (!rankedRaw) {
    rankedRaw = fallbackUnrankedRaw;
  }

  // Tryb lokalny (bez Supabase) — zapisz prawdziwe dane z LCU do localStorage
  if (!client) {
    const local = loadLocalSquad();
    const accIdx = local.accounts.findIndex((a) => a.id === account.id);
    let resultRankLabel = "Unranked";
    let resultStatus: AccountSyncResult["status"] = "NO_RANKED_DATA";

    if (accIdx >= 0) {
      const prev = local.accounts[accIdx];
      let nextAcc: RiotAccount = {
        ...prev,
        puuid,
        game_name: gameName,
        tag_line: tagLine,
        profile_icon_id: Math.round(iconId),
        summoner_level: Math.round(level),
        last_synced_at: new Date().toISOString(),
      };

      if (rankedRaw) {
        const r = parseRankedStats(rankedRaw);
        const gamesDelta =
          r.soloWins + r.soloLosses - (prev.solo_wins + prev.solo_losses);
        const lpDelta =
          prev.solo_lp_total >= 0 && r.soloLpTotal >= 0
            ? r.soloLpTotal - prev.solo_lp_total
            : 0;

        if (
          r.soloLpTotal >= 0 &&
          (r.soloLpTotal !== prev.solo_lp_total ||
            gamesDelta !== 0 ||
            !local.snapshots.some((s) => s.account_id === prev.id))
        ) {
          local.snapshots.push({
            id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            account_id: prev.id,
            tier: r.soloTier,
            division: r.soloDivision,
            lp: r.soloLp,
            lp_total: r.soloLpTotal,
            delta_lp: lpDelta,
            games_delta: Math.max(0, gamesDelta),
            wins: r.soloWins,
            losses: r.soloLosses,
            recorded_at: new Date().toISOString(),
          });
        }

        nextAcc = {
          ...nextAcc,
          solo_tier: r.soloTier,
          solo_division: r.soloDivision,
          solo_lp: r.soloLp,
          solo_wins: r.soloWins,
          solo_losses: r.soloLosses,
          solo_lp_total: r.soloLpTotal,
          peak_lp_total: Math.max(prev.peak_lp_total, r.soloLpTotal),
          flex_tier: r.flexTier,
          flex_division: r.flexDivision,
          flex_lp: r.flexLp,
        };
        resultRankLabel =
          r.soloTier !== "UNRANKED"
            ? formatRank(r.soloTier, r.soloDivision, r.soloLp)
            : r.flexTier !== "UNRANKED"
            ? `Flex: ${formatRank(r.flexTier, r.flexDivision, r.flexLp)}`
            : "Unranked";
        resultStatus =
          r.soloTier !== "UNRANKED" || r.flexTier !== "UNRANKED"
            ? "SYNCED"
            : "UNRANKED";
      }

      local.accounts[accIdx] = nextAcc;
    }

    const histLocal = await lcuGet(
      `/lol-match-history/v1/products/lol/${enc}/matches?begIndex=0&endIndex=12`
    );
    if (histLocal) {
      const parsedEntries = parseMatchHistory(histLocal, puuid);
      for (const ent of parsedEntries) {
        const existingIdx = local.entries.findIndex(
          (x) => x.game_id === ent.game_id && x.puuid === ent.puuid
        );
        if (existingIdx >= 0) local.entries[existingIdx] = ent;
        else local.entries.push(ent);
      }
    }

    saveLocalSquad(local);
    return {
      accountId: account.id,
      riotId: `${gameName}#${tagLine}`,
      ok: resultStatus !== "NO_RANKED_DATA",
      status: resultStatus,
      rankLabel: resultRankLabel,
      detail:
        resultStatus === "NO_RANKED_DATA"
          ? "Klient LoL nie zwrócił jeszcze statystyk rankingowych."
          : `Zsynchronizowano (${resultRankLabel}).`,
    };
  }

  let syncResult: AccountSyncResult;

  if (rankedRaw) {
    const r = parseRankedStats(rankedRaw);
    const rankLabel =
      r.soloTier !== "UNRANKED"
        ? formatRank(r.soloTier, r.soloDivision, r.soloLp)
        : r.flexTier !== "UNRANKED"
        ? `Flex: ${formatRank(r.flexTier, r.flexDivision, r.flexLp)}`
        : "Unranked";

    const { data: syncRes, error: rpcError } = await client.rpc(
      "sync_account_rank",
      {
        p_account_id: account.id,
        p_game_name: gameName,
        p_tag_line: tagLine,
        p_icon: Math.round(iconId),
        p_level: Math.round(level),
        p_tier: r.soloTier,
        p_division: r.soloDivision,
        p_lp: Math.round(r.soloLp),
        p_wins: Math.round(r.soloWins),
        p_losses: Math.round(r.soloLosses),
        p_lp_total: Math.round(r.soloLpTotal),
        p_flex_tier: r.flexTier,
        p_flex_division: r.flexDivision,
        p_flex_lp: Math.round(r.flexLp),
      }
    );

    if (rpcError || !syncRes) {
      // Fallback bezpośredniego zapisu do riot_accounts (+ snapshot LP), gdyby RPC w Supabase zawiodło lub brakowało funkcji
      const { error: directErr } = await client
        .from("riot_accounts")
        .update({
          puuid,
          game_name: gameName,
          tag_line: tagLine,
          profile_icon_id: Math.round(iconId),
          summoner_level: Math.round(level),
          solo_tier: r.soloTier,
          solo_division: r.soloDivision,
          solo_lp: Math.round(r.soloLp),
          solo_wins: Math.round(r.soloWins),
          solo_losses: Math.round(r.soloLosses),
          solo_lp_total: Math.round(r.soloLpTotal),
          peak_lp_total: Math.max(account.peak_lp_total, Math.round(r.soloLpTotal)),
          flex_tier: r.flexTier,
          flex_division: r.flexDivision,
          flex_lp: Math.round(r.flexLp),
          last_synced_at: new Date().toISOString(),
        })
        .eq("id", account.id);

      if (directErr) {
        return {
          accountId: account.id,
          riotId: `${gameName}#${tagLine}`,
          ok: false,
          status: "DB_ERROR",
          rankLabel,
          detail: `Błąd zapisu w Supabase: ${directErr.message}`,
        };
      }

      let shouldInsertSnap =
        r.soloLpTotal >= 0 && r.soloLpTotal !== account.solo_lp_total;
      if (!shouldInsertSnap && r.soloLpTotal >= 0) {
        const { count: snapCount } = await client
          .from("lp_snapshots")
          .select("id", { count: "exact", head: true })
          .eq("account_id", account.id);
        if ((snapCount ?? 0) === 0) {
          shouldInsertSnap = true;
        }
      }

      if (shouldInsertSnap) {
        const lpDelta =
          account.solo_lp_total >= 0 ? r.soloLpTotal - account.solo_lp_total : 0;
        const gamesDelta = Math.max(
          0,
          r.soloWins + r.soloLosses - (account.solo_wins + account.solo_losses)
        );
        await client.from("lp_snapshots").insert({
          account_id: account.id,
          tier: r.soloTier,
          division: r.soloDivision,
          lp: Math.round(r.soloLp),
          lp_total: Math.round(r.soloLpTotal),
          delta_lp: Math.round(lpDelta),
          games_delta: gamesDelta,
          wins: Math.round(r.soloWins),
          losses: Math.round(r.soloLosses),
        });
      }
    }

    syncResult = {
      accountId: account.id,
      riotId: `${gameName}#${tagLine}`,
      ok: true,
      status:
        r.soloTier !== "UNRANKED" || r.flexTier !== "UNRANKED"
          ? "SYNCED"
          : "UNRANKED",
      rankLabel,
      detail: `Zsynchronizowano (${rankLabel}).`,
    };
    notifyTeamBroadcast();

    // Sprawdź czy wpadł awans rangi -> wyślij fanfary na Discorda!
    if (syncRes && settings.discordWebhookUrl.trim()) {
      const resObj = asObj(syncRes);
      const oldTier = asStr(resObj.old_tier, "UNRANKED");
      const oldDiv = asStr(resObj.old_division);
      const newTier = asStr(resObj.new_tier, "UNRANKED");
      const newDiv = asStr(resObj.new_division);

      if (
        oldTier !== "UNRANKED" &&
        newTier !== "UNRANKED" &&
        rankStep(newTier, newDiv) > rankStep(oldTier, oldDiv)
      ) {
        void sendDiscordNotification(settings.discordWebhookUrl, {
          username: "Squad Hub • Kronika LP",
          embeds: [
            {
              title: `🏆 AWANS RANGI! ${memberNickname || gameName} wbija ${formatRankShort(newTier, newDiv)}!`,
              description: `Konto **${gameName}#${tagLine}** awansowało z **${formatRankShort(oldTier, oldDiv)}** do **${formatRank(newTier, newDiv, r.soloLp)}**!`,
              color: 0x10b981,
              timestamp: new Date().toISOString(),
            },
          ],
        }).catch(() => {});
      } else if (asNum(resObj.delta) <= -38) {
        void sendDiscordNotification(settings.discordWebhookUrl, {
          username: "Squad Hub • Wall of Shame",
          embeds: [
            {
              title: `💀 Bolesny zjazd LP: ${memberNickname || gameName} (${asNum(resObj.delta)} LP)`,
              description: `Konto **${gameName}#${tagLine}** spadło na **${formatRank(newTier, newDiv, r.soloLp)}**. Ktoś zabierzcie mu klawiaturę!`,
              color: 0xf43f5e,
              timestamp: new Date().toISOString(),
            },
          ],
        }).catch(() => {});
      }
    }
  } else {
    await client
      .from("riot_accounts")
      .update({
        puuid,
        game_name: gameName,
        tag_line: tagLine,
        profile_icon_id: Math.round(iconId),
        summoner_level: Math.round(level),
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", account.id);

    syncResult = {
      accountId: account.id,
      riotId: `${gameName}#${tagLine}`,
      ok: false,
      status: "NO_RANKED_DATA",
      rankLabel: "Unranked",
      detail:
        "Pobrano profil konta, ale klient LoL nie zwrócił jeszcze danych rankingowych.",
    };
  }

  // 3. Pobierz ostatnie 12 meczów pod Duo Synergy, KDA i winstreaki
  const histRaw = await lcuGet(
    `/lol-match-history/v1/products/lol/${enc}/matches?begIndex=0&endIndex=12`
  );
  if (histRaw) {
    const entries = parseMatchHistory(histRaw, puuid);
    if (entries.length > 0) {
      await client
        .from("match_entries")
        .upsert(entries, { onConflict: "game_id,puuid" });
      notifyTeamBroadcast();
    }
  }

  return syncResult;
}

export async function syncLiveStateForCurrentSummoner(
  settings: AppSettings,
  lcu: LcuSnapshot,
  squad: SquadData
): Promise<void> {
  const client = getSupabaseClient(settings);
  if (!client || !lcu.connected || !lcu.currentPuuid) return;

  const summonerLower = lcu.currentSummoner?.trim().toLowerCase() ?? "";
  const myAccount =
    squad.accounts.find((a) => a.puuid === lcu.currentPuuid) ??
    (summonerLower
      ? squad.accounts.find(
          (a) =>
            !a.puuid &&
            `${a.game_name}#${a.tag_line}`.toLowerCase() === summonerLower
        )
      : undefined);
  if (!myAccount) return;

  let nextStatus: LiveStatus = "ONLINE";
  if (lcu.phase === "Matchmaking" || lcu.phase === "ReadyCheck") {
    nextStatus = "IN_QUEUE";
  } else if (lcu.phase === "Lobby") {
    nextStatus = "LOBBY";
  } else if (lcu.phase === "ChampSelect") {
    nextStatus = "CHAMP_SELECT";
  } else if (
    lcu.phase === "InProgress" ||
    lcu.phase === "GameStart" ||
    lcu.phase === "Reconnect"
  ) {
    nextStatus = "IN_GAME";
  }

  const squadPuuids = new Set(
    squad.accounts.map((a) => a.puuid).filter((x): x is string => Boolean(x))
  );

  const startedAt =
    myAccount.live_status === "IN_GAME" && myAccount.live_match?.startedAt
      ? myAccount.live_match.startedAt
      : new Date().toISOString();

  const liveMatch =
    nextStatus === "IN_GAME" || nextStatus === "CHAMP_SELECT"
      ? await buildLiveMatchPayload(lcu, squadPuuids, startedAt)
      : null;

  await client
    .from("riot_accounts")
    .update({
      ...(!myAccount.puuid ? { puuid: lcu.currentPuuid } : {}),
      live_status: nextStatus,
      live_match: liveMatch,
      live_updated_at: new Date().toISOString(),
    })
    .eq("id", myAccount.id);

  notifyTeamBroadcast();
}

// ============================================================================
// Analityka: Bilans dnia (+/- LP), Zdrowie MMR, Streaki, Top Championy, Duo Synergy
// ============================================================================
export interface AccountAnalytics {
  dailyDeltaLp: number;
  dailyWins: number;
  dailyLosses: number;
  avgWinLp: number | null;
  avgLossLp: number | null;
  mmrVerdict: "BOOSTED_MMR" | "HEALTHY" | "BALANCED" | "CURSED" | "UNKNOWN";
  mmrLabel: string;
  streak: number; // >0 seria zwycięstw, <0 seria porażek
  topChamps: Array<{ championId: number; games: number; wins: number; kda: string }>;
}

export function computeAccountAnalytics(
  account: RiotAccount,
  allSnapshots: LpSnapshot[],
  allEntries: MatchEntry[]
): AccountAnalytics {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();

  const accSnaps = allSnapshots
    .filter((s) => s.account_id === account.id)
    .sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());

  let dailyDeltaLp = 0;
  const singleWinDeltas: number[] = [];
  const singleLossDeltas: number[] = [];

  for (let i = 0; i < accSnaps.length; i++) {
    const s = accSnaps[i];
    const ts = new Date(s.recorded_at).getTime();
    if (ts >= todayMs) {
      dailyDeltaLp += s.delta_lp;
    }
    if (s.games_delta === 1 && Math.abs(s.delta_lp) >= 8 && Math.abs(s.delta_lp) <= 42) {
      if (s.delta_lp > 0) singleWinDeltas.push(s.delta_lp);
      if (s.delta_lp < 0) singleLossDeltas.push(Math.abs(s.delta_lp));
    }
  }

  // Dzisiejszy bilans W/L ze snapshotów lub match_entries
  const accEntries = account.puuid
    ? allEntries
        .filter((e) => e.puuid === account.puuid)
        .sort((a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime())
    : [];

  const todayRanked = accEntries.filter(
    (e) => e.queue_id === 420 && new Date(e.played_at).getTime() >= todayMs
  );
  const dailyWins = todayRanked.filter((e) => e.win).length;
  const dailyLosses = todayRanked.filter((e) => !e.win).length;

  const avgWinLp =
    singleWinDeltas.length > 0
      ? Math.round(
          (singleWinDeltas.slice(-8).reduce((a, b) => a + b, 0) /
            Math.min(8, singleWinDeltas.length)) *
            10
        ) / 10
      : null;

  const avgLossLp =
    singleLossDeltas.length > 0
      ? Math.round(
          (singleLossDeltas.slice(-8).reduce((a, b) => a + b, 0) /
            Math.min(8, singleLossDeltas.length)) *
            10
        ) / 10
      : null;

  let mmrVerdict: AccountAnalytics["mmrVerdict"] = "UNKNOWN";
  let mmrLabel = "Zbieranie danych MMR";
  if (avgWinLp !== null && avgLossLp !== null) {
    const diff = avgWinLp - avgLossLp;
    if (diff >= 6) {
      mmrVerdict = "BOOSTED_MMR";
      mmrLabel = "Kosmiczne MMR 🚀";
    } else if (diff >= 2) {
      mmrVerdict = "HEALTHY";
      mmrLabel = "Zdrowe MMR";
    } else if (diff >= -2) {
      mmrVerdict = "BALANCED";
      mmrLabel = "Równe MMR";
    } else {
      mmrVerdict = "CURSED";
      mmrLabel = "Zepsute MMR 💀";
    }
  }

  // Seria wygranych / przegranych
  let streak = 0;
  for (const e of accEntries) {
    if (streak === 0) {
      streak = e.win ? 1 : -1;
    } else if (streak > 0 && e.win) {
      streak++;
    } else if (streak < 0 && !e.win) {
      streak--;
    } else {
      break;
    }
  }

  // Top 3 grane postacie
  const byChamp = new Map<
    number,
    { games: number; wins: number; k: number; d: number; a: number }
  >();
  for (const e of accEntries) {
    if (!e.champion_id) continue;
    const prev = byChamp.get(e.champion_id) ?? { games: 0, wins: 0, k: 0, d: 0, a: 0 };
    prev.games += 1;
    if (e.win) prev.wins += 1;
    prev.k += e.kills;
    prev.d += e.deaths;
    prev.a += e.assists;
    byChamp.set(e.champion_id, prev);
  }

  const topChamps = [...byChamp.entries()]
    .sort((a, b) => b[1].games - a[1].games)
    .slice(0, 3)
    .map(([championId, st]) => ({
      championId,
      games: st.games,
      wins: st.wins,
      kda: ((st.k + st.a) / Math.max(1, st.d)).toFixed(1),
    }));

  return {
    dailyDeltaLp,
    dailyWins,
    dailyLosses,
    avgWinLp,
    avgLossLp,
    mmrVerdict,
    mmrLabel,
    streak,
    topChamps,
  };
}

export interface DuoPairStats {
  memberA: SquadMember;
  memberB: SquadMember;
  games: number;
  wins: number;
  losses: number;
  winrate: number;
  combinedKda: string;
}

export function computeDuoSynergy(squad: SquadData): DuoPairStats[] {
  const puuidToMember = new Map<string, SquadMember>();
  const memberById = new Map(squad.members.map((m) => [m.id, m]));

  for (const acc of squad.accounts) {
    if (acc.puuid) {
      const m = memberById.get(acc.member_id);
      if (m) puuidToMember.set(acc.puuid, m);
    }
  }

  // Grupuj po game_id + team_id
  const byGameTeam = new Map<string, MatchEntry[]>();
  for (const e of squad.entries) {
    if (!puuidToMember.has(e.puuid)) continue;
    const key = `${e.game_id}_${e.team_id}`;
    const arr = byGameTeam.get(key) ?? [];
    arr.push(e);
    byGameTeam.set(key, arr);
  }

  const pairMap = new Map<
    string,
    {
      memberA: SquadMember;
      memberB: SquadMember;
      games: number;
      wins: number;
      k: number;
      d: number;
      a: number;
    }
  >();

  for (const group of byGameTeam.values()) {
    if (group.length < 2) continue;
    // Unikalni koledzy w tym samym meczu i teamie
    const uniqueByMember = new Map<string, MatchEntry>();
    for (const entry of group) {
      const m = puuidToMember.get(entry.puuid);
      if (m && !uniqueByMember.has(m.id)) {
        uniqueByMember.set(m.id, entry);
      }
    }
    const items = [...uniqueByMember.entries()].sort((a, b) =>
      a[0].localeCompare(b[0])
    );

    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const [idA, entA] = items[i];
        const [idB, entB] = items[j];
        const mA = memberById.get(idA)!;
        const mB = memberById.get(idB)!;
        const pairKey = `${idA}|${idB}`;
        const acc = pairMap.get(pairKey) ?? {
          memberA: mA,
          memberB: mB,
          games: 0,
          wins: 0,
          k: 0,
          d: 0,
          a: 0,
        };
        acc.games += 1;
        if (entA.win) acc.wins += 1;
        acc.k += entA.kills + entB.kills;
        acc.d += entA.deaths + entB.deaths;
        acc.a += entA.assists + entB.assists;
        pairMap.set(pairKey, acc);
      }
    }
  }

  return [...pairMap.values()]
    .map((p) => ({
      memberA: p.memberA,
      memberB: p.memberB,
      games: p.games,
      wins: p.wins,
      losses: p.games - p.wins,
      winrate: Math.round((p.wins / p.games) * 100),
      combinedKda: ((p.k + p.a) / Math.max(1, p.d)).toFixed(2),
    }))
    .sort((a, b) => b.games - a.games || b.winrate - a.winrate);
}
