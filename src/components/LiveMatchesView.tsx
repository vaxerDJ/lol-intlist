import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { LivePlayer, RiotAccount, SquadData } from "../types";
import { formatLpTotal, formatRank, tierStyle } from "../lib/ranks";
import {
  getChampionIconCandidates,
  getChampionName,
  ROLE_LABELS,
} from "../lib/champions";
import { RankCrest } from "./RankCrest";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";

interface LiveMatchesViewProps {
  squad: SquadData;
}

function formatElapsed(startedAtIso: string): string {
  const sec = Math.max(
    0,
    Math.floor((Date.now() - new Date(startedAtIso).getTime()) / 1000)
  );
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export const LiveMatchesView: React.FC<LiveMatchesViewProps> = ({ squad }) => {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const memberById = new Map(squad.members.map((m) => [m.id, m]));

  const activeAccounts: RiotAccount[] = squad.accounts.filter((acc) => {
    if (acc.live_status !== "IN_GAME" && acc.live_status !== "CHAMP_SELECT") {
      return false;
    }
    const ageMin =
      (Date.now() - new Date(acc.live_updated_at).getTime()) / 60000;
    return ageMin <= 45 && acc.live_match !== null;
  });

  const uniqueMatches = new Map<
    string,
    { hostAcc: RiotAccount; match: NonNullable<RiotAccount["live_match"]> }
  >();
  for (const acc of activeAccounts) {
    const m = acc.live_match!;
    const sig = m.players
      .map((p) => p.puuid)
      .sort()
      .join("|");
    if (!uniqueMatches.has(sig)) {
      uniqueMatches.set(sig, { hostAcc: acc, match: m });
    }
  }

  const renderTeamColumn = (
    players: LivePlayer[],
    label: string,
    avgLp: number,
    accentClass: string,
    headerBgClass: string
  ) => (
    <div>
      <div
        className={`px-3 py-2 mb-2 rounded-lg border border-white/[0.06] ${headerBgClass} flex items-center justify-between`}
      >
        <span className={`text-xs font-semibold ${accentClass}`}>{label}</span>
        <span className="text-xs text-zinc-400 font-num">
          Średnia:{" "}
          <strong className="text-zinc-100 font-medium">
            {formatLpTotal(avgLp)}
          </strong>
        </span>
      </div>

      <div className="divide-y divide-white/[0.04]">
        {players.map((p) => {
          const st = tierStyle(p.tier);
          const pos = ROLE_LABELS[p.position] || p.position || "";
          return (
            <div
              key={p.puuid}
              className={`py-2 px-2 rounded-lg flex items-center justify-between gap-2 transition-colors duration-150 ${
                p.isSquad ? "bg-indigo-500/[0.07]" : "hover:bg-[#18181C]"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <SmartImg
                  candidates={getChampionIconCandidates(p.championId)}
                  className="w-8 h-8 rounded-lg ring-1 ring-white/10 shrink-0 bg-zinc-900 object-cover"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-zinc-100 truncate">
                      {p.gameName}
                      <span className="text-zinc-500 font-mono-code font-normal">
                        #{p.tagLine}
                      </span>
                    </span>
                    {p.isSquad && (
                      <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-[10px] font-medium">
                        Ekipa
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                    {pos && (
                      <>
                        <RoleIcon role={p.position} className="w-3 h-3 text-zinc-400" />
                        <span className="text-zinc-400">{pos}</span>
                        <span>·</span>
                      </>
                    )}
                    <span>{getChampionName(p.championId)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <RankCrest tier={p.tier} size="sm" />
                <span className={`text-xs font-num font-medium ${st.text}`}>
                  {formatRank(p.tier, p.division, p.lp)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <h1 className="text-base font-semibold tracking-tight text-zinc-100">
        Mecze na żywo
      </h1>

      {uniqueMatches.size === 0 ? (
        <div className="surface-card p-8 text-center">
          <p className="text-xs text-zinc-500">
            Brak aktywnych meczów.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {[...uniqueMatches.values()].map(({ hostAcc, match }) => {
            const owner = memberById.get(hostAcc.member_id);
            const allies = match.players.filter((p) => p.team === "ALLY");
            const enemies = match.players.filter((p) => p.team === "ENEMY");

            const validTotals = match.players
              .map((p) => p.lpTotal)
              .filter((x) => x >= 0);
            const lobbyAvg =
              validTotals.length > 0
                ? Math.round(
                    validTotals.reduce((a, b) => a + b, 0) / validTotals.length
                  )
                : -1;

            return (
              <div key={hostAcc.id} className="surface-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap pb-3 border-b border-white/[0.07]">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/14 border border-emerald-400/30 text-emerald-200 text-xs font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                      {match.queueLabel}
                    </span>
                    <span className="text-sm font-semibold text-white">
                      {owner?.nickname ?? hostAcc.game_name}
                    </span>
                    <span className="text-xs text-zinc-400 font-num inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                      {formatElapsed(match.startedAt)}
                    </span>
                  </div>

                  <div className="px-3 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-400 font-num">
                    Średnia lobby:{" "}
                    <strong className="text-white font-semibold">
                      {formatLpTotal(lobbyAvg)}
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {renderTeamColumn(
                    allies,
                    "Drużyna sojuszników",
                    match.allyAvg,
                    "text-sky-300",
                    "bg-gradient-to-r from-sky-500/[0.10] via-sky-500/[0.03] to-transparent"
                  )}
                  {renderTeamColumn(
                    enemies,
                    "Drużyna przeciwna",
                    match.enemyAvg,
                    "text-rose-300",
                    "bg-gradient-to-r from-rose-500/[0.10] via-rose-500/[0.03] to-transparent"
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
