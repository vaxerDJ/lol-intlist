import React from "react";
import { Crosshair, Loader2, Play, Radio, X } from "lucide-react";
import {
  LiveStatus,
  QueueSnipeConfig,
  QueueSnipeStatus,
  RiotAccount,
  SquadData,
  SquadMember,
} from "../types";
import { getMemberAvatarCandidates } from "../lib/champions";
import { formatRankShort, tierStyle, timeAgo } from "../lib/ranks";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";

interface QueueSniperCardProps {
  squad: SquadData;
  activeMemberId: string;
  lcuConnected: boolean;
  snipeConfig: QueueSnipeConfig | null;
  snipeStatus: QueueSnipeStatus;
  onArmSnipe: (
    member: SquadMember,
    options?: Partial<
      Pick<
        QueueSnipeConfig,
        "delayMs" | "matchQueueMode" | "autoRearmOnDodge"
      >
    >
  ) => void;
  onUpdateOptions: (
    patch: Partial<
      Pick<
        QueueSnipeConfig,
        "delayMs" | "matchQueueMode" | "autoRearmOnDodge"
      >
    >
  ) => void;
  onCancelSnipe: () => void;
  onTestSnipeNow: () => void;
  onSelectMember: (memberId: string) => void;
}

const STATUS_PRIORITY: Record<LiveStatus, number> = {
  IN_QUEUE: 5,
  CHAMP_SELECT: 4,
  IN_GAME: 3,
  LOBBY: 2,
  ONLINE: 1,
  OFFLINE: 0,
};

function getLiveBadge(acc: RiotAccount | undefined): {
  label: string;
  dotCls: string;
  badgeCls: string;
} {
  if (!acc) {
    return {
      label: "Brak kont",
      dotCls: "bg-zinc-600",
      badgeCls: "bg-white/[0.03] border-white/[0.06] text-zinc-500",
    };
  }
  const ageMin = (Date.now() - new Date(acc.live_updated_at).getTime()) / 60000;
  const fresh = ageMin <= 45;

  if (fresh && acc.live_status === "IN_QUEUE") {
    return {
      label: "W KOLEJCE",
      dotCls: "bg-amber-400 animate-pulse",
      badgeCls: "bg-amber-500/15 border-amber-400/35 text-amber-200",
    };
  }
  if (fresh && acc.live_status === "CHAMP_SELECT") {
    return {
      label: "Champ Select",
      dotCls: "bg-indigo-400",
      badgeCls: "bg-indigo-500/15 border-indigo-400/35 text-indigo-200",
    };
  }
  if (fresh && acc.live_status === "IN_GAME") {
    return {
      label: "W grze",
      dotCls: "bg-emerald-400",
      badgeCls: "bg-emerald-500/12 border-emerald-400/30 text-emerald-300",
    };
  }
  if (fresh && acc.live_status === "LOBBY") {
    return {
      label: "W lobby",
      dotCls: "bg-sky-400",
      badgeCls: "bg-sky-500/12 border-sky-400/30 text-sky-300",
    };
  }
  if (fresh && acc.live_status === "ONLINE") {
    return {
      label: "Online",
      dotCls: "bg-emerald-400/80",
      badgeCls: "bg-white/[0.04] border-white/[0.08] text-zinc-300",
    };
  }
  return {
    label: `Offline · ${timeAgo(acc.live_updated_at)}`,
    dotCls: "bg-zinc-600",
    badgeCls: "bg-white/[0.02] border-white/[0.05] text-zinc-500",
  };
}

export const QueueSniperCard: React.FC<QueueSniperCardProps> = ({
  squad,
  activeMemberId,
  lcuConnected,
  snipeConfig,
  snipeStatus,
  onArmSnipe,
  onUpdateOptions,
  onCancelSnipe,
  onTestSnipeNow,
  onSelectMember,
}) => {
  const membersWithBest = squad.members
    .map((m) => {
      const accs = squad.accounts.filter((a) => a.member_id === m.id);
      const sortedByLive = [...accs].sort((a, b) => {
        const pDiff =
          (STATUS_PRIORITY[b.live_status] ?? 0) -
          (STATUS_PRIORITY[a.live_status] ?? 0);
        if (pDiff !== 0) return pDiff;
        return b.solo_lp_total - a.solo_lp_total;
      });
      const bestRank = [...accs].sort(
        (a, b) => b.solo_lp_total - a.solo_lp_total
      )[0];
      return {
        member: m,
        accounts: accs,
        liveAccount: sortedByLive[0],
        bestRankAccount: bestRank,
      };
    })
    .sort((a, b) => {
      const aSnipe = snipeConfig?.targetMemberId === a.member.id ? 1 : 0;
      const bSnipe = snipeConfig?.targetMemberId === b.member.id ? 1 : 0;
      if (aSnipe !== bSnipe) return bSnipe - aSnipe;
      const pDiff =
        (b.liveAccount ? STATUS_PRIORITY[b.liveAccount.live_status] ?? 0 : -1) -
        (a.liveAccount ? STATUS_PRIORITY[a.liveAccount.live_status] ?? 0 : -1);
      if (pDiff !== 0) return pDiff;
      return (
        (b.bestRankAccount?.solo_lp_total ?? -1) -
        (a.bestRankAccount?.solo_lp_total ?? -1)
      );
    });

  return (
    <section className="surface-card overflow-hidden">
      {/* Nagłówek karty */}
      <div className="px-5 py-4 border-b border-white/[0.06] flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-start gap-3">
          <div
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
              snipeConfig
                ? "bg-indigo-500/15 border-indigo-400/35 text-indigo-300"
                : "bg-white/[0.04] border-white/[0.07] text-zinc-400"
            }`}
          >
            <Crosshair className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[14px] font-semibold text-zinc-100">
                Snajper kolejki (Auto-Q)
              </h2>
              {snipeConfig ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/35 text-[11px] font-medium text-indigo-200">
                  <Radio className="w-3 h-3 animate-pulse" strokeWidth={1.5} />
                  Uzbrojony na: {snipeConfig.targetNickname}
                </span>
              ) : (
                <span className="text-[11px] text-zinc-500">Gotowy</span>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Wybierz osobę z ekipy — gdy tylko kliknie „Znajdź Mecz” w LoL, aplikacja automatycznie wrzuci Cię do tej samej kolejki.
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Cel musi mieć włączonego Squad Huba (LCU), aby na żywo przesłać moment wejścia w Q.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!lcuConnected && (
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300">
              Włącz LoL, aby odpalić Q lokalnie
            </span>
          )}
          {snipeConfig && (
            <button
              type="button"
              onClick={onCancelSnipe}
              className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Rozbrój</span>
            </button>
          )}
        </div>
      </div>

      {/* Pasek opcji aktywnego snajpera */}
      {snipeConfig && (
        <div className="px-5 py-3 border-b border-white/[0.06] bg-white/[0.015] flex items-center justify-between gap-4 flex-wrap text-xs">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-zinc-500">Opóźnienie:</span>
              <div className="inline-flex p-0.5 rounded-lg bg-[#09090B] border border-white/[0.07]">
                {[0, 1000, 2000, 3000].map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => onUpdateOptions({ delayMs: ms })}
                    className={`px-2 py-0.5 rounded-md font-num text-[11px] font-medium transition ${
                      snipeConfig.delayMs === ms
                        ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                        : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                    }`}
                  >
                    {ms / 1000}s
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={snipeConfig.matchQueueMode}
                onChange={(e) =>
                  onUpdateOptions({ matchQueueMode: e.target.checked })
                }
                className="rounded border-white/20 bg-[#09090B] accent-indigo-500"
              />
              <span>Dopasuj tryb (SoloQ/Flex/ARAM)</span>
            </label>

            <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={snipeConfig.autoRearmOnDodge}
                onChange={(e) =>
                  onUpdateOptions({ autoRearmOnDodge: e.target.checked })
                }
                className="rounded border-white/20 bg-[#09090B] accent-indigo-500"
              />
              <span>Ponów po dodge&apos;u</span>
            </label>
          </div>

          <button
            type="button"
            onClick={onTestSnipeNow}
            disabled={snipeStatus.state === "FIRING"}
            className="btn-secondary-sleek px-3 py-1.5 text-[11px] font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
            title="Przetestuj natychmiastowe odpalenie kolejki w Twoim LoL-u"
          >
            {snipeStatus.state === "FIRING" ? (
              <Loader2 className="w-3 h-3 animate-spin" strokeWidth={1.5} />
            ) : (
              <Play className="w-3 h-3 text-indigo-300" strokeWidth={1.5} />
            )}
            <span>Testuj odpalenie Q</span>
          </button>
        </div>
      )}

      {/* Lista graczy do snajpienia */}
      {membersWithBest.length === 0 ? (
        <div className="p-6 text-center text-xs text-zinc-500">
          Brak profili ekipy. Dodaj profile w zakładce „Konta”.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.05]">
          {membersWithBest.map(
            ({ member, accounts, liveAccount, bestRankAccount }) => {
              const isTarget = snipeConfig?.targetMemberId === member.id;
              const isMe = activeMemberId === member.id;
              const badge = getLiveBadge(liveAccount);
              const rankSt = bestRankAccount
                ? tierStyle(bestRankAccount.solo_tier)
                : tierStyle("UNRANKED");

              return (
                <div
                  key={member.id}
                  className={`px-5 py-3 flex items-center justify-between gap-3 flex-wrap transition-colors duration-150 ${
                    isTarget
                      ? "bg-indigo-500/[0.07]"
                      : "hover:bg-[#18181C]/70"
                  }`}
                >
                  <div
                    onClick={() => onSelectMember(member.id)}
                    className="flex items-center gap-3 min-w-0 cursor-pointer"
                  >
                    <SmartImg
                      candidates={getMemberAvatarCandidates(member, accounts)}
                      className="w-9 h-9 rounded-lg ring-1 ring-white/10 object-cover object-top bg-zinc-900 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <RoleIcon
                          role={member.role_main}
                          className="w-3 h-3 text-zinc-400 shrink-0"
                        />
                        <span className="text-xs font-semibold text-zinc-100 hover:text-white truncate">
                          {member.nickname}
                        </span>
                        {isMe && (
                          <span className="text-[10px] text-zinc-500 font-medium">
                            (Ty)
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-medium font-num ${badge.badgeCls}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${badge.dotCls}`}
                          />
                          {badge.label}
                        </span>
                      </div>

                      <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-2 font-num truncate">
                        <span>
                          {accounts.length}{" "}
                          {accounts.length === 1
                            ? "konto"
                            : accounts.length >= 2 && accounts.length <= 4
                            ? "konta"
                            : "kont"}
                        </span>
                        {bestRankAccount && (
                          <>
                            <span>·</span>
                            <span className={rankSt.text}>
                              {formatRankShort(
                                bestRankAccount.solo_tier,
                                bestRankAccount.solo_division
                              )}{" "}
                              {bestRankAccount.solo_tier !== "UNRANKED" &&
                                `${bestRankAccount.solo_lp} LP`}
                            </span>
                          </>
                        )}
                        {liveAccount && (
                          <>
                            <span>·</span>
                            <span className="text-zinc-400 truncate">
                              {liveAccount.game_name}#{liveAccount.tag_line}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onArmSnipe(member)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-all duration-150 shrink-0 ${
                      isTarget
                        ? "bg-indigo-500/20 border-indigo-400/45 text-indigo-100 hover:bg-indigo-500/30"
                        : "btn-secondary-sleek"
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>
                      {isTarget ? "Cel namierzony · Anuluj" : "Snajpuj w Q"}
                    </span>
                  </button>
                </div>
              );
            }
          )}
        </div>
      )}
    </section>
  );
};
