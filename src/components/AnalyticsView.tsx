import React, { useMemo, useState } from "react";
import { SquadData } from "../types";
import {
  formatLpTotal,
  formatRank,
  formatSignedLp,
  tierStyle,
  winrate,
} from "../lib/ranks";
import {
  getMemberAvatarCandidates,
  getMemberBannerCandidates,
} from "../lib/champions";
import {
  computeAccountAnalytics,
  computeDuoSynergy,
} from "../lib/squadService";
import { HeroLpChart } from "./HeroLpChart";
import { SmartImg } from "./SmartImg";

interface AnalyticsViewProps {
  squad: SquadData;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ squad }) => {
  const memberById = useMemo(
    () => new Map(squad.members.map((m) => [m.id, m])),
    [squad.members]
  );

  const [h2hLeftId, setH2hLeftId] = useState<string>(squad.members[0]?.id ?? "");
  const [h2hRightId, setH2hRightId] = useState<string>(
    squad.members[1]?.id ?? squad.members[0]?.id ?? ""
  );

  const duoPairs = useMemo(() => computeDuoSynergy(squad), [squad]);

  const getBestAccountForMember = (mId: string) => {
    const accs = squad.accounts
      .filter((a) => a.member_id === mId)
      .sort((a, b) => b.solo_lp_total - a.solo_lp_total);
    const best = accs[0];
    if (!best) return null;
    return {
      member: memberById.get(mId)!,
      account: best,
      stats: computeAccountAnalytics(best, squad.snapshots, squad.entries),
    };
  };

  const effectiveLeftId =
    h2hLeftId && memberById.has(h2hLeftId)
      ? h2hLeftId
      : squad.members[0]?.id ?? "";
  const effectiveRightId =
    h2hRightId && memberById.has(h2hRightId)
      ? h2hRightId
      : squad.members[1]?.id ?? squad.members[0]?.id ?? "";

  const leftFighter = getBestAccountForMember(effectiveLeftId);
  const rightFighter = getBestAccountForMember(effectiveRightId);

  return (
    <div className="space-y-5">
      <h1 className="text-base font-semibold tracking-tight text-zinc-100">
        Statystyki
      </h1>

      {/* 1. Pełny wykres LP */}
      <HeroLpChart squad={squad} />

      {/* 2. Duo Synergy (czysty grid kart bez card-in-card) */}
      <section className="surface-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.07]">
          <h2 className="text-[13px] font-semibold text-zinc-100">
            Skuteczność Duo
          </h2>
        </div>

        {duoPairs.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            Brak wspólnych meczów między kontami ekipy.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/[0.06]">
            {duoPairs.map((pair) => {
              const highWr = pair.winrate >= 55;
              const lowWr = pair.winrate <= 45;

              return (
                <div
                  key={`${pair.memberA.id}-${pair.memberB.id}`}
                  className="px-5 py-4 hover:bg-white/[0.03] flex items-center justify-between gap-3 transition-colors duration-150 ease-out"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex -space-x-2 shrink-0">
                      <SmartImg
                        candidates={getMemberAvatarCandidates(pair.memberA)}
                        className="w-8 h-8 rounded-full ring-2 ring-[#111116] object-cover object-top"
                      />
                      <SmartImg
                        candidates={getMemberAvatarCandidates(pair.memberB)}
                        className="w-8 h-8 rounded-full ring-2 ring-[#111116] object-cover object-top"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-xs text-zinc-100">
                        {pair.memberA.nickname} + {pair.memberB.nickname}
                      </div>
                      <div className="text-[11px] text-zinc-500 font-num mt-0.5">
                        {pair.games} gier ({pair.wins}W {pair.losses}L) · {pair.combinedKda} KDA
                      </div>
                      <div className="h-[3px] w-28 rounded-full bg-white/[0.06] mt-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            highWr
                              ? "bg-emerald-400"
                              : lowWr
                              ? "bg-rose-400"
                              : "bg-indigo-400"
                          }`}
                          style={{ width: `${pair.winrate}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    className={`text-base font-semibold font-num ${
                      highWr
                        ? "text-emerald-400"
                        : lowWr
                        ? "text-rose-400"
                        : "text-zinc-200"
                    }`}
                  >
                    {pair.winrate}%
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Head-to-Head 1v1 (bez ramki w ramce) */}
      {squad.members.length >= 2 && leftFighter && rightFighter && (
        <section className="surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-[13px] font-semibold text-zinc-100">
              1v1
            </h2>

            <div className="flex items-center gap-2">
              <select
                value={effectiveLeftId}
                onChange={(e) => setH2hLeftId(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs font-medium text-zinc-100 focus:outline-none focus:border-indigo-400/40"
              >
                {squad.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nickname}
                  </option>
                ))}
              </select>
              <span className="text-xs text-zinc-500 font-semibold">VS</span>
              <select
                value={effectiveRightId}
                onChange={(e) => setH2hRightId(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs font-medium text-zinc-100 focus:outline-none focus:border-indigo-400/40"
              >
                {squad.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nickname}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 border-b border-white/[0.06] divide-x divide-white/[0.06]">
            {[
              { side: "left", fighter: leftFighter },
              { side: "right", fighter: rightFighter },
            ].map(({ side, fighter }) => (
              <div
                key={side}
                className={`relative overflow-hidden px-5 py-3.5 flex items-center gap-3 ${
                  side === "right" ? "flex-row-reverse text-right" : ""
                }`}
              >
                <SmartImg
                  candidates={getMemberBannerCandidates(fighter.member)}
                  className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-25 pointer-events-none"
                  hideOnFail
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#101016]/95 via-[#101016]/75 to-transparent pointer-events-none" />
                <SmartImg
                  candidates={getMemberAvatarCandidates(fighter.member, [
                    fighter.account,
                  ])}
                  className={`relative w-10 h-10 rounded-xl border ${
                    tierStyle(fighter.account.solo_tier).ring
                  } object-cover object-top bg-zinc-900 shrink-0`}
                />
                <div className="relative min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {fighter.member.nickname}
                  </div>
                  <div className="text-[11px] font-num text-zinc-400 truncate">
                    {fighter.account.game_name}#{fighter.account.tag_line}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="divide-y divide-white/[0.05] text-xs font-num">
            {[
              {
                label: "Ranga i LP",
                lVal: leftFighter.account.solo_lp_total,
                rVal: rightFighter.account.solo_lp_total,
                lClass: tierStyle(leftFighter.account.solo_tier).text,
                rClass: tierStyle(rightFighter.account.solo_tier).text,
                lText: formatRank(
                  leftFighter.account.solo_tier,
                  leftFighter.account.solo_division,
                  leftFighter.account.solo_lp
                ),
                rText: formatRank(
                  rightFighter.account.solo_tier,
                  rightFighter.account.solo_division,
                  rightFighter.account.solo_lp
                ),
              },
              {
                label: "Najwyższa ranga",
                lVal: leftFighter.account.peak_lp_total,
                rVal: rightFighter.account.peak_lp_total,
                lClass: "",
                rClass: "",
                lText: formatLpTotal(leftFighter.account.peak_lp_total),
                rText: formatLpTotal(rightFighter.account.peak_lp_total),
              },
              {
                label: "Winrate",
                lVal:
                  winrate(
                    leftFighter.account.solo_wins,
                    leftFighter.account.solo_losses
                  ) ?? -1,
                rVal:
                  winrate(
                    rightFighter.account.solo_wins,
                    rightFighter.account.solo_losses
                  ) ?? -1,
                lClass: "",
                rClass: "",
                lText: `${
                  winrate(
                    leftFighter.account.solo_wins,
                    leftFighter.account.solo_losses
                  ) ?? 0
                }%`,
                rText: `${
                  winrate(
                    rightFighter.account.solo_wins,
                    rightFighter.account.solo_losses
                  ) ?? 0
                }%`,
              },
              {
                label: "Bilans dzisiaj",
                lVal: leftFighter.stats.dailyDeltaLp,
                rVal: rightFighter.stats.dailyDeltaLp,
                lClass: "",
                rClass: "",
                lText: formatSignedLp(leftFighter.stats.dailyDeltaLp),
                rText: formatSignedLp(rightFighter.stats.dailyDeltaLp),
              },
              {
                label: "Rozegrane gry",
                lVal:
                  leftFighter.account.solo_wins + leftFighter.account.solo_losses,
                rVal:
                  rightFighter.account.solo_wins +
                  rightFighter.account.solo_losses,
                lClass: "",
                rClass: "",
                lText: `${
                  leftFighter.account.solo_wins + leftFighter.account.solo_losses
                }`,
                rText: `${
                  rightFighter.account.solo_wins +
                  rightFighter.account.solo_losses
                }`,
              },
            ].map((metric) => {
              const leftWins = metric.lVal > metric.rVal;
              const rightWins = metric.rVal > metric.lVal;
              const absL = Math.max(1, Math.abs(metric.lVal));
              const absR = Math.max(1, Math.abs(metric.rVal));
              const leftSharePct = Math.round((absL / (absL + absR)) * 100);

              return (
                <div
                  key={metric.label}
                  className="py-3 px-5 hover:bg-white/[0.03] transition-colors duration-150 space-y-2"
                >
                  <div className="grid grid-cols-3 items-center">
                    <div
                      className={
                        metric.lClass ||
                        (leftWins ? "font-semibold text-white" : "text-zinc-500")
                      }
                    >
                      {metric.lText}
                    </div>
                    <div className="text-center text-zinc-400 font-sans text-[11px]">
                      {metric.label}
                    </div>
                    <div
                      className={`text-right ${
                        metric.rClass ||
                        (rightWins ? "font-semibold text-white" : "text-zinc-500")
                      }`}
                    >
                      {metric.rText}
                    </div>
                  </div>
                  <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden flex">
                    <div
                      className={`h-full transition-all duration-300 ${
                        leftWins ? "bg-indigo-400" : "bg-zinc-600/70"
                      }`}
                      style={{ width: `${leftSharePct}%` }}
                    />
                    <div
                      className={`h-full transition-all duration-300 ${
                        rightWins ? "bg-purple-400" : "bg-zinc-700/70"
                      }`}
                      style={{ width: `${100 - leftSharePct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
