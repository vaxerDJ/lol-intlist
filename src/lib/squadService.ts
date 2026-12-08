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
import {
  computeLpTotal,
  formatRank,
  formatRankShort,
  rankStep,
} from "./ranks";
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

const DEMO_SQUAD_STORAGE_KEY = "squad_hub_demo_v3";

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

// ============================================================================
// Bogate dane startowe dla Trybu Demo (gdy baza jest pusta lub offline)
// ============================================================================
function buildInitialDemoData(): SquadData {
  const now = Date.now();
  const hr = 3600 * 1000;

  const members: SquadMember[] = [
    {
      id: "m-vaxer",
      nickname: "Vaxer",
      role_main: "MIDDLE",
      avatar_champion_id: 157009,
      avatar_icon_id: null,
      avatar_custom_url: null,
      banner_champion_id: 157,
      banner_skin_id: 157009,
      banner_skin_name: "Nightbringer Yasuo",
      pin_hash: null,
      created_at: new Date(now - 30 * 24 * hr).toISOString(),
    },
    {
      id: "m-marek",
      nickname: "Marek",
      role_main: "JUNGLE",
      avatar_champion_id: 64004,
      avatar_icon_id: null,
      avatar_custom_url: null,
      banner_champion_id: 64,
      banner_skin_id: 64004,
      banner_skin_name: "Muay Thai Lee Sin",
      pin_hash: null,
      created_at: new Date(now - 28 * 24 * hr).toISOString(),
    },
    {
      id: "m-kuba",
      nickname: "Kuba",
      role_main: "TOP",
      avatar_champion_id: 266,
      avatar_icon_id: null,
      avatar_custom_url: null,
      banner_champion_id: 266,
      banner_skin_id: 266007,
      banner_skin_name: "Blood Moon Aatrox",
      pin_hash: null,
      created_at: new Date(now - 25 * 24 * hr).toISOString(),
    },
    {
      id: "m-tomek",
      nickname: "Tomek",
      role_main: "BOTTOM",
      avatar_champion_id: 202,
      avatar_icon_id: null,
      avatar_custom_url: null,
      banner_champion_id: 202,
      banner_skin_id: 202005,
      banner_skin_name: "Dark Cosmic Jhin",
      pin_hash: null,
      created_at: new Date(now - 20 * 24 * hr).toISOString(),
    },
  ];

  const accounts: RiotAccount[] = [
    {
      id: "acc-vaxer-main",
      member_id: "m-vaxer",
      puuid: "demo-puuid-vaxer-1",
      game_name: "Vaxer",
      tag_line: "EUNE",
      region: "EUNE",
      account_kind: "MAIN",
      profile_icon_id: 588,
      summoner_level: 342,
      solo_tier: "MASTER",
      solo_division: "",
      solo_lp: 148,
      solo_wins: 94,
      solo_losses: 71,
      solo_lp_total: computeLpTotal("MASTER", "", 148),
      peak_lp_total: computeLpTotal("MASTER", "", 172),
      flex_tier: "DIAMOND",
      flex_division: "II",
      flex_lp: 55,
      live_status: "IN_GAME",
      live_match: {
        startedAt: new Date(now - 14 * 60 * 1000).toISOString(),
        queueLabel: "Ranked Solo/Duo",
        myPuuid: "demo-puuid-vaxer-1",
        allyAvg: computeLpTotal("MASTER", "", 85),
        enemyAvg: computeLpTotal("MASTER", "", 102),
        players: [
          { puuid: "demo-puuid-vaxer-1", gameName: "Vaxer", tagLine: "EUNE", championId: 157, position: "MIDDLE", team: "ALLY", tier: "MASTER", division: "", lp: 148, lpTotal: 2948, isSquad: true },
          { puuid: "demo-puuid-marek-1", gameName: "LeeSinEnjoyer", tagLine: "EUNE", championId: 64, position: "JUNGLE", team: "ALLY", tier: "DIAMOND", division: "I", lp: 76, lpTotal: 2776, isSquad: true },
          { puuid: "ally-3", gameName: "OrnnForge", tagLine: "PL1", championId: 516, position: "TOP", team: "ALLY", tier: "MASTER", division: "", lp: 42, lpTotal: 2842, isSquad: false },
          { puuid: "ally-4", gameName: "Kaisadiff", tagLine: "EUNE", championId: 145, position: "BOTTOM", team: "ALLY", tier: "MASTER", division: "", lp: 91, lpTotal: 2891, isSquad: false },
          { puuid: "ally-5", gameName: "HookCity", tagLine: "EUNE", championId: 111, position: "UTILITY", team: "ALLY", tier: "DIAMOND", division: "I", lp: 68, lpTotal: 2768, isSquad: false },
          { puuid: "enemy-1", gameName: "RivenBlade", tagLine: "EUNE", championId: 92, position: "TOP", team: "ENEMY", tier: "MASTER", division: "", lp: 120, lpTotal: 2920, isSquad: false },
          { puuid: "enemy-2", gameName: "ViegoKing", tagLine: "EUW", championId: 234, position: "JUNGLE", team: "ENEMY", tier: "MASTER", division: "", lp: 64, lpTotal: 2864, isSquad: false },
          { puuid: "enemy-3", gameName: "SyndraOTP", tagLine: "EUNE", championId: 134, position: "MIDDLE", team: "ENEMY", tier: "MASTER", division: "", lp: 185, lpTotal: 2985, isSquad: false },
          { puuid: "enemy-4", gameName: "EzrealQ", tagLine: "EUNE", championId: 81, position: "BOTTOM", team: "ENEMY", tier: "MASTER", division: "", lp: 40, lpTotal: 2840, isSquad: false },
          { puuid: "enemy-5", gameName: "Lulu Polymorph", tagLine: "EUNE", championId: 117, position: "UTILITY", team: "ENEMY", tier: "MASTER", division: "", lp: 101, lpTotal: 2901, isSquad: false },
        ],
      },
      live_updated_at: new Date(now).toISOString(),
      last_synced_at: new Date(now - 5 * 60 * 1000).toISOString(),
      created_at: new Date(now - 30 * 24 * hr).toISOString(),
    },
    {
      id: "acc-vaxer-smurf",
      member_id: "m-vaxer",
      puuid: "demo-puuid-vaxer-2",
      game_name: "KatanaZero",
      tag_line: "SMURF",
      region: "EUW",
      account_kind: "SMURF",
      profile_icon_id: 4568,
      summoner_level: 58,
      solo_tier: "DIAMOND",
      solo_division: "III",
      solo_lp: 88,
      solo_wins: 36,
      solo_losses: 14,
      solo_lp_total: computeLpTotal("DIAMOND", "III", 88),
      peak_lp_total: computeLpTotal("DIAMOND", "III", 88),
      flex_tier: "UNRANKED",
      flex_division: "",
      flex_lp: 0,
      live_status: "OFFLINE",
      live_match: null,
      live_updated_at: new Date(now - 6 * hr).toISOString(),
      last_synced_at: new Date(now - 6 * hr).toISOString(),
      created_at: new Date(now - 14 * 24 * hr).toISOString(),
    },
    {
      id: "acc-marek-main",
      member_id: "m-marek",
      puuid: "demo-puuid-marek-1",
      game_name: "LeeSinEnjoyer",
      tag_line: "EUNE",
      region: "EUNE",
      account_kind: "MAIN",
      profile_icon_id: 1301,
      summoner_level: 418,
      solo_tier: "DIAMOND",
      solo_division: "I",
      solo_lp: 76,
      solo_wins: 112,
      solo_losses: 99,
      solo_lp_total: computeLpTotal("DIAMOND", "I", 76),
      peak_lp_total: computeLpTotal("MASTER", "", 15),
      flex_tier: "EMERALD",
      flex_division: "I",
      flex_lp: 40,
      live_status: "IN_GAME",
      live_match: null,
      live_updated_at: new Date(now).toISOString(),
      last_synced_at: new Date(now - 8 * 60 * 1000).toISOString(),
      created_at: new Date(now - 28 * 24 * hr).toISOString(),
    },
    {
      id: "acc-kuba-main",
      member_id: "m-kuba",
      puuid: "demo-puuid-kuba-1",
      game_name: "TopDieRepeat",
      tag_line: "EUNE",
      region: "EUNE",
      account_kind: "MAIN",
      profile_icon_id: 3541,
      summoner_level: 289,
      solo_tier: "EMERALD",
      solo_division: "II",
      solo_lp: 21,
      solo_wins: 134,
      solo_losses: 141,
      solo_lp_total: computeLpTotal("EMERALD", "II", 21),
      peak_lp_total: computeLpTotal("DIAMOND", "IV", 12),
      flex_tier: "PLATINUM",
      flex_division: "I",
      flex_lp: 75,
      live_status: "CHAMP_SELECT",
      live_match: null,
      live_updated_at: new Date(now).toISOString(),
      last_synced_at: new Date(now - 20 * 60 * 1000).toISOString(),
      created_at: new Date(now - 25 * 24 * hr).toISOString(),
    },
    {
      id: "acc-tomek-main",
      member_id: "m-tomek",
      puuid: "demo-puuid-tomek-1",
      game_name: "FourBullets",
      tag_line: "PL1",
      region: "EUNE",
      account_kind: "MAIN",
      profile_icon_id: 4050,
      summoner_level: 195,
      solo_tier: "PLATINUM",
      solo_division: "I",
      solo_lp: 64,
      solo_wins: 62,
      solo_losses: 56,
      solo_lp_total: computeLpTotal("PLATINUM", "I", 64),
      peak_lp_total: computeLpTotal("EMERALD", "IV", 29),
      flex_tier: "GOLD",
      flex_division: "I",
      flex_lp: 90,
      live_status: "LOBBY",
      live_match: null,
      live_updated_at: new Date(now).toISOString(),
      last_synced_at: new Date(now - 3 * hr).toISOString(),
      created_at: new Date(now - 20 * 24 * hr).toISOString(),
    },
  ];

  // Historia LP do wykresu, bilansu dnia i MMR
  const snapshots: LpSnapshot[] = [
    // Vaxer (+76 LP dzisiaj, zdrowe MMR +25/-16)
    { id: "s1", account_id: "acc-vaxer-main", tier: "MASTER", division: "", lp: 48, lp_total: 2848, delta_lp: 0, games_delta: 0, wins: 89, losses: 70, recorded_at: new Date(now - 48 * hr).toISOString() },
    { id: "s2", account_id: "acc-vaxer-main", tier: "MASTER", division: "", lp: 72, lp_total: 2872, delta_lp: 24, games_delta: 1, wins: 90, losses: 70, recorded_at: new Date(now - 26 * hr).toISOString() },
    { id: "s3", account_id: "acc-vaxer-main", tier: "MASTER", division: "", lp: 98, lp_total: 2898, delta_lp: 26, games_delta: 1, wins: 91, losses: 70, recorded_at: new Date(now - 6 * hr).toISOString() },
    { id: "s4", account_id: "acc-vaxer-main", tier: "MASTER", division: "", lp: 82, lp_total: 2882, delta_lp: -16, games_delta: 1, wins: 91, losses: 71, recorded_at: new Date(now - 4.5 * hr).toISOString() },
    { id: "s5", account_id: "acc-vaxer-main", tier: "MASTER", division: "", lp: 107, lp_total: 2907, delta_lp: 25, games_delta: 1, wins: 92, losses: 71, recorded_at: new Date(now - 3 * hr).toISOString() },
    { id: "s6", account_id: "acc-vaxer-main", tier: "MASTER", division: "", lp: 148, lp_total: 2948, delta_lp: 41, games_delta: 2, wins: 94, losses: 71, recorded_at: new Date(now - 1 * hr).toISOString() },

    // Vaxer Smurf (KatanaZero#SMURF - dynamiczny wjazd z D4 do D3 88 LP!)
    { id: "s17", account_id: "acc-vaxer-smurf", tier: "DIAMOND", division: "IV", lp: 74, lp_total: 2474, delta_lp: 0, games_delta: 0, wins: 32, losses: 14, recorded_at: new Date(now - 52 * hr).toISOString() },
    { id: "s18", account_id: "acc-vaxer-smurf", tier: "DIAMOND", division: "III", lp: 2, lp_total: 2502, delta_lp: 28, games_delta: 1, wins: 33, losses: 14, recorded_at: new Date(now - 38 * hr).toISOString() },
    { id: "s19", account_id: "acc-vaxer-smurf", tier: "DIAMOND", division: "III", lp: 31, lp_total: 2531, delta_lp: 29, games_delta: 1, wins: 34, losses: 14, recorded_at: new Date(now - 27 * hr).toISOString() },
    { id: "s20", account_id: "acc-vaxer-smurf", tier: "DIAMOND", division: "III", lp: 60, lp_total: 2560, delta_lp: 29, games_delta: 1, wins: 35, losses: 14, recorded_at: new Date(now - 14 * hr).toISOString() },
    { id: "s21", account_id: "acc-vaxer-smurf", tier: "DIAMOND", division: "III", lp: 88, lp_total: 2588, delta_lp: 28, games_delta: 1, wins: 36, losses: 14, recorded_at: new Date(now - 6 * hr).toISOString() },

    // Marek (+42 LP dzisiaj)
    { id: "s7", account_id: "acc-marek-main", tier: "DIAMOND", division: "I", lp: 34, lp_total: 2734, delta_lp: 0, games_delta: 0, wins: 110, losses: 99, recorded_at: new Date(now - 22 * hr).toISOString() },
    { id: "s8", account_id: "acc-marek-main", tier: "DIAMOND", division: "I", lp: 55, lp_total: 2755, delta_lp: 21, games_delta: 1, wins: 111, losses: 99, recorded_at: new Date(now - 3 * hr).toISOString() },
    { id: "s9", account_id: "acc-marek-main", tier: "DIAMOND", division: "I", lp: 76, lp_total: 2776, delta_lp: 21, games_delta: 1, wins: 112, losses: 99, recorded_at: new Date(now - 1 * hr).toISOString() },

    // Kuba (-69 LP dzisiaj, zepsute MMR +17/-23 -> Wall of Shame!)
    { id: "s10", account_id: "acc-kuba-main", tier: "EMERALD", division: "II", lp: 90, lp_total: 2290, delta_lp: 0, games_delta: 0, wins: 133, losses: 137, recorded_at: new Date(now - 20 * hr).toISOString() },
    { id: "s11", account_id: "acc-kuba-main", tier: "EMERALD", division: "II", lp: 67, lp_total: 2267, delta_lp: -23, games_delta: 1, wins: 133, losses: 138, recorded_at: new Date(now - 5 * hr).toISOString() },
    { id: "s12", account_id: "acc-kuba-main", tier: "EMERALD", division: "II", lp: 84, lp_total: 2284, delta_lp: 17, games_delta: 1, wins: 134, losses: 138, recorded_at: new Date(now - 4 * hr).toISOString() },
    { id: "s13", account_id: "acc-kuba-main", tier: "EMERALD", division: "II", lp: 60, lp_total: 2260, delta_lp: -24, games_delta: 1, wins: 134, losses: 139, recorded_at: new Date(now - 2.5 * hr).toISOString() },
    { id: "s14", account_id: "acc-kuba-main", tier: "EMERALD", division: "II", lp: 21, lp_total: 2221, delta_lp: -39, games_delta: 2, wins: 134, losses: 141, recorded_at: new Date(now - 1 * hr).toISOString() },

    // Tomek (+19 LP dzisiaj)
    { id: "s15", account_id: "acc-tomek-main", tier: "PLATINUM", division: "I", lp: 45, lp_total: 1945, delta_lp: 0, games_delta: 0, wins: 61, losses: 56, recorded_at: new Date(now - 18 * hr).toISOString() },
    { id: "s16", account_id: "acc-tomek-main", tier: "PLATINUM", division: "I", lp: 64, lp_total: 1964, delta_lp: 19, games_delta: 1, wins: 62, losses: 56, recorded_at: new Date(now - 2 * hr).toISOString() },
  ];

  // Wspólne mecze pod Duo Synergy + indywidualne statystyki championów
  const entries: MatchEntry[] = [
    // Vaxer + Marek: 4 wygrane na 5 wspólnych gier (80% WR - Złote Duo!)
    { game_id: 7001, puuid: "demo-puuid-vaxer-1", queue_id: 420, played_at: new Date(now - 1 * hr).toISOString(), duration_sec: 1680, team_id: 100, champion_id: 157, win: true, kills: 11, deaths: 3, assists: 9, cs: 235 },
    { game_id: 7001, puuid: "demo-puuid-marek-1", queue_id: 420, played_at: new Date(now - 1 * hr).toISOString(), duration_sec: 1680, team_id: 100, champion_id: 64, win: true, kills: 8, deaths: 4, assists: 14, cs: 182 },

    { game_id: 7002, puuid: "demo-puuid-vaxer-1", queue_id: 420, played_at: new Date(now - 2 * hr).toISOString(), duration_sec: 1920, team_id: 200, champion_id: 777, win: true, kills: 9, deaths: 2, assists: 7, cs: 261 },
    { game_id: 7002, puuid: "demo-puuid-marek-1", queue_id: 420, played_at: new Date(now - 2 * hr).toISOString(), duration_sec: 1920, team_id: 200, champion_id: 234, win: true, kills: 12, deaths: 5, assists: 8, cs: 198 },

    { game_id: 7003, puuid: "demo-puuid-vaxer-1", queue_id: 420, played_at: new Date(now - 3 * hr).toISOString(), duration_sec: 1540, team_id: 100, champion_id: 157, win: true, kills: 14, deaths: 4, assists: 6, cs: 219 },
    { game_id: 7003, puuid: "demo-puuid-marek-1", queue_id: 420, played_at: new Date(now - 3 * hr).toISOString(), duration_sec: 1540, team_id: 100, champion_id: 64, win: true, kills: 6, deaths: 2, assists: 17, cs: 170 },

    { game_id: 7004, puuid: "demo-puuid-vaxer-1", queue_id: 420, played_at: new Date(now - 4.5 * hr).toISOString(), duration_sec: 2050, team_id: 100, champion_id: 238, win: false, kills: 7, deaths: 7, assists: 4, cs: 240 },
    { game_id: 7004, puuid: "demo-puuid-marek-1", queue_id: 420, played_at: new Date(now - 4.5 * hr).toISOString(), duration_sec: 2050, team_id: 100, champion_id: 141, win: false, kills: 4, deaths: 8, assists: 6, cs: 175 },

    { game_id: 7005, puuid: "demo-puuid-vaxer-1", queue_id: 420, played_at: new Date(now - 6 * hr).toISOString(), duration_sec: 1750, team_id: 200, champion_id: 157, win: true, kills: 10, deaths: 2, assists: 11, cs: 248 },
    { game_id: 7005, puuid: "demo-puuid-marek-1", queue_id: 420, played_at: new Date(now - 6 * hr).toISOString(), duration_sec: 1750, team_id: 200, champion_id: 64, win: true, kills: 7, deaths: 3, assists: 15, cs: 185 },

    // Kuba + Tomek: 1 wygrana na 4 wspólne gry (25% WR - Zakaz wspólnego Duo!)
    { game_id: 7010, puuid: "demo-puuid-kuba-1", queue_id: 420, played_at: new Date(now - 1 * hr).toISOString(), duration_sec: 1620, team_id: 100, champion_id: 266, win: false, kills: 2, deaths: 9, assists: 3, cs: 168 },
    { game_id: 7010, puuid: "demo-puuid-tomek-1", queue_id: 420, played_at: new Date(now - 1 * hr).toISOString(), duration_sec: 1620, team_id: 100, champion_id: 202, win: false, kills: 4, deaths: 7, assists: 5, cs: 192 },

    { game_id: 7011, puuid: "demo-puuid-kuba-1", queue_id: 420, played_at: new Date(now - 1.8 * hr).toISOString(), duration_sec: 1810, team_id: 200, champion_id: 122, win: false, kills: 3, deaths: 8, assists: 2, cs: 174 },
    { game_id: 7011, puuid: "demo-puuid-tomek-1", queue_id: 420, played_at: new Date(now - 1.8 * hr).toISOString(), duration_sec: 1810, team_id: 200, champion_id: 51, win: false, kills: 5, deaths: 6, assists: 4, cs: 210 },

    { game_id: 7012, puuid: "demo-puuid-kuba-1", queue_id: 420, played_at: new Date(now - 2.5 * hr).toISOString(), duration_sec: 1740, team_id: 100, champion_id: 875, win: false, kills: 4, deaths: 7, assists: 4, cs: 165 },
    { game_id: 7012, puuid: "demo-puuid-tomek-1", queue_id: 420, played_at: new Date(now - 2.5 * hr).toISOString(), duration_sec: 1740, team_id: 100, champion_id: 202, win: false, kills: 6, deaths: 5, assists: 7, cs: 204 },

    { game_id: 7013, puuid: "demo-puuid-kuba-1", queue_id: 420, played_at: new Date(now - 4 * hr).toISOString(), duration_sec: 1900, team_id: 100, champion_id: 266, win: true, kills: 8, deaths: 4, assists: 7, cs: 215 },
    { game_id: 7013, puuid: "demo-puuid-tomek-1", queue_id: 420, played_at: new Date(now - 4 * hr).toISOString(), duration_sec: 1900, team_id: 100, champion_id: 202, win: true, kills: 11, deaths: 2, assists: 9, cs: 238 },
  ];

  return { members, accounts, snapshots, entries };
}

function loadDemoSquad(): SquadData {
  try {
    const raw = localStorage.getItem(DEMO_SQUAD_STORAGE_KEY);
    if (!raw) {
      const init = buildInitialDemoData();
      localStorage.setItem(DEMO_SQUAD_STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    const parsed = JSON.parse(raw) as SquadData;
    parsed.members = (parsed.members ?? []).map((m) =>
      normalizeMemberRow(m as unknown as Record<string, unknown>)
    );
    return parsed;
  } catch {
    return buildInitialDemoData();
  }
}

function saveDemoSquad(data: SquadData): void {
  localStorage.setItem(DEMO_SQUAD_STORAGE_KEY, JSON.stringify(data));
}

// ============================================================================
// Pobieranie pełnego stanu Squad Huba
// ============================================================================
export async function fetchSquadData(settings: AppSettings): Promise<SquadData> {
  const client = getSupabaseClient(settings);
  if (!client) {
    return loadDemoSquad();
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

  const demo = loadDemoSquad();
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
  demo.members.push(created);
  saveDemoSquad(demo);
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

  // 3. Tryb lokalny / Demo (localStorage)
  const demo = loadDemoSquad();
  const idx = demo.members.findIndex((m) => m.id === input.memberId);
  if (idx < 0) {
    throw new Error("Nie znaleziono profilu.");
  }
  const updated: SquadMember = {
    ...demo.members[idx],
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
  };
  demo.members[idx] = updated;
  saveDemoSquad(demo);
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

  const demo = loadDemoSquad();
  const created: RiotAccount = {
    id: `acc-${Date.now()}`,
    member_id: input.memberId,
    puuid: puuid ?? `demo-puuid-${Date.now()}`,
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
  demo.accounts.push(created);
  saveDemoSquad(demo);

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
  const demo = loadDemoSquad();
  demo.accounts = demo.accounts.filter((a) => a.id !== accountId);
  demo.snapshots = demo.snapshots.filter((s) => s.account_id !== accountId);
  saveDemoSquad(demo);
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

  // Tryb lokalny (bez Supabase) — zapisz prawdziwe dane z LCU do localStorage!
  if (!client) {
    const demo = loadDemoSquad();
    const accIdx = demo.accounts.findIndex((a) => a.id === account.id);
    let resultRankLabel = "Unranked";
    let resultStatus: AccountSyncResult["status"] = "NO_RANKED_DATA";

    if (accIdx >= 0) {
      const prev = demo.accounts[accIdx];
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
            !demo.snapshots.some((s) => s.account_id === prev.id))
        ) {
          demo.snapshots.push({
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

      demo.accounts[accIdx] = nextAcc;
    }

    const histLocal = await lcuGet(
      `/lol-match-history/v1/products/lol/${enc}/matches?begIndex=0&endIndex=12`
    );
    if (histLocal) {
      const parsedEntries = parseMatchHistory(histLocal, puuid);
      for (const ent of parsedEntries) {
        const existingIdx = demo.entries.findIndex(
          (x) => x.game_id === ent.game_id && x.puuid === ent.puuid
        );
        if (existingIdx >= 0) demo.entries[existingIdx] = ent;
        else demo.entries.push(ent);
      }
    }

    saveDemoSquad(demo);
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

      if (r.soloLpTotal >= 0 && r.soloLpTotal !== account.solo_lp_total) {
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
  if (!client || !lcu.connected || lcu.isMock || !lcu.currentPuuid) return;

  const myAccount = squad.accounts.find((a) => a.puuid === lcu.currentPuuid);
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
