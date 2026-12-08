import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  Crosshair,
  Crown,
  Layers,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { RiotAccount, SquadData, SquadMember, TrackedPlayer } from "../types";
import {
  formatLpTotal,
  formatRankShort,
  formatSignedLp,
  isApex,
  tierStyle,
  timeAgo,
  winrate,
} from "../lib/ranks";
import {
  getChampionIconCandidates,
  getChampionName,
  getMemberAvatarCandidates,
  getMemberBannerCandidates,
  getMemberBannerUrl,
  getProfileIconCandidates,
  ROLE_LABELS,
  TAG_META,
} from "../lib/champions";
import {
  AccountAnalytics,
  computeAccountAnalytics,
} from "../lib/squadService";
import { RankCrest } from "./RankCrest";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";
import { HeroLpChart } from "./HeroLpChart";

interface LeaderboardViewProps {
  squad: SquadData;
  intListPlayers: TrackedPlayer[];
  lcuConnected: boolean;
  syncingAll: boolean;
  isCloudReady?: boolean;
  onSyncAll: () => void;
  onGoToProfiles: () => void;
  onGoToSettings?: () => void;
  onSelectMember: (memberId: string) => void;
  snipeTargetMemberId?: string | null;
  onToggleSnipe?: (member: SquadMember) => void;
}

interface EnrichedAccountRow {
  account: RiotAccount;
  member: SquadMember;
  stats: AccountAnalytics;
  recentForm: boolean[];
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  squad,
  intListPlayers,
  lcuConnected,
  syncingAll,
  isCloudReady = true,
  onSyncAll,
  onGoToProfiles,
  onGoToSettings,
  onSelectMember,
  snipeTargetMemberId,
  onToggleSnipe,
}) => {
  const [showSmurfs, setShowSmurfs] = useState(true);

  const memberMap = useMemo(
    () => new Map(squad.members.map((m) => [m.id, m])),
    [squad.members]
  );

  const allRows: EnrichedAccountRow[] = useMemo(() => {
    return squad.accounts
      .map((acc) => {
        const member = memberMap.get(acc.member_id);
        if (!member) return null;
        const recentForm = acc.puuid
          ? squad.entries
              .filter((e) => e.puuid === acc.puuid)
              .sort(
                (a, b) =>
                  new Date(b.played_at).getTime() -
                  new Date(a.played_at).getTime()
              )
              .slice(0, 5)
              .map((e) => e.win)
              .reverse()
          : [];
        return {
          account: acc,
          member,
          stats: computeAccountAnalytics(acc, squad.snapshots, squad.entries),
          recentForm,
        };
      })
      .filter((x): x is EnrichedAccountRow => x !== null)
      .sort((a, b) => b.account.solo_lp_total - a.account.solo_lp_total);
  }, [squad, memberMap]);

  const displayedRows = useMemo(() => {
    if (showSmurfs) return allRows;
    const seenMembers = new Set<string>();
    return allRows.filter((row) => {
      if (seenMembers.has(row.member.id)) return false;
      seenMembers.add(row.member.id);
      return true;
    });
  }, [allRows, showSmurfs]);

  const topKing = allRows.find((r) => r.account.solo_lp_total >= 0) ?? null;

  const squadAvgLpTotal = useMemo(() => {
    const seen = new Set<string>();
    const bestRanked: number[] = [];
    for (const r of allRows) {
      if (r.account.solo_lp_total >= 0 && !seen.has(r.member.id)) {
        seen.add(r.member.id);
        bestRanked.push(r.account.solo_lp_total);
      }
    }
    if (bestRanked.length === 0) return -1;
    return Math.round(bestRanked.reduce((a, b) => a + b, 0) / bestRanked.length);
  }, [allRows]);

  const bestToday = useMemo(() => {
    const pos = [...allRows].sort(
      (a, b) => b.stats.dailyDeltaLp - a.stats.dailyDeltaLp
    )[0];
    return pos && pos.stats.dailyDeltaLp > 0 ? pos : null;
  }, [allRows]);

  const worstToday = useMemo(() => {
    const neg = [...allRows].sort(
      (a, b) => a.stats.dailyDeltaLp - b.stats.dailyDeltaLp
    )[0];
    return neg && neg.stats.dailyDeltaLp < 0 ? neg : null;
  }, [allRows]);

  const activityFeed = useMemo(() => {
    const puuidToAcc = new Map(
      squad.accounts
        .filter((a) => a.puuid)
        .map((a) => [a.puuid as string, a])
    );

    const matchEvents = squad.entries
      .filter((e) => puuidToAcc.has(e.puuid))
      .slice(0, 6)
      .map((e) => {
        const acc = puuidToAcc.get(e.puuid)!;
        const m = memberMap.get(acc.member_id);
        return {
          id: `m-${e.game_id}-${e.puuid}`,
          ts: new Date(e.played_at).getTime(),
          kind: "match" as const,
          memberId: acc.member_id,
          nickname: m?.nickname ?? acc.game_name,
          win: e.win,
          champId: e.champion_id,
          kda: `${e.kills}/${e.deaths}/${e.assists}`,
          when: timeAgo(e.played_at),
        };
      });

    const noteEvents = intListPlayers
      .flatMap((p) =>
        p.notes.map((n) => ({
          id: `n-${n.id}`,
          ts: new Date(n.created_at).getTime(),
          kind: "note" as const,
          target: `${p.game_name}#${p.tag_line}`,
          tag: n.tag,
          author: n.added_by,
          reason: n.reason,
          when: timeAgo(n.created_at),
        }))
      )
      .slice(0, 4);

    return [...matchEvents, ...noteEvents]
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 8);
  }, [squad.accounts, squad.entries, intListPlayers, memberMap]);

  if (squad.members.length === 0 || squad.accounts.length === 0) {
    return (
      <div className="surface-card p-12 text-center space-y-4">
        <div className="space-y-1.5 max-w-md mx-auto">
          <h2 className="text-base font-semibold text-zinc-100">
            Brak profili
          </h2>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Dodaj profil lub wklej Kod Ekipy w Ustawieniach.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <button
            onClick={onGoToProfiles}
            className="btn-primary-sleek px-4 py-2 font-medium text-xs inline-flex items-center gap-1.5"
          >
            <span>Dodaj profil</span>
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          {!isCloudReady && onGoToSettings && (
            <button
              onClick={onGoToSettings}
              className="btn-secondary-sleek px-4 py-2 font-medium text-xs"
            >
              Kod ekipy
            </button>
          )}
        </div>
      </div>
    );
  }

  const kingStyle = topKing ? tierStyle(topKing.account.solo_tier) : null;
  const kingWr = topKing
    ? winrate(topKing.account.solo_wins, topKing.account.solo_losses)
    : null;

  return (
    <div className="space-y-5">
      {/* STREFA HERO: Zwarta Karta Lidera (#1) z ambient glow rangi + Wykres LP */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-4 flex flex-col gap-3">
          {topKing && kingStyle && (
            <div
              onClick={() => onSelectMember(topKing.member.id)}
              style={{
                backgroundImage: `radial-gradient(135% 115% at 100% 0%, ${kingStyle.ambientHex} 0%, rgba(16,16,22,0) 70%)`,
              }}
              className="group hero-aura-card relative overflow-hidden p-4 cursor-pointer flex-1 flex flex-col justify-between gap-4 hover:border-white/[0.18] transition-all duration-200"
            >
              {/* Splash art postaci/skina z profilu lidera w prawym tle */}
              <SmartImg
                candidates={getMemberBannerCandidates(topKing.member)}
                className="absolute right-0 top-0 w-4/5 h-full object-cover object-[center_20%] opacity-55 group-hover:opacity-65 group-hover:scale-[1.02] transition-all duration-300 pointer-events-none [mask-image:linear-gradient(to_left,black_35%,transparent_96%)]"
                loading="eager"
                hideOnFail
              />

              {/* Wiersz 1: Glowing #1 Lider badge + Rola + strzałka */}
              <div className="relative flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold backdrop-blur-md ${kingStyle.badge}`}
                  >
                    <Crown className="w-3 h-3" strokeWidth={1.75} />
                    <span>#1 Lider</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-300">
                    <RoleIcon
                      role={topKing.member.role_main}
                      className="w-3 h-3 text-zinc-300"
                    />
                    {ROLE_LABELS[topKing.member.role_main] ||
                      topKing.member.role_main}
                  </span>
                </div>

                <ChevronRight
                  className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all duration-150 ease-out"
                  strokeWidth={1.5}
                />
              </div>

              {/* Wiersz 2: Avatar + Nick + Emblemat Rangi */}
              <div className="relative flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <SmartImg
                    candidates={getMemberAvatarCandidates(topKing.member, [
                      topKing.account,
                    ])}
                    className={`w-12 h-12 rounded-xl border-2 ${kingStyle.ring} ring-2 ring-black/40 bg-zinc-900 object-cover object-top shrink-0`}
                    loading="eager"
                  />
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-white truncate">
                      {topKing.member.nickname}
                    </div>
                    <div className="text-xs text-zinc-300/80 font-mono-code truncate">
                      {topKing.account.game_name}#{topKing.account.tag_line}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-right">
                    <div className={`text-sm font-semibold ${kingStyle.text}`}>
                      {formatRankShort(
                        topKing.account.solo_tier,
                        topKing.account.solo_division
                      )}
                    </div>
                    <div className="text-xs font-num font-semibold text-white">
                      {topKing.account.solo_lp} LP
                    </div>
                  </div>
                  <RankCrest tier={topKing.account.solo_tier} size="lg" />
                </div>
              </div>

              {/* Wiersz 3: Statystyki + portrety championów */}
              <div className="relative pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 font-num">
                  <span>
                    <span className="text-zinc-400 mr-1 font-sans">WR</span>
                    <strong className="text-white font-semibold">
                      {kingWr !== null ? `${kingWr}%` : "—"}
                    </strong>
                  </span>
                  <span>
                    <span className="text-zinc-400 mr-1 font-sans">Dziś</span>
                    <strong
                      className={`font-semibold ${
                        topKing.stats.dailyDeltaLp > 0
                          ? "text-emerald-400"
                          : topKing.stats.dailyDeltaLp < 0
                          ? "text-rose-400"
                          : "text-zinc-400"
                      }`}
                    >
                      {formatSignedLp(topKing.stats.dailyDeltaLp)}
                    </strong>
                  </span>
                </div>

                {topKing.stats.topChamps.length > 0 && (
                  <div className="flex items-center -space-x-1.5">
                    {topKing.stats.topChamps.map((ch) => (
                      <SmartImg
                        key={ch.championId}
                        candidates={getChampionIconCandidates(ch.championId)}
                        className="w-6 h-6 rounded-full ring-2 ring-[#111116] object-cover"
                        title={`${getChampionName(ch.championId)} · ${ch.kda} KDA`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3 kompaktowe karty KPI z subtelnym glow w rogu */}
          <div className="grid grid-cols-3 gap-2.5">
            <div
              style={{
                backgroundImage:
                  "radial-gradient(120% 100% at 100% 0%, rgba(129,140,248,0.12) 0%, rgba(17,17,22,0) 70%)",
              }}
              className="surface-card p-3"
            >
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Średnia</span>
                <Layers className="w-3.5 h-3.5 text-indigo-300/80" strokeWidth={1.5} />
              </div>
              <div className="text-xs font-semibold text-white mt-1.5 font-num leading-snug">
                {formatLpTotal(squadAvgLpTotal)}
              </div>
            </div>

            <div
              onClick={() => bestToday && onSelectMember(bestToday.member.id)}
              style={{
                backgroundImage:
                  "radial-gradient(120% 100% at 100% 0%, rgba(52,211,153,0.12) 0%, rgba(17,17,22,0) 70%)",
              }}
              className={`p-3 ${
                bestToday
                  ? "surface-card-interactive cursor-pointer"
                  : "surface-card"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Plus dnia</span>
                <TrendingUp
                  className="w-3.5 h-3.5 text-emerald-400"
                  strokeWidth={1.5}
                />
              </div>
              {bestToday ? (
                <div className="mt-1.5">
                  <div className="text-xs font-medium text-white truncate">
                    {bestToday.member.nickname}
                  </div>
                  <div className="text-[11px] font-num font-semibold text-emerald-400">
                    +{bestToday.stats.dailyDeltaLp} LP
                  </div>
                </div>
              ) : (
                <div className="text-xs text-zinc-600 mt-1.5 font-num">—</div>
              )}
            </div>

            <div
              onClick={() => worstToday && onSelectMember(worstToday.member.id)}
              style={{
                backgroundImage:
                  "radial-gradient(120% 100% at 100% 0%, rgba(251,113,133,0.12) 0%, rgba(17,17,22,0) 70%)",
              }}
              className={`p-3 ${
                worstToday
                  ? "surface-card-interactive cursor-pointer"
                  : "surface-card"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Spadek</span>
                <TrendingDown
                  className="w-3.5 h-3.5 text-rose-400"
                  strokeWidth={1.5}
                />
              </div>
              {worstToday ? (
                <div className="mt-1.5">
                  <div className="text-xs font-medium text-white truncate">
                    {worstToday.member.nickname}
                  </div>
                  <div className="text-[11px] font-num font-semibold text-rose-400">
                    {worstToday.stats.dailyDeltaLp} LP
                  </div>
                </div>
              ) : (
                <div className="text-xs text-zinc-600 mt-1.5 font-num">—</div>
              )}
            </div>
          </div>
        </div>

        {/* Prawa kolumna Hero (8/12): Wykres LP */}
        <div className="xl:col-span-8">
          <HeroLpChart squad={squad} onSelectMember={onSelectMember} />
        </div>
      </div>

      {/* DOLNA STREFA: Tabela Rankingu + Oś Aktywności */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex p-0.5 rounded-lg bg-[#111114] border border-white/[0.07]">
              <button
                onClick={() => setShowSmurfs(true)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all duration-150 ease-out ${
                  showSmurfs
                    ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                    : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                }`}
              >
                Wszystkie konta{" "}
                <span className="font-num text-[11px] ml-0.5 text-zinc-400">
                  {allRows.length}
                </span>
              </button>
              <button
                onClick={() => setShowSmurfs(false)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all duration-150 ease-out ${
                  !showSmurfs
                    ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                    : "text-zinc-500 hover:text-zinc-300 border border-transparent"
                }`}
              >
                Tylko główne{" "}
                <span className="font-num text-[11px] ml-0.5 text-zinc-400">
                  {squad.members.length}
                </span>
              </button>
            </div>

            <button
              onClick={onSyncAll}
              disabled={!lcuConnected || syncingAll}
              className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`}
                strokeWidth={1.5}
              />
              <span>Synchronizuj z LoL</span>
            </button>
          </div>

          {/* Tabela kont — strzałka pojawia się wyłącznie przy hoverze wiersza */}
          <div className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[11px] font-medium text-zinc-500">
                    <th className="py-2.5 pl-4 pr-2 w-9">#</th>
                    <th className="py-2.5 px-3">Gracz</th>
                    <th className="py-2.5 px-3">Ranga & LP</th>
                    <th className="py-2.5 px-3">WR & Forma</th>
                    <th className="py-2.5 px-3">Dziś</th>
                    <th className="py-2.5 px-3">MMR</th>
                    <th className="py-2.5 pl-2 pr-4 w-24 text-right">Main</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-xs">
                  {displayedRows.map((row, index) => {
                    const { account, member, stats, recentForm } = row;
                    const st = tierStyle(account.solo_tier);
                    const wr = winrate(account.solo_wins, account.solo_losses);
                    const isLive = account.live_status === "IN_GAME";
                    const lpBar =
                      account.solo_tier === "UNRANKED"
                        ? 0
                        : isApex(account.solo_tier)
                        ? 100
                        : Math.min(100, Math.max(4, account.solo_lp));

                    const bannerUrl = getMemberBannerUrl(member).replace(
                      /["()]/g,
                      ""
                    );

                    return (
                      <tr
                        key={account.id}
                        onClick={() => onSelectMember(member.id)}
                        style={{
                          backgroundImage: `linear-gradient(90deg, rgba(15,15,21,0.96) 44%, rgba(15,15,21,0.68) 100%), url("${bannerUrl}")`,
                          backgroundSize: "cover",
                          backgroundPosition: "center 22%",
                        }}
                        className="group hover:brightness-110 cursor-pointer transition-all duration-150 ease-out"
                      >
                        <td className="py-3 pl-4 pr-2 font-num text-[11px]">
                          {index === 0 ? (
                            <span className="inline-flex items-center justify-center w-6 h-5 rounded-md bg-amber-400/18 border border-amber-300/40 text-amber-200 font-semibold shadow-[0_0_10px_rgba(251,191,36,0.25)]">
                              1
                            </span>
                          ) : index === 1 ? (
                            <span className="inline-flex items-center justify-center w-6 h-5 rounded-md bg-slate-300/15 border border-slate-300/35 text-slate-200 font-semibold">
                              2
                            </span>
                          ) : index === 2 ? (
                            <span className="inline-flex items-center justify-center w-6 h-5 rounded-md bg-amber-600/18 border border-amber-500/35 text-amber-300 font-semibold">
                              3
                            </span>
                          ) : (
                            <span className="text-zinc-500 pl-1.5">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                          )}
                        </td>

                        {/* Gracz + ikona roli */}
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <div className="relative shrink-0">
                              <SmartImg
                                candidates={getProfileIconCandidates(account.profile_icon_id)}
                                className={`w-8 h-8 rounded-lg ring-1 ${
                                  index === 0 ? "ring-amber-300/45" : "ring-white/15"
                                } bg-zinc-900 object-cover`}
                              />
                              {isLive && (
                                <span
                                  className="w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#111114] shadow-[0_0_8px_rgba(52,211,153,0.9)] absolute -bottom-0.5 -right-0.5"
                                  title="Aktualnie w grze"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <RoleIcon
                                  role={member.role_main}
                                  className="w-3 h-3 text-zinc-500 shrink-0"
                                />
                                <span className="font-medium text-[13px] text-zinc-100 group-hover:text-white">
                                  {member.nickname}
                                </span>
                                {account.account_kind !== "MAIN" && (
                                  <span className="px-1.5 py-0.2 rounded bg-white/[0.05] border border-white/[0.07] text-zinc-400 text-[10px] font-mono-code">
                                    {account.account_kind}
                                  </span>
                                )}
                              </div>
                              <div className="text-zinc-500 font-mono-code text-[11px] truncate">
                                {account.game_name}#{account.tag_line}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Ranga + kolorowy pasek LP wg rangi */}
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <RankCrest tier={account.solo_tier} size="sm" />
                            <div className="min-w-[108px]">
                              <div className="flex items-baseline justify-between gap-2">
                                <span
                                  className={`font-semibold text-[12px] ${st.text}`}
                                >
                                  {formatRankShort(
                                    account.solo_tier,
                                    account.solo_division
                                  )}
                                </span>
                                {account.solo_tier !== "UNRANKED" && (
                                  <span className="text-zinc-300 font-num text-[11px]">
                                    {account.solo_lp} LP
                                  </span>
                                )}
                              </div>
                              {account.solo_tier === "UNRANKED" &&
                              account.flex_tier !== "UNRANKED" ? (
                                <div className="text-[10px] text-zinc-400 font-num mt-0.5">
                                  Flex:{" "}
                                  {formatRankShort(
                                    account.flex_tier,
                                    account.flex_division
                                  )}{" "}
                                  {account.flex_lp} LP
                                </div>
                              ) : (
                                account.solo_tier !== "UNRANKED" && (
                                  <div className="h-[3px] w-full rounded-full bg-white/[0.06] mt-1 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${st.bar}`}
                                      style={{ width: `${lpBar}%` }}
                                    />
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Winrate + ostatnie 5 gier */}
                        <td className="py-3 px-3 font-num">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-semibold ${
                                wr !== null && wr >= 55
                                  ? "text-emerald-400"
                                  : wr !== null && wr <= 46
                                  ? "text-rose-400"
                                  : "text-zinc-200"
                              }`}
                            >
                              {wr !== null ? `${wr}%` : "—"}
                            </span>
                            <span className="text-zinc-500 text-[11px]">
                              {account.solo_wins}W {account.solo_losses}L
                            </span>
                          </div>
                          {recentForm.length > 0 && (
                            <div className="flex items-center gap-1 mt-1">
                              {recentForm.map((w, idx) => (
                                <span
                                  key={idx}
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    w ? "bg-emerald-400" : "bg-rose-400"
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                        </td>

                        {/* Dzisiaj */}
                        <td className="py-3 px-3 font-num">
                          <span
                            className={`font-medium ${
                              stats.dailyDeltaLp > 0
                                ? "text-emerald-400"
                                : stats.dailyDeltaLp < 0
                                ? "text-rose-400"
                                : "text-zinc-600"
                            }`}
                          >
                            {formatSignedLp(stats.dailyDeltaLp)}
                          </span>
                        </td>

                        {/* MMR */}
                        <td className="py-3 px-3 font-num text-[11px]">
                          {stats.avgWinLp !== null &&
                          stats.avgLossLp !== null ? (
                            <div>
                              <span className="text-emerald-400">
                                +{stats.avgWinLp}
                              </span>
                              <span className="text-zinc-600">/</span>
                              <span className="text-rose-400">
                                -{stats.avgLossLp}
                              </span>
                            </div>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>

                        {/* Portrety main championów + szybki przycisk Snajpuj w Q + strzałka po najechaniu */}
                        <td className="py-3 pl-2 pr-4">
                          <div className="flex items-center justify-end gap-2">
                            {stats.topChamps.length > 0 && (
                              <div className="flex items-center -space-x-1">
                                {stats.topChamps.slice(0, 3).map((ch) => (
                                  <SmartImg
                                    key={ch.championId}
                                    candidates={getChampionIconCandidates(
                                      ch.championId
                                    )}
                                    className="w-5 h-5 rounded-full ring-1 ring-[#111114] object-cover"
                                    title={getChampionName(ch.championId)}
                                  />
                                ))}
                              </div>
                            )}
                            {onToggleSnipe && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleSnipe(member);
                                }}
                                title={
                                  snipeTargetMemberId === member.id
                                    ? `Snajp aktywny na ${member.nickname} — kliknij, aby anulować`
                                    : `Snajpuj w kolejce ${member.nickname} (Auto-Q)`
                                }
                                className={`p-1 rounded-md transition-all duration-150 shrink-0 ${
                                  snipeTargetMemberId === member.id
                                    ? "bg-indigo-500/20 text-indigo-300 border border-indigo-400/35 opacity-100"
                                    : "text-zinc-500 hover:text-indigo-300 hover:bg-white/[0.06] opacity-0 group-hover:opacity-100"
                                }`}
                              >
                                <Crosshair
                                  className="w-3.5 h-3.5"
                                  strokeWidth={1.5}
                                />
                              </button>
                            )}
                            <ChevronRight
                              className="w-3.5 h-3.5 text-zinc-500 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all duration-150 ease-out shrink-0"
                              strokeWidth={1.5}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Oś aktywności ekipy (4/12) — bez zagnieżdżonych pudełek, czyste separatory */}
        <div className="xl:col-span-4 surface-card overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200 flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
              Ostatnia aktywność
            </span>
            <span className="text-[11px] text-zinc-500">Na żywo</span>
          </div>

          {activityFeed.length === 0 ? (
            <p className="text-xs text-zinc-500 p-6 text-center">
              Brak zarejestrowanej aktywności.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {activityFeed.map((ev) =>
                ev.kind === "match" ? (
                  <div
                    key={ev.id}
                    onClick={() => onSelectMember(ev.memberId)}
                    className={`relative px-4 py-2.5 hover:bg-white/[0.04] flex items-center justify-between gap-2.5 cursor-pointer transition-colors duration-150 ease-out text-xs ${
                      ev.win
                        ? "bg-gradient-to-r from-emerald-500/[0.04] via-transparent to-transparent"
                        : "bg-gradient-to-r from-rose-500/[0.04] via-transparent to-transparent"
                    }`}
                  >
                    <span
                      className={`absolute left-0 top-2 bottom-2 w-[2px] rounded-r ${
                        ev.win ? "bg-emerald-400" : "bg-rose-400"
                      }`}
                    />
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SmartImg
                        candidates={getChampionIconCandidates(ev.champId)}
                        className="w-7 h-7 rounded-lg ring-1 ring-white/10 shrink-0 object-cover"
                      />
                      <div className="min-w-0">
                        <div className="truncate">
                          <strong className="text-zinc-100 font-medium">
                            {ev.nickname}
                          </strong>{" "}
                          <span
                            className={
                              ev.win ? "text-emerald-400" : "text-rose-400"
                            }
                          >
                            {ev.win ? "wygrał" : "przegrał"}
                          </span>{" "}
                          <span className="text-zinc-500">
                            · {getChampionName(ev.champId)}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 font-num">
                          {ev.kda} KDA · {ev.when}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    key={ev.id}
                    className="relative px-4 py-2.5 hover:bg-white/[0.04] bg-gradient-to-r from-rose-500/[0.04] via-transparent to-transparent transition-colors duration-150 ease-out space-y-1 text-xs"
                  >
                    <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-amber-400/80" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-300 truncate">
                        <strong className="text-zinc-100 font-medium">
                          {ev.author}
                        </strong>{" "}
                        zgłosił{" "}
                        <span className="font-mono-code text-rose-300">
                          {ev.target}
                        </span>
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded border text-[10px] font-mono-code font-medium shrink-0 ${
                          TAG_META[ev.tag].badgeClass
                        }`}
                      >
                        {ev.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 line-clamp-1">
                      „{ev.reason}” · {ev.when}
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
