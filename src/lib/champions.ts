import { NoteTag, RiotAccount, SeverityLevel, SquadMember } from "../types";
import { profileIconUrl } from "./ranks";
import { lcuGet } from "./tauriBridge";

export const CHAMPION_NAMES: Record<number, string> = {
  1: "Annie", 2: "Olaf", 3: "Galio", 4: "Twisted Fate", 5: "Xin Zhao",
  6: "Urgot", 7: "LeBlanc", 8: "Vladimir", 9: "Fiddlesticks", 10: "Kayle",
  11: "Master Yi", 12: "Alistar", 13: "Ryze", 14: "Sion", 15: "Sivir",
  16: "Soraka", 17: "Teemo", 18: "Tristana", 19: "Warwick", 20: "Nunu & Willump",
  21: "Miss Fortune", 22: "Ashe", 23: "Tryndamere", 24: "Jax", 25: "Morgana",
  26: "Zilean", 27: "Singed", 28: "Evelynn", 29: "Twitch", 30: "Karthus",
  31: "Cho'Gath", 32: "Amumu", 33: "Rammus", 34: "Anivia", 35: "Shaco",
  36: "Dr. Mundo", 37: "Sona", 38: "Kassadin", 39: "Irelia", 40: "Janna",
  41: "Gangplank", 42: "Corki", 43: "Karma", 44: "Taric", 45: "Veigar",
  48: "Trundle", 50: "Swain", 51: "Caitlyn", 53: "Blitzcrank", 54: "Malphite",
  55: "Katarina", 56: "Nocturne", 57: "Maokai", 58: "Renekton", 59: "Jarvan IV",
  60: "Elise", 61: "Orianna", 62: "Wukong", 63: "Brand", 64: "Lee Sin",
  67: "Vayne", 68: "Rumble", 69: "Cassiopeia", 72: "Skarner", 74: "Heimerdinger",
  75: "Nasus", 76: "Nidalee", 77: "Udyr", 78: "Poppy", 79: "Gragas",
  80: "Pantheon", 81: "Ezreal", 82: "Mordekaiser", 83: "Yorick", 84: "Akali",
  85: "Kennen", 86: "Garen", 89: "Leona", 90: "Malzahar", 91: "Talon",
  92: "Riven", 96: "Kog'Maw", 98: "Shen", 99: "Lux", 101: "Xerath",
  102: "Shyvana", 103: "Ahri", 104: "Graves", 105: "Fizz", 106: "Volibear",
  107: "Rengar", 110: "Varus", 111: "Nautilus", 112: "Viktor", 113: "Sejuani",
  114: "Fiora", 115: "Ziggs", 117: "Lulu", 119: "Draven", 120: "Hecarim",
  121: "Kha'Zix", 122: "Darius", 126: "Jayce", 127: "Lissandra", 131: "Diana",
  133: "Quinn", 134: "Syndra", 136: "Aurelion Sol", 141: "Kayn", 142: "Zoe",
  143: "Zyra", 145: "Kai'Sa", 147: "Seraphine", 150: "Gnar", 154: "Zac",
  157: "Yasuo", 161: "Vel'Koz", 163: "Taliyah", 164: "Camille", 166: "Akshan",
  200: "Bel'Veth", 201: "Braum", 202: "Jhin", 203: "Kindred", 221: "Zeri",
  222: "Jinx", 223: "Tahm Kench", 233: "Briar", 234: "Viego", 235: "Senna",
  236: "Lucian", 238: "Zed", 240: "Kled", 245: "Ekko", 246: "Qiyana",
  254: "Vi", 266: "Aatrox", 267: "Nami", 268: "Azir", 350: "Yuumi",
  360: "Samira", 412: "Thresh", 420: "Illaoi", 421: "Rek'Sai", 427: "Ivern",
  429: "Kalista", 432: "Bard", 497: "Rakan", 498: "Xayah", 516: "Ornn",
  517: "Sylas", 518: "Neeko", 523: "Aphelios", 526: "Rell", 555: "Pyke",
  711: "Vex", 777: "Yone", 799: "Ambessa", 800: "Mel", 875: "Sett",
  876: "Lillia", 887: "Gwen", 888: "Renata Glasc", 893: "Aurora", 895: "Nilah",
  897: "K'Sante", 901: "Smolder", 902: "Milio", 910: "Hwei", 950: "Naafiri",
};

const CDRAGON_GAME_DATA =
  "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global";

export function cdragonAssetPathToUrl(lcuAssetPath: string): string {
  const clean = lcuAssetPath
    .trim()
    .replace(/^\/lol-game-data\/assets\//i, "")
    .toLowerCase();
  return `${CDRAGON_GAME_DATA}/default/${clean}`;
}

export function getSkinSplashUrl(
  championId: number,
  skinId?: number | null
): string {
  const champ = championId && championId > 0 ? championId : 157;
  const resolvedSkin =
    skinId && skinId >= 1000 && Math.floor(skinId / 1000) === champ
      ? skinId
      : champ * 1000;
  return `${CDRAGON_GAME_DATA}/default/v1/champion-splashes/${champ}/${resolvedSkin}.jpg`;
}

export function getSkinTileUrl(
  championId: number,
  skinId?: number | null
): string {
  const champ = championId && championId > 0 ? championId : 157;
  const resolvedSkin =
    skinId && skinId >= 1000 && Math.floor(skinId / 1000) === champ
      ? skinId
      : champ * 1000;
  return `${CDRAGON_GAME_DATA}/default/v1/champion-tiles/${champ}/${resolvedSkin}.jpg`;
}

export function getChampionIconUrl(championOrSkinId: number): string {
  if (!championOrSkinId || championOrSkinId <= 0) {
    return `${CDRAGON_GAME_DATA}/default/v1/champion-icons/-1.png`;
  }
  if (championOrSkinId >= 1000) {
    const champId = Math.floor(championOrSkinId / 1000);
    return getSkinTileUrl(champId, championOrSkinId);
  }
  return `${CDRAGON_GAME_DATA}/default/v1/champion-icons/${championOrSkinId}.png`;
}

export function getChampionSplashUrl(
  championId: number,
  skinId?: number | null
): string {
  return getSkinSplashUrl(championId, skinId);
}

export function getChampionName(championOrSkinId: number): string {
  if (!championOrSkinId || championOrSkinId <= 0) return "";
  const id =
    championOrSkinId >= 1000
      ? Math.floor(championOrSkinId / 1000)
      : championOrSkinId;
  return CHAMPION_NAMES[id] ?? `Champ #${id}`;
}

/**
 * Zwraca właściwy URL awatara profilu gracza (własny URL -> ikona przywoływacza -> portret postaci/skina).
 */
export function getMemberAvatarUrl(
  member: SquadMember,
  memberAccounts?: RiotAccount[]
): string {
  const custom = member.avatar_custom_url?.trim();
  if (custom && /^https?:\/\//i.test(custom)) {
    return custom;
  }
  if (member.avatar_icon_id && member.avatar_icon_id > 0) {
    return profileIconUrl(member.avatar_icon_id);
  }
  if (member.avatar_champion_id && member.avatar_champion_id > 0) {
    return getChampionIconUrl(member.avatar_champion_id);
  }
  const firstAccIcon = memberAccounts?.find((a) => a.profile_icon_id > 0)?.profile_icon_id;
  if (firstAccIcon) {
    return profileIconUrl(firstAccIcon);
  }
  return getChampionIconUrl(157);
}

/**
 * Zwraca URL pełnego splash artu (postaci + skina) ustawionego na banerze profilu gracza.
 */
export function getMemberBannerUrl(member: SquadMember): string {
  const baseChampFromAvatar =
    member.avatar_champion_id >= 1000
      ? Math.floor(member.avatar_champion_id / 1000)
      : member.avatar_champion_id || 157;
  const bannerChamp =
    member.banner_champion_id && member.banner_champion_id > 0
      ? member.banner_champion_id
      : baseChampFromAvatar;
  return getSkinSplashUrl(bannerChamp, member.banner_skin_id);
}

export interface ChampionOption {
  id: number;
  name: string;
}

export interface ChampionSkinOption {
  id: number;
  championId: number;
  skinNum: number;
  name: string;
  isBase: boolean;
  splashUrl: string;
  tileUrl: string;
}

export const CURATED_SUMMONER_ICONS: number[] = [
  29, 588, 1301, 3541, 4050, 4568, 502, 539, 7, 23, 983, 1153, 1394, 1670,
  3014, 3379, 4217, 4404, 4655, 4804,
];

let cachedChampionsList: ChampionOption[] | null = null;
const cachedSkinsByChampion = new Map<number, ChampionSkinOption[]>();

export function getStaticChampionOptions(): ChampionOption[] {
  return Object.entries(CHAMPION_NAMES)
    .map(([id, name]) => ({ id: Number(id), name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));
}

export async function fetchAllChampions(): Promise<ChampionOption[]> {
  if (cachedChampionsList) return cachedChampionsList;

  const merged = new Map<number, string>();
  for (const [idStr, name] of Object.entries(CHAMPION_NAMES)) {
    merged.set(Number(idStr), name);
  }

  try {
    let rawList: unknown = await lcuGet(
      "/lol-game-data/assets/v1/champion-summary.json"
    );
    if (!Array.isArray(rawList)) {
      const resp = await fetch(
        `${CDRAGON_GAME_DATA}/default/v1/champion-summary.json`
      );
      if (resp.ok) {
        rawList = await resp.json();
      }
    }

    if (Array.isArray(rawList)) {
      for (const item of rawList) {
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          const id = Number(rec.id ?? 0);
          const name = String(rec.name ?? "").trim();
          if (id > 0 && name && name.toLowerCase() !== "none") {
            merged.set(id, name);
            CHAMPION_NAMES[id] = name;
          }
        }
      }
    }
  } catch {
    // Fallback na wbudowaną listę 170+ postaci
  }

  const out = [...merged.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pl"));

  cachedChampionsList = out;
  return out;
}

function parseRawChampionSkins(
  championId: number,
  rawJson: unknown
): ChampionSkinOption[] {
  if (!rawJson || typeof rawJson !== "object") return [];
  const obj = rawJson as Record<string, unknown>;
  const rawSkins = obj.skins;
  if (!Array.isArray(rawSkins)) return [];

  const champName =
    (typeof obj.name === "string" && obj.name.trim()) ||
    getChampionName(championId) ||
    `Champion #${championId}`;

  const result: ChampionSkinOption[] = [];
  const seenIds = new Set<number>();

  for (const s of rawSkins) {
    if (!s || typeof s !== "object") continue;
    const rec = s as Record<string, unknown>;
    const skinId = Number(rec.id ?? 0);
    if (!skinId || seenIds.has(skinId)) continue;
    if (Math.floor(skinId / 1000) !== championId) continue;
    seenIds.add(skinId);

    const isBase = Boolean(rec.isBase) || skinId === championId * 1000;
    const rawName = typeof rec.name === "string" ? rec.name.trim() : "";
    const label = isBase
      ? `Klasyczny (${champName})`
      : rawName || `${champName} #${skinId % 1000}`;

    const rawSplash =
      (typeof rec.splashPath === "string" && rec.splashPath) ||
      (typeof rec.uncenteredSplashPath === "string" &&
        rec.uncenteredSplashPath) ||
      "";
    const rawTile = typeof rec.tilePath === "string" ? rec.tilePath : "";

    result.push({
      id: skinId,
      championId,
      skinNum: skinId % 1000,
      name: label,
      isBase,
      splashUrl: rawSplash
        ? cdragonAssetPathToUrl(rawSplash)
        : getSkinSplashUrl(championId, skinId),
      tileUrl: rawTile
        ? cdragonAssetPathToUrl(rawTile)
        : getSkinTileUrl(championId, skinId),
    });
  }

  return result;
}

export async function fetchChampionSkins(
  championId: number
): Promise<ChampionSkinOption[]> {
  const champ = championId && championId > 0 ? championId : 157;
  const cached = cachedSkinsByChampion.get(champ);
  if (cached && cached.length > 0) return cached;

  let parsed: ChampionSkinOption[] = [];

  // 1. Spróbuj lokalnego klienta LoL (błyskawiczne + polskie nazwy skórek)
  try {
    const lcuData = await lcuGet(
      `/lol-game-data/assets/v1/champions/${champ}.json`
    );
    if (lcuData) {
      parsed = parseRawChampionSkins(champ, lcuData);
    }
  } catch {
    // Kontynuuj do CommunityDragon CDN
  }

  // 2. Spróbuj CommunityDragon CDN (najpierw polskie nazwy pl_pl, potem default)
  if (parsed.length === 0) {
    for (const locale of ["pl_pl", "default"]) {
      try {
        const resp = await fetch(
          `${CDRAGON_GAME_DATA}/${locale}/v1/champions/${champ}.json`
        );
        if (resp.ok) {
          const data: unknown = await resp.json();
          parsed = parseRawChampionSkins(champ, data);
          if (parsed.length > 0) break;
        }
      } catch {
        // Spróbuj kolejnego locale
      }
    }
  }

  // 3. Gwarantowany fallback offline (co najmniej skórka bazowa)
  if (parsed.length === 0) {
    const baseId = champ * 1000;
    parsed = [
      {
        id: baseId,
        championId: champ,
        skinNum: 0,
        name: `Klasyczny (${getChampionName(champ)})`,
        isBase: true,
        splashUrl: getSkinSplashUrl(champ, baseId),
        tileUrl: getSkinTileUrl(champ, baseId),
      },
    ];
  } else {
    cachedSkinsByChampion.set(champ, parsed);
  }

  return parsed;
}

export const ROLE_LABELS: Record<string, string> = {
  TOP: "TOP",
  JUNGLE: "JNG",
  MIDDLE: "MID",
  BOTTOM: "ADC",
  UTILITY: "SUP",
};

export const TAG_META: Record<
  NoteTag,
  {
    label: string;
    badgeClass: string;
    defaultSeverity: SeverityLevel;
    description: string;
  }
> = {
  DODGE: {
    label: "DODGE",
    badgeClass: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    defaultSeverity: 3,
    description: "Natychmiastowy unik z lobby — gwarantowana przegrana",
  },
  INT: {
    label: "INT",
    badgeClass: "bg-rose-500/10 text-rose-300 border-rose-500/20",
    defaultSeverity: 3,
    description: "Celowe podkładanie się / sprint midem",
  },
  AFK: {
    label: "AFK",
    badgeClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
    defaultSeverity: 2,
    description: "Ragequit, stanie na fontannie lub ciągłe DC",
  },
  TROLL: {
    label: "TROLL",
    badgeClass: "bg-zinc-800 text-zinc-200 border-white/15",
    defaultSeverity: 2,
    description: "Troll pick, branie lobby na zakładnika",
  },
  TOXIC: {
    label: "TOXIC",
    badgeClass: "bg-zinc-800 text-zinc-300 border-white/10",
    defaultSeverity: 2,
    description: "Tiltuje po kilku minutach, pisze więcej niż gra",
  },
  INFO: {
    label: "INFO",
    badgeClass: "bg-zinc-900 text-zinc-400 border-white/10",
    defaultSeverity: 1,
    description: "Notatka taktyczna (np. OTP, słaba psycha na ganki)",
  },
};

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; shortLabel: string; colorClass: string }
> = {
  3: {
    label: "Wysoki — Dodge",
    shortLabel: "Dodge",
    colorClass: "text-rose-400 border-rose-500/40 bg-rose-500/10",
  },
  2: {
    label: "Średni — Ostrzeżenie",
    shortLabel: "Uwaga",
    colorClass: "text-zinc-100 border-white/25 bg-white/[0.06]",
  },
  1: {
    label: "Niski — Notatka",
    shortLabel: "Info",
    colorClass: "text-zinc-300 border-white/15 bg-white/[0.03]",
  },
};
