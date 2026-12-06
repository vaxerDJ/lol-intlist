import { NoteTag, SeverityLevel } from "../types";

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

export function getChampionIconUrl(championId: number): string {
  if (!championId || championId <= 0) {
    return "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/-1.png";
  }
  return `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/${championId}.png`;
}

export function getChampionName(championId: number): string {
  if (!championId || championId <= 0) return "";
  return CHAMPION_NAMES[championId] ?? `Champ #${championId}`;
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
  { label: string; badgeClass: string; defaultSeverity: SeverityLevel; description: string }
> = {
  DODGE: {
    label: "DODGE",
    badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/50",
    defaultSeverity: 3,
    description: "Natychmiastowy unik z lobby — gwarantowana przegrana",
  },
  INT: {
    label: "INT",
    badgeClass: "bg-red-500/20 text-red-300 border-red-500/40",
    defaultSeverity: 3,
    description: "Celowe podkładanie się / 0-12 sprint midem",
  },
  AFK: {
    label: "AFK",
    badgeClass: "bg-orange-500/20 text-orange-300 border-orange-500/40",
    defaultSeverity: 2,
    description: "Ragequit, stanie na fontannie lub ciągłe DC",
  },
  TROLL: {
    label: "TROLL",
    badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    defaultSeverity: 2,
    description: "Disco Nunu, kradzież jungli, branie lobby na zakładnika",
  },
  TOXIC: {
    label: "TOXIC",
    badgeClass: "bg-purple-500/20 text-purple-300 border-purple-500/40",
    defaultSeverity: 2,
    description: "Psycha siada po 3 minutach, pisze więcej niż gra",
  },
  INFO: {
    label: "INFO",
    badgeClass: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
    defaultSeverity: 1,
    description: "Neutralna / taktyczna notatka (np. OTP, campować na topie)",
  },
};

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; shortLabel: string; colorClass: string }
> = {
  3: {
    label: "Poziom 3 — DODGE NATYCHMIAST",
    shortLabel: "DODGE!",
    colorClass: "text-rose-400 border-rose-500/60 bg-rose-950/60",
  },
  2: {
    label: "Poziom 2 — Wysokie ryzyko",
    shortLabel: "UWAGA",
    colorClass: "text-amber-300 border-amber-500/50 bg-amber-950/50",
  },
  1: {
    label: "Poziom 1 — Informacja taktyczna",
    shortLabel: "INFO",
    colorClass: "text-cyan-300 border-cyan-500/40 bg-cyan-950/40",
  },
};
