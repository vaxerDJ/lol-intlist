import React, { useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import { LpSnapshot, SquadData } from "../types";
import {
  formatLpTotal,
  formatRank,
  formatRankShort,
  formatSignedLp,
  normalizeTier,
  profileIconUrl,
} from "../lib/ranks";
import { RankCrest } from "./RankCrest";

interface HeroLpChartProps {
  squad: SquadData;
  filterMemberId?: string;
  onSelectMember?: (memberId: string) => void;
}

const TIER_HEX_COLOR: Record<string, string> = {
  CHALLENGER: "#FDE047",
  GRANDMASTER: "#FB7185",
  MASTER: "#C084FC",
  DIAMOND: "#38BDF8",
  EMERALD: "#34D399",
  PLATINUM: "#2DD4BF",
  GOLD: "#FACC15",
  SILVER: "#CBD5E1",
  BRONZE: "#D97706",
  IRON: "#71717A",
};

const DISTINCT_SERIES_PALETTE = [
  "#C084FC",
  "#38BDF8",
  "#34D399",
  "#818CF8",
  "#F472B6",
  "#FBBF24",
  "#2DD4BF",
  "#FB7185",
  "#A3E635",
  "#60A5FA",
  "#F97316",
  "#E879F9",
];

function smoothBezierPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(
      1
    )} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function formatAxisDate(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  if (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  ) {
    return `${String(d.getHours()).padStart(2, "0")}:${String(
      d.getMinutes()
    ).padStart(2, "0")}`;
  }
  return `${String(d.getDate()).padStart(2, "0")}.${String(
    d.getMonth() + 1
  ).padStart(2, "0")}`;
}

export const HeroLpChart: React.FC<HeroLpChartProps> = ({
  squad,
  filterMemberId,
  onSelectMember,
}) => {
  const isProfileMode = Boolean(filterMemberId);
  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [onlyMains, setOnlyMains] = useState<boolean>(false);
  const [hoveredAccountId, setHoveredAccountId] = useState<string | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<{
    memberName: string;
    accountName: string;
    accountKind: string;
    snap: LpSnapshot;
    color: string;
    xPct: number;
    yPct: number;
  } | null>(null);

  const memberById = useMemo(
    () => new Map(squad.members.map((m) => [m.id, m])),
    [squad.members]
  );

  // Wszystkie konta pasujące do widoku (na profilu: 100% podłączonych kont gracza; na dashboardzie: wszystkie konta lub tylko najwyższe per gracz)
  const matchingAllAccounts = useMemo(() => {
    const base = squad.accounts
      .filter((a) => !filterMemberId || a.member_id === filterMemberId)
      .sort((a, b) => b.solo_lp_total - a.solo_lp_total);

    if (isProfileMode || !onlyMains) {
      return base;
    }

    const seenMembers = new Set<string>();
    return base.filter((acc) => {
      if (seenMembers.has(acc.member_id)) return false;
      seenMembers.add(acc.member_id);
      return true;
    });
  }, [squad.accounts, filterMemberId, isProfileMode, onlyMains]);

  const rankedAccounts = useMemo(
    () => matchingAllAccounts.filter((a) => a.solo_lp_total >= 0),
    [matchingAllAccounts]
  );

  const unrankedAccounts = useMemo(
    () => matchingAllAccounts.filter((a) => a.solo_lp_total < 0),
    [matchingAllAccounts]
  );

  // Liczba kont przypadających na członka (by rozróżnić smurfy w legendzie głównego wykresu)
  const accountCountByMember = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of squad.accounts) {
      map.set(a.member_id, (map.get(a.member_id) ?? 0) + 1);
    }
    return map;
  }, [squad.accounts]);

  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());

  const toggleVisibility = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Przypisz unikalne kolory każdej serii, zaczynając od autentycznego koloru rangi o ile nie koliduje
  const colorByAccountId = useMemo(() => {
    const used = new Set<string>();
    const map = new Map<string, string>();
    rankedAccounts.forEach((acc, idx) => {
      const tierColor = TIER_HEX_COLOR[normalizeTier(acc.solo_tier)];
      if (tierColor && !used.has(tierColor)) {
        used.add(tierColor);
        map.set(acc.id, tierColor);
        return;
      }
      const fallback =
        DISTINCT_SERIES_PALETTE.find((c) => !used.has(c)) ??
        DISTINCT_SERIES_PALETTE[idx % DISTINCT_SERIES_PALETTE.length];
      used.add(fallback);
      map.set(acc.id, fallback);
    });
    return map;
  }, [rankedAccounts]);

  const cutoffMs = Date.now() - rangeDays * 24 * 3600 * 1000;

  const series = useMemo(() => {
    const nowMs = Date.now();
    return rankedAccounts
      .filter((acc) => !hiddenIds.has(acc.id))
      .map((acc) => {
        const allAccSnaps = squad.snapshots
          .filter((s) => s.account_id === acc.id && s.lp_total >= 0)
          .sort(
            (a, b) =>
              new Date(a.recorded_at).getTime() -
              new Date(b.recorded_at).getTime()
          );

        const inWindow = allAccSnaps.filter(
          (s) => new Date(s.recorded_at).getTime() >= cutoffMs
        );

        // Jeśli konto miało snapshot przed oknem czasowym, dodaj punkt startowy na granicy okna,
        // żeby linia nie urywała się w połowie wykresu.
        const lastBeforeWindow = [...allAccSnaps]
          .reverse()
          .find((s) => new Date(s.recorded_at).getTime() < cutoffMs);

        const pts: LpSnapshot[] = [];
        if (lastBeforeWindow) {
          pts.push({
            ...lastBeforeWindow,
            id: `${acc.id}-anchor-start`,
            delta_lp: 0,
            recorded_at: new Date(cutoffMs).toISOString(),
          });
        }
        pts.push(...inWindow);

        // Dopełnij aktualnym stanem konta, aby każde podpięte i zsynchronizowane konto
        // miało prawdziwą, aktualną pozycję na wykresie (bez sztucznego odejmowania LP!).
        const lastPt = pts[pts.length - 1];
        if (!lastPt) {
          const baseStartMs = Math.max(
            cutoffMs,
            acc.created_at
              ? Math.min(nowMs - 6 * 3600 * 1000, new Date(acc.created_at).getTime())
              : nowMs - 24 * 3600 * 1000
          );
          pts.push(
            {
              id: `${acc.id}-baseline`,
              account_id: acc.id,
              tier: acc.solo_tier,
              division: acc.solo_division,
              lp: acc.solo_lp,
              lp_total: acc.solo_lp_total,
              delta_lp: 0,
              games_delta: 0,
              wins: acc.solo_wins,
              losses: acc.solo_losses,
              recorded_at: new Date(baseStartMs).toISOString(),
            },
            {
              id: `${acc.id}-current`,
              account_id: acc.id,
              tier: acc.solo_tier,
              division: acc.solo_division,
              lp: acc.solo_lp,
              lp_total: acc.solo_lp_total,
              delta_lp: 0,
              games_delta: 0,
              wins: acc.solo_wins,
              losses: acc.solo_losses,
              recorded_at: new Date(nowMs).toISOString(),
            }
          );
        } else if (pts.length === 1) {
          const singleMs = new Date(lastPt.recorded_at).getTime();
          const endMs = Math.max(nowMs, singleMs + 3600 * 1000);
          pts.push({
            id: `${acc.id}-current`,
            account_id: acc.id,
            tier: acc.solo_tier,
            division: acc.solo_division,
            lp: acc.solo_lp,
            lp_total: acc.solo_lp_total,
            delta_lp: acc.solo_lp_total - lastPt.lp_total,
            games_delta: 0,
            wins: acc.solo_wins,
            losses: acc.solo_losses,
            recorded_at: new Date(endMs).toISOString(),
          });
        } else if (lastPt.lp_total !== acc.solo_lp_total) {
          pts.push({
            id: `${acc.id}-live-tail`,
            account_id: acc.id,
            tier: acc.solo_tier,
            division: acc.solo_division,
            lp: acc.solo_lp,
            lp_total: acc.solo_lp_total,
            delta_lp: acc.solo_lp_total - lastPt.lp_total,
            games_delta: 0,
            wins: acc.solo_wins,
            losses: acc.solo_losses,
            recorded_at: new Date(nowMs).toISOString(),
          });
        }

        return {
          account: acc,
          memberName: memberById.get(acc.member_id)?.nickname ?? acc.game_name,
          color: colorByAccountId.get(acc.id) ?? "#818CF8",
          points: pts,
        };
      });
  }, [
    rankedAccounts,
    hiddenIds,
    squad.snapshots,
    cutoffMs,
    memberById,
    colorByAccountId,
  ]);

  const allPoints = series.flatMap((s) => s.points);

  const w = 780;
  const h = 230;
  const padL = 114;
  const padR = 36;
  const padT = 16;
  const padB = 28;

  const minLp =
    allPoints.length > 0
      ? Math.max(0, Math.min(...allPoints.map((p) => p.lp_total)) - 45)
      : 0;
  const maxLp =
    allPoints.length > 0
      ? Math.max(...allPoints.map((p) => p.lp_total)) + 45
      : 100;
  const minT =
    allPoints.length > 0
      ? Math.min(...allPoints.map((p) => new Date(p.recorded_at).getTime()))
      : Date.now() - 86400000;
  const maxT =
    allPoints.length > 0
      ? Math.max(
          ...allPoints.map((p) => new Date(p.recorded_at).getTime()),
          minT + 3600000
        )
      : Date.now();

  const xOf = (iso: string) =>
    padL +
    ((new Date(iso).getTime() - minT) / Math.max(1, maxT - minT)) *
      (w - padL - padR);
  const yOf = (lpVal: number) =>
    h -
    padB -
    ((lpVal - minLp) / Math.max(1, maxLp - minLp)) * (h - padT - padB);

  const yTicks = [0, 0.33, 0.66, 1].map((t) =>
    Math.round(minLp + t * (maxLp - minLp))
  );
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    x: padL + t * (w - padL - padR),
    ms: minT + t * (maxT - minT),
  }));

  return (
    <div className="surface-card p-5 h-full flex flex-col justify-between gap-4">
      {/* Nagłówek + przełącznik Wszystkie konta / Mainy + zakres dni */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-zinc-400">
            <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-[13px] font-semibold text-zinc-100">
              {isProfileMode
                ? `Wykres LP wszystkich podłączonych kont (${matchingAllAccounts.length})`
                : `Progresja LP — podłączone konta (${rankedAccounts.length})`}
            </h2>
            <p className="text-[11px] text-zinc-500">
              {isProfileMode
                ? "Porównanie Maina i wszystkich Smurfów/Altów na wspólnej skali LP"
                : "Kliknij konto w legendzie, aby ukryć/pokazać serię, lub najedź na punkt"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!isProfileMode && squad.accounts.length > squad.members.length && (
            <div className="inline-flex p-0.5 rounded-lg bg-[#09090B] border border-white/[0.07] text-xs">
              <button
                type="button"
                onClick={() => setOnlyMains(false)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all duration-150 ${
                  !onlyMains
                    ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                    : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                }`}
              >
                Wszystkie konta
              </button>
              <button
                type="button"
                onClick={() => setOnlyMains(true)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all duration-150 ${
                  onlyMains
                    ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                    : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                }`}
              >
                Tylko Mainy
              </button>
            </div>
          )}

          <div className="inline-flex p-0.5 rounded-lg bg-[#09090B] border border-white/[0.07] text-xs">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                className={`px-2.5 py-1 rounded-md font-num text-[11px] font-medium transition-all duration-150 ease-out ${
                  rangeDays === d
                    ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                    : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pigułki wszystkich podłączonych kont */}
      {matchingAllAccounts.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {rankedAccounts.map((acc) => {
            const visible = !hiddenIds.has(acc.id);
            const color = colorByAccountId.get(acc.id) ?? "#818CF8";
            const mName = memberById.get(acc.member_id)?.nickname ?? acc.game_name;
            const hasMultiple = (accountCountByMember.get(acc.member_id) ?? 1) > 1;
            const label = isProfileMode
              ? `${acc.game_name}#${acc.tag_line}`
              : hasMultiple || acc.account_kind !== "MAIN"
              ? `${mName} (${acc.game_name})`
              : mName;

            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => toggleVisibility(acc.id)}
                onDoubleClick={() =>
                  onSelectMember && onSelectMember(acc.member_id)
                }
                onMouseEnter={() => setHoveredAccountId(acc.id)}
                onMouseLeave={() => setHoveredAccountId(null)}
                className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1.5 transition-all duration-150 ease-out ${
                  visible
                    ? "bg-[#16161A] border-white/[0.09] text-zinc-200 hover:border-white/[0.18]"
                    : "bg-transparent border-white/[0.04] text-zinc-600 hover:text-zinc-400"
                }`}
                title={`${acc.game_name}#${acc.tag_line} (${acc.account_kind}) — kliknij, aby przełączyć widoczność`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: visible ? color : "#3F3F46" }}
                />
                <RankCrest tier={acc.solo_tier} size="sm" className="!w-4 !h-4" />
                <span
                  className={`font-medium text-[11px] ${
                    isProfileMode ? "font-num" : ""
                  }`}
                >
                  {label}
                </span>
                {(isProfileMode || acc.account_kind !== "MAIN") && (
                  <span className="px-1 py-0.2 rounded bg-white/[0.05] text-[9px] font-num text-zinc-400">
                    {acc.account_kind}
                  </span>
                )}
                <span className="text-zinc-400 font-num text-[11px]">
                  {formatRankShort(acc.solo_tier, acc.solo_division)} · {acc.solo_lp} LP
                </span>
              </button>
            );
          })}

          {unrankedAccounts.map((acc) => (
            <span
              key={acc.id}
              title="Konto Unranked — pojawi się na osi LP po rozegraniu placementów i synchronizacji z klientem LoL"
              className="px-2.5 py-1 rounded-lg border border-dashed border-white/[0.07] text-[11px] text-zinc-500 inline-flex items-center gap-1.5"
            >
              <RankCrest tier="UNRANKED" size="sm" className="!w-4 !h-4 opacity-60" />
              <span className="font-num">
                {acc.game_name}#{acc.tag_line}
              </span>
              <span className="text-[10px] text-zinc-600">({acc.account_kind} · Unranked)</span>
            </span>
          ))}
        </div>
      )}

      {/* Obszar wykresu SVG */}
      <div className="relative pt-1">
        {hoveredPoint && (
          <div
            style={{
              left: `${Math.min(74, Math.max(16, hoveredPoint.xPct))}%`,
              top: `${Math.max(0, hoveredPoint.yPct - 16)}%`,
            }}
            className="absolute z-20 -translate-x-1/2 -translate-y-full px-3 py-2 rounded-lg bg-[#18181C]/95 backdrop-blur-md border border-white/[0.13] text-xs pointer-events-none whitespace-nowrap"
          >
            <div className="flex items-center gap-1.5 font-medium text-zinc-100">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: hoveredPoint.color }}
              />
              <span>{hoveredPoint.memberName}</span>
              <span className="text-zinc-400 font-num text-[11px]">
                {hoveredPoint.accountName}
              </span>
              <span className="px-1 py-0.2 rounded bg-white/[0.06] text-[9px] font-num text-zinc-400">
                {hoveredPoint.accountKind}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2 font-num text-[11px]">
              <span className="text-zinc-200 font-medium">
                {formatRank(
                  hoveredPoint.snap.tier,
                  hoveredPoint.snap.division,
                  hoveredPoint.snap.lp
                )}
              </span>
              {hoveredPoint.snap.delta_lp !== 0 && (
                <span
                  className={
                    hoveredPoint.snap.delta_lp > 0
                      ? "text-emerald-400 font-semibold"
                      : "text-rose-400 font-semibold"
                  }
                >
                  {formatSignedLp(hoveredPoint.snap.delta_lp)}
                </span>
              )}
              <span className="text-zinc-500">
                · {formatAxisDate(new Date(hoveredPoint.snap.recorded_at).getTime())}
              </span>
            </div>
          </div>
        )}

        {allPoints.length === 0 ? (
          <div className="h-48 flex items-center justify-center text-xs text-zinc-500">
            {unrankedAccounts.length > 0
              ? "Podłączone konta są obecnie Unranked — zsynchronizuj z włączonym klientem LoL, aby pobrać rangi i LP."
              : "Brak zrankowanych kont do narysowania wykresu."}
          </div>
        ) : (
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-56 overflow-visible">
            <defs>
              {series.map((s) => (
                <linearGradient
                  key={`grad-${s.account.id}`}
                  id={`lp-area-${s.account.id}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.16" />
                  <stop offset="100%" stopColor={s.color} stopOpacity="0.0" />
                </linearGradient>
              ))}
            </defs>

            {/* Subtelna siatka pionowa + daty na osi X */}
            {xTicks.map((tick, idx) => (
              <g key={`vx-${idx}`}>
                <line
                  x1={tick.x}
                  y1={padT}
                  x2={tick.x}
                  y2={h - padB}
                  stroke="rgba(255,255,255,0.035)"
                  strokeDasharray="3 3"
                />
                <text
                  x={tick.x}
                  y={h - 8}
                  textAnchor="middle"
                  className="fill-zinc-600 text-[10px] font-mono-code"
                >
                  {idx === xTicks.length - 1 ? "Teraz" : formatAxisDate(tick.ms)}
                </text>
              </g>
            ))}

            {/* Subtelna siatka pozioma z etykietami rang */}
            {yTicks.map((val, idx) => {
              const y = yOf(val);
              return (
                <g key={`hy-${idx}`}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={w - padR}
                    y2={y}
                    stroke="rgba(255,255,255,0.055)"
                  />
                  <text
                    x={padL - 10}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-zinc-500 text-[10px] font-mono-code"
                  >
                    {formatLpTotal(val)}
                  </text>
                </g>
              );
            })}

            {/* Serie wszystkich aktywnych kont */}
            {series.map((serie) => {
              const coords = serie.points.map((p) => ({
                x: xOf(p.recorded_at),
                y: yOf(p.lp_total),
                p,
              }));
              const linePath = smoothBezierPath(coords);
              const first = coords[0];
              const last = coords[coords.length - 1];
              const areaPath = `${linePath} L ${last.x.toFixed(1)} ${(
                h - padB
              ).toFixed(1)} L ${first.x.toFixed(1)} ${(h - padB).toFixed(1)} Z`;

              const dimmed =
                hoveredAccountId !== null &&
                hoveredAccountId !== serie.account.id;

              return (
                <g
                  key={serie.account.id}
                  style={{
                    opacity: dimmed ? 0.18 : 1,
                    transition: "opacity 150ms ease-out",
                  }}
                >
                  <path
                    d={areaPath}
                    fill={`url(#lp-area-${serie.account.id})`}
                  />

                  <path
                    d={linePath}
                    fill="none"
                    stroke={serie.color}
                    strokeWidth={hoveredAccountId === serie.account.id ? 2.6 : 2}
                    strokeLinecap="round"
                  />

                  {coords.map((c, idx) => (
                    <circle
                      key={idx}
                      cx={c.x}
                      cy={c.y}
                      r={3.6}
                      fill="#111114"
                      stroke={serie.color}
                      strokeWidth={2}
                      className="cursor-pointer"
                      onMouseEnter={() =>
                        setHoveredPoint({
                          memberName: serie.memberName,
                          accountName: `${serie.account.game_name}#${serie.account.tag_line}`,
                          accountKind: serie.account.account_kind,
                          snap: c.p,
                          color: serie.color,
                          xPct: (c.x / w) * 100,
                          yPct: (c.y / h) * 100,
                        })
                      }
                      onMouseLeave={() => setHoveredPoint(null)}
                      onClick={() =>
                        onSelectMember && onSelectMember(serie.account.member_id)
                      }
                    />
                  ))}

                  {/* Ikona konta na końcu linii */}
                  <g
                    transform={`translate(${last.x + 8}, ${last.y - 9})`}
                    className="cursor-pointer"
                    onClick={() =>
                      onSelectMember && onSelectMember(serie.account.member_id)
                    }
                  >
                    <clipPath id={`clip-end-${serie.account.id}`}>
                      <circle cx="9" cy="9" r="8" />
                    </clipPath>
                    <circle
                      cx="9"
                      cy="9"
                      r="9"
                      fill="#111114"
                      stroke={serie.color}
                      strokeWidth="1.5"
                    />
                    <image
                      href={profileIconUrl(serie.account.profile_icon_id)}
                      x="1"
                      y="1"
                      width="16"
                      height="16"
                      clipPath={`url(#clip-end-${serie.account.id})`}
                    />
                  </g>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};
