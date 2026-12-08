// Rangi, LP i ich przeliczanie na jedną skalę ("LP total"), żeby dało się
// porównywać i uśredniać graczy z różnych dywizji.

export const TIER_ORDER = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
] as const;

export const APEX_TIERS = ["MASTER", "GRANDMASTER", "CHALLENGER"] as const;

const DIVISION_OFFSET: Record<string, number> = { IV: 0, III: 100, II: 200, I: 300 };
const DIVISIONS_ASC = ["IV", "III", "II", "I"];

export function normalizeTier(raw?: string | null): string {
  const t = (raw ?? "").toUpperCase().trim();
  if (!t || t === "NONE" || t === "NA" || t === "UNRANKED") return "UNRANKED";
  return t;
}

const NUMERIC_DIVISIONS: Record<string, string> = {
  "1": "I",
  "2": "II",
  "3": "III",
  "4": "IV",
};

export function normalizeDivision(raw?: string | null): string {
  const trimmed = (raw ?? "").toUpperCase().trim();
  const d = NUMERIC_DIVISIONS[trimmed] ?? trimmed;
  return d in DIVISION_OFFSET ? d : "";
}

export function isApex(tier: string): boolean {
  return (APEX_TIERS as readonly string[]).includes(tier);
}

/** Iron IV 0 LP = 0, Diamond I 99 LP = 2799, Master+ = 2800 + LP. Unranked = -1. */
export function computeLpTotal(tierRaw: string, divisionRaw: string, lp: number): number {
  const tier = normalizeTier(tierRaw);
  if (tier === "UNRANKED") return -1;
  if (isApex(tier)) return 2800 + Math.max(0, lp);
  const idx = (TIER_ORDER as readonly string[]).indexOf(tier);
  if (idx < 0) return -1;
  const div = normalizeDivision(divisionRaw);
  return idx * 400 + (DIVISION_OFFSET[div] ?? 0) + Math.min(Math.max(0, lp), 100);
}

export function lpTotalToParts(totalRaw: number): { tier: string; division: string; lp: number } {
  const total = Math.round(totalRaw);
  if (total < 0) return { tier: "UNRANKED", division: "", lp: 0 };
  if (total >= 2800) return { tier: "MASTER", division: "", lp: total - 2800 };
  const tierIdx = Math.floor(total / 400);
  const rem = total % 400;
  const divIdx = Math.min(3, Math.floor(rem / 100));
  return { tier: TIER_ORDER[tierIdx], division: DIVISIONS_ASC[divIdx], lp: rem - divIdx * 100 };
}

/** Kolejność "schodków" rangi (do wykrywania awansu / spadku). */
export function rankStep(tierRaw: string, divisionRaw: string): number {
  const tier = normalizeTier(tierRaw);
  if (tier === "UNRANKED") return -1;
  if (isApex(tier)) return 28 + (APEX_TIERS as readonly string[]).indexOf(tier);
  const idx = (TIER_ORDER as readonly string[]).indexOf(tier);
  const div = normalizeDivision(divisionRaw);
  return idx * 4 + Math.max(0, DIVISIONS_ASC.indexOf(div));
}

export const TIER_LABEL: Record<string, string> = {
  UNRANKED: "Unranked",
  IRON: "Iron",
  BRONZE: "Bronze",
  SILVER: "Silver",
  GOLD: "Gold",
  PLATINUM: "Platinum",
  EMERALD: "Emerald",
  DIAMOND: "Diamond",
  MASTER: "Master",
  GRANDMASTER: "Grandmaster",
  CHALLENGER: "Challenger",
};

export const TIER_STYLE: Record<
  string,
  {
    gradient: string;
    text: string;
    ring: string;
    bar: string;
    badge: string;
    ambientHex: string;
    glow: string;
  }
> = {
  UNRANKED: {
    gradient: "from-zinc-400 to-zinc-500",
    text: "text-zinc-500",
    ring: "border-white/10",
    bar: "bg-zinc-600",
    badge: "bg-zinc-500/10 text-zinc-400 border-zinc-500/20",
    ambientHex: "rgba(113, 113, 122, 0.10)",
    glow: "drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]",
  },
  IRON: {
    gradient: "from-zinc-400 to-zinc-500",
    text: "text-zinc-400",
    ring: "border-zinc-500/25",
    bar: "bg-zinc-500",
    badge: "bg-zinc-500/10 text-zinc-300 border-zinc-500/25",
    ambientHex: "rgba(113, 113, 122, 0.12)",
    glow: "drop-shadow-[0_0_8px_rgba(161,161,170,0.22)]",
  },
  BRONZE: {
    gradient: "from-amber-600 to-amber-700",
    text: "text-amber-500/90",
    ring: "border-amber-600/25",
    bar: "bg-amber-600",
    badge: "bg-amber-600/12 text-amber-400 border-amber-500/25",
    ambientHex: "rgba(217, 119, 6, 0.13)",
    glow: "drop-shadow-[0_0_10px_rgba(217,119,6,0.28)]",
  },
  SILVER: {
    gradient: "from-slate-200 to-slate-400",
    text: "text-slate-300",
    ring: "border-slate-300/25",
    bar: "bg-slate-300",
    badge: "bg-slate-400/12 text-slate-200 border-slate-300/25",
    ambientHex: "rgba(148, 163, 184, 0.13)",
    glow: "drop-shadow-[0_0_10px_rgba(203,213,225,0.28)]",
  },
  GOLD: {
    gradient: "from-amber-300 to-yellow-500",
    text: "text-amber-300",
    ring: "border-amber-400/30",
    bar: "bg-amber-400",
    badge: "bg-amber-400/12 text-amber-200 border-amber-400/25",
    ambientHex: "rgba(250, 204, 21, 0.13)",
    glow: "drop-shadow-[0_0_12px_rgba(250,204,21,0.34)]",
  },
  PLATINUM: {
    gradient: "from-teal-300 to-cyan-400",
    text: "text-teal-300",
    ring: "border-teal-400/30",
    bar: "bg-teal-400",
    badge: "bg-teal-400/12 text-teal-200 border-teal-400/25",
    ambientHex: "rgba(45, 212, 191, 0.14)",
    glow: "drop-shadow-[0_0_12px_rgba(45,212,191,0.34)]",
  },
  EMERALD: {
    gradient: "from-emerald-300 to-emerald-500",
    text: "text-emerald-400",
    ring: "border-emerald-400/30",
    bar: "bg-emerald-400",
    badge: "bg-emerald-500/12 text-emerald-300 border-emerald-400/25",
    ambientHex: "rgba(52, 211, 153, 0.15)",
    glow: "drop-shadow-[0_0_13px_rgba(52,211,153,0.38)]",
  },
  DIAMOND: {
    gradient: "from-sky-300 to-blue-400",
    text: "text-sky-400",
    ring: "border-sky-400/30",
    bar: "bg-sky-400",
    badge: "bg-sky-500/12 text-sky-300 border-sky-400/25",
    ambientHex: "rgba(56, 189, 248, 0.16)",
    glow: "drop-shadow-[0_0_14px_rgba(56,189,248,0.42)]",
  },
  MASTER: {
    gradient: "from-purple-300 to-fuchsia-400",
    text: "text-purple-400",
    ring: "border-purple-400/35",
    bar: "bg-purple-400",
    badge: "bg-purple-500/14 text-purple-200 border-purple-400/30",
    ambientHex: "rgba(192, 132, 252, 0.18)",
    glow: "drop-shadow-[0_0_15px_rgba(192,132,252,0.48)]",
  },
  GRANDMASTER: {
    gradient: "from-rose-300 to-red-400",
    text: "text-rose-400",
    ring: "border-rose-400/35",
    bar: "bg-rose-400",
    badge: "bg-rose-500/14 text-rose-200 border-rose-400/30",
    ambientHex: "rgba(251, 113, 133, 0.18)",
    glow: "drop-shadow-[0_0_15px_rgba(251,113,133,0.48)]",
  },
  CHALLENGER: {
    gradient: "from-amber-200 to-sky-300",
    text: "text-amber-200",
    ring: "border-amber-300/40",
    bar: "bg-gradient-to-r from-amber-300 to-sky-400",
    badge: "bg-amber-400/14 text-amber-100 border-amber-300/35",
    ambientHex: "rgba(253, 224, 71, 0.18)",
    glow: "drop-shadow-[0_0_16px_rgba(253,224,71,0.5)]",
  },
};

export function tierStyle(tier: string) {
  return TIER_STYLE[normalizeTier(tier)] ?? TIER_STYLE.UNRANKED;
}

export function formatRankShort(tierRaw: string, divisionRaw: string): string {
  const tier = normalizeTier(tierRaw);
  if (tier === "UNRANKED") return "Unranked";
  if (isApex(tier)) return TIER_LABEL[tier];
  return `${TIER_LABEL[tier] ?? tier} ${normalizeDivision(divisionRaw)}`.trim();
}

export function formatRank(tierRaw: string, divisionRaw: string, lp: number): string {
  const tier = normalizeTier(tierRaw);
  if (tier === "UNRANKED") return "Unranked";
  return `${formatRankShort(tier, divisionRaw)} • ${lp} LP`;
}

export function formatLpTotal(total: number): string {
  if (total < 0) return "Unranked";
  const p = lpTotalToParts(total);
  if (p.tier === "MASTER") return `Master+ • ${p.lp} LP`;
  return formatRank(p.tier, p.division, p.lp);
}

export function winrate(wins: number, losses: number): number | null {
  const g = wins + losses;
  return g > 0 ? Math.round((wins / g) * 100) : null;
}

export function queueLabel(queueId: number): string {
  switch (queueId) {
    case 420:
      return "Ranked Solo/Duo";
    case 440:
      return "Ranked Flex";
    case 400:
      return "Normal Draft";
    case 430:
    case 490:
      return "Normal / Quickplay";
    case 450:
      return "ARAM";
    case 1700:
    case 1710:
      return "Arena";
    default:
      return "Inny tryb";
  }
}

export function profileIconUrl(iconId: number): string {
  return `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${iconId || 29}.jpg`;
}

export function formatSignedLp(delta: number): string {
  if (delta > 0) return `+${delta} LP`;
  if (delta < 0) return `${delta} LP`;
  return "±0 LP";
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "nigdy";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "przed chwilą";
  if (mins < 60) return `${mins} min temu`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} godz. temu`;
  return `${Math.floor(h / 24)} dni temu`;
}
