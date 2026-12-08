import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Crosshair,
  Crown,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  AccountKind,
  LcuSnapshot,
  SquadData,
  SquadMember,
  TrackedPlayer,
} from "../types";
import {
  getChampionIconCandidates,
  getChampionName,
  getMemberAvatarCandidates,
  getMemberBannerCandidates,
  getProfileIconCandidates,
  ROLE_LABELS,
  TAG_META,
} from "../lib/champions";
import {
  formatLpTotal,
  formatRank,
  formatRankShort,
  formatSignedLp,
  isApex,
  queueLabel,
  tierStyle,
  timeAgo,
  winrate,
} from "../lib/ranks";
import {
  AccountSyncResult,
  computeAccountAnalytics,
  computeDuoSynergy,
  hashPin,
  UpdateMemberProfileInput,
} from "../lib/squadService";
import { RankCrest } from "./RankCrest";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";
import { HeroLpChart } from "./HeroLpChart";
import { ProfileCustomizerModal } from "./ProfileCustomizerModal";

interface MemberProfileViewProps {
  member: SquadMember;
  squad: SquadData;
  intListPlayers: TrackedPlayer[];
  isActiveMe: boolean;
  hasActiveMember?: boolean;
  lcu: LcuSnapshot;
  syncingAll?: boolean;
  onSyncAll?: () => void;
  onBack?: () => void;
  onSelectMemberById: (memberId: string) => void;
  onSetAsMe: (member: SquadMember) => void;
  onAddAccount: (input: {
    memberId: string;
    gameName: string;
    tagLine: string;
    region: string;
    accountKind: AccountKind;
    knownPuuid?: string | null;
  }) => Promise<AccountSyncResult | null>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  onUpdateProfile: (input: UpdateMemberProfileInput) => Promise<void>;
  isSnipingMember?: boolean;
  onToggleSnipe?: (member: SquadMember) => void;
}

export const MemberProfileView: React.FC<MemberProfileViewProps> = ({
  member,
  squad,
  intListPlayers,
  isActiveMe,
  hasActiveMember = false,
  lcu,
  syncingAll = false,
  onSyncAll,
  onBack,
  onSelectMemberById,
  onSetAsMe,
  onAddAccount,
  onRemoveAccount,
  onUpdateProfile,
  isSnipingMember,
  onToggleSnipe,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [showClaimPin, setShowClaimPin] = useState(false);
  const [claimPin, setClaimPin] = useState("");
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [riotIdText, setRiotIdText] = useState("");
  const [accountKind, setAccountKind] = useState<AccountKind>("SMURF");
  const [region, setRegion] = useState(lcu.region || "EUNE");
  const [pinInput, setPinInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "warn" | "err";
    msg: string;
  } | null>(null);

  const memberAccounts = useMemo(
    () =>
      squad.accounts
        .filter((a) => a.member_id === member.id)
        .sort((a, b) => b.solo_lp_total - a.solo_lp_total),
    [squad.accounts, member.id]
  );

  const lcuMatchesThisMember = useMemo(() => {
    if (!lcu.connected) return false;
    const summLower = lcu.currentSummoner?.trim().toLowerCase() ?? "";
    return memberAccounts.some(
      (a) =>
        (lcu.currentPuuid && a.puuid === lcu.currentPuuid) ||
        (summLower && `${a.game_name}#${a.tag_line}`.toLowerCase() === summLower)
    );
  }, [lcu.connected, lcu.currentPuuid, lcu.currentSummoner, memberAccounts]);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);

    if (member.pin_hash) {
      if (hashPin(claimPin) !== member.pin_hash) {
        setClaimError("Nieprawidłowy PIN.");
        return;
      }
      onSetAsMe(member);
      setClaimPin("");
      setShowClaimPin(false);
      return;
    }

    if (lcuMatchesThisMember) {
      onSetAsMe(member);
      setShowClaimPin(false);
      return;
    }

    if (claimPin.trim().length < 4) {
      setClaimError("Ustaw PIN (min. 4 znaki).");
      return;
    }

    setClaiming(true);
    try {
      await onUpdateProfile({
        memberId: member.id,
        nickname: member.nickname,
        roleMain: member.role_main || "FILL",
        avatarChampionId: member.avatar_champion_id || 157,
        avatarIconId: member.avatar_icon_id ?? null,
        avatarCustomUrl: member.avatar_custom_url ?? null,
        avatarTileUrl: member.avatar_tile_url ?? null,
        bannerChampionId: member.banner_champion_id || member.avatar_champion_id || 157,
        bannerSkinId: member.banner_skin_id || (member.banner_champion_id || 157) * 1000,
        bannerSkinName: member.banner_skin_name ?? null,
        bannerSplashUrl: member.banner_splash_url ?? null,
        newPinCode: claimPin.trim(),
      });
      onSetAsMe(member);
      setClaimPin("");
      setShowClaimPin(false);
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : "Nie udało się zapisać PIN-u."
      );
    } finally {
      setClaiming(false);
    }
  };

  const enrichedAccounts = useMemo(
    () =>
      memberAccounts.map((acc) => ({
        account: acc,
        stats: computeAccountAnalytics(acc, squad.snapshots, squad.entries),
      })),
    [memberAccounts, squad.snapshots, squad.entries]
  );

  const bestAccount = enrichedAccounts[0] ?? null;
  const bestStyle = bestAccount
    ? tierStyle(bestAccount.account.solo_tier)
    : tierStyle("UNRANKED");

  const globalBestAccountId = useMemo(() => {
    const sorted = [...squad.accounts].sort(
      (a, b) => b.solo_lp_total - a.solo_lp_total
    );
    return sorted[0]?.solo_lp_total >= 0 ? sorted[0].id : null;
  }, [squad.accounts]);

  const totalGames = memberAccounts.reduce(
    (s, a) => s + a.solo_wins + a.solo_losses,
    0
  );
  const totalWins = memberAccounts.reduce((s, a) => s + a.solo_wins, 0);
  const totalLosses = memberAccounts.reduce((s, a) => s + a.solo_losses, 0);
  const combinedWr = winrate(totalWins, totalLosses);
  const combinedDailyLp = enrichedAccounts.reduce(
    (s, x) => s + x.stats.dailyDeltaLp,
    0
  );

  const notesAuthored = useMemo(() => {
    const nickLower = member.nickname.toLowerCase();
    return intListPlayers.flatMap((p) =>
      p.notes
        .filter((n) => n.added_by.toLowerCase() === nickLower)
        .map((n) => ({ player: p, note: n }))
    );
  }, [intListPlayers, member.nickname]);

  const badges = useMemo(() => {
    const list: Array<{ label: string; style: string; isKing?: boolean }> = [];
    if (
      bestAccount &&
      globalBestAccountId &&
      bestAccount.account.id === globalBestAccountId
    ) {
      list.push({
        label: "#1 Lider Rankingu",
        style: bestStyle.badge,
        isKing: true,
      });
    }
    if (
      memberAccounts.some((a) => {
        const g = a.solo_wins + a.solo_losses;
        return g >= 15 && (a.solo_wins / g) * 100 >= 60;
      })
    ) {
      list.push({
        label: "Smurf 60%+ WR",
        style: "bg-emerald-500/12 text-emerald-300 border-emerald-400/25",
      });
    }
    if (enrichedAccounts.some((x) => x.stats.streak >= 3)) {
      list.push({
        label: "Seria zwycięstw",
        style: "bg-sky-500/12 text-sky-300 border-sky-400/25",
      });
    }
    if (totalGames >= 150) {
      list.push({
        label: "150+ gier",
        style: "bg-white/[0.05] text-zinc-300 border-white/[0.09]",
      });
    }
    if (notesAuthored.length >= 2) {
      list.push({
        label: `Zgłoszenia (${notesAuthored.length})`,
        style: "bg-rose-500/12 text-rose-300 border-rose-400/25",
      });
    }
    return list;
  }, [
    bestAccount,
    bestStyle.badge,
    globalBestAccountId,
    memberAccounts,
    enrichedAccounts,
    totalGames,
    notesAuthored.length,
  ]);

  const recentMatches = useMemo(() => {
    const puuidToAcc = new Map(
      memberAccounts
        .filter((a) => a.puuid)
        .map((a) => [a.puuid as string, a])
    );
    return squad.entries
      .filter((e) => puuidToAcc.has(e.puuid))
      .sort(
        (a, b) =>
          new Date(b.played_at).getTime() - new Date(a.played_at).getTime()
      )
      .slice(0, 10)
      .map((entry) => ({
        entry,
        account: puuidToAcc.get(entry.puuid)!,
      }));
  }, [memberAccounts, squad.entries]);

  const memberTopChamps = useMemo(() => {
    const puuidSet = new Set(
      memberAccounts.map((a) => a.puuid).filter((p): p is string => Boolean(p))
    );
    const byChamp = new Map<
      number,
      { games: number; wins: number; k: number; d: number; a: number; cs: number }
    >();
    for (const e of squad.entries) {
      if (!puuidSet.has(e.puuid) || !e.champion_id) continue;
      const cur = byChamp.get(e.champion_id) ?? {
        games: 0,
        wins: 0,
        k: 0,
        d: 0,
        a: 0,
        cs: 0,
      };
      cur.games += 1;
      if (e.win) cur.wins += 1;
      cur.k += e.kills;
      cur.d += e.deaths;
      cur.a += e.assists;
      cur.cs += e.cs;
      byChamp.set(e.champion_id, cur);
    }
    return [...byChamp.entries()]
      .sort((a, b) => b[1].games - a[1].games)
      .slice(0, 5)
      .map(([championId, st]) => ({
        championId,
        games: st.games,
        wins: st.wins,
        losses: st.games - st.wins,
        wr: Math.round((st.wins / st.games) * 100),
        kda: ((st.k + st.a) / Math.max(1, st.d)).toFixed(2),
        avgCs: Math.round(st.cs / st.games),
      }));
  }, [memberAccounts, squad.entries]);

  const liveMemberBadge = useMemo(() => {
    const nowMs = Date.now();
    const fresh = memberAccounts.filter(
      (a) => nowMs - new Date(a.live_updated_at).getTime() <= 45 * 60 * 1000
    );
    const priority: Array<{
      status: string;
      label: string;
      dotCls: string;
      badgeCls: string;
    }> = [
      {
        status: "IN_QUEUE",
        label: "W kolejce",
        dotCls: "bg-amber-400 animate-pulse",
        badgeCls: "bg-amber-500/20 border-amber-400/40 text-amber-200",
      },
      {
        status: "CHAMP_SELECT",
        label: "Champ Select",
        dotCls: "bg-indigo-400 animate-pulse",
        badgeCls: "bg-indigo-500/20 border-indigo-400/40 text-indigo-200",
      },
      {
        status: "IN_GAME",
        label: "W grze",
        dotCls: "bg-emerald-400",
        badgeCls: "bg-emerald-500/20 border-emerald-400/40 text-emerald-200",
      },
      {
        status: "LOBBY",
        label: "W lobby",
        dotCls: "bg-sky-400",
        badgeCls: "bg-sky-500/20 border-sky-400/40 text-sky-200",
      },
      {
        status: "ONLINE",
        label: "Online",
        dotCls: "bg-emerald-400/80",
        badgeCls: "bg-black/55 border-white/15 text-zinc-200",
      },
    ];
    for (const p of priority) {
      if (fresh.some((a) => a.live_status === p.status)) return p;
    }
    return null;
  }, [memberAccounts]);

  const maxLevel = useMemo(
    () => Math.max(0, ...memberAccounts.map((a) => a.summoner_level || 0)),
    [memberAccounts]
  );

  const myDuos = useMemo(() => {
    return computeDuoSynergy(squad)
      .filter((p) => p.memberA.id === member.id || p.memberB.id === member.id)
      .map((p) => ({
        partner: p.memberA.id === member.id ? p.memberB : p.memberA,
        games: p.games,
        wins: p.wins,
        losses: p.losses,
        winrate: p.winrate,
        kda: p.combinedKda,
      }));
  }, [squad, member.id]);

  const handleCopy = (id: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const verifyPin = (): boolean => {
    if (!member.pin_hash) return true;
    if (hashPin(pinInput) === member.pin_hash) return true;
    setFeedback({
      type: "err",
      msg: "Nieprawidłowy PIN zabezpieczający tego profilu.",
    });
    return false;
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPin()) return;
    const trimmed = riotIdText.trim();
    const idx = trimmed.lastIndexOf("#");
    if (idx <= 0 || idx === trimmed.length - 1) {
      setFeedback({
        type: "err",
        msg: "Podaj pełny format Nick#TAG (np. SmurfKonto#EUNE).",
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const syncRes = await onAddAccount({
        memberId: member.id,
        gameName: trimmed.slice(0, idx).trim(),
        tagLine: trimmed.slice(idx + 1).trim().toUpperCase(),
        region,
        accountKind,
      });
      setRiotIdText("");
      setShowAddForm(false);
      if (syncRes) {
        setFeedback({
          type: syncRes.ok ? "ok" : "warn",
          msg: syncRes.detail,
        });
      }
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Błąd dodawania konta.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddLoggedLcuAccount = async () => {
    if (!lcu.currentSummoner) return;
    if (!verifyPin()) return;
    const idx = lcu.currentSummoner.lastIndexOf("#");
    if (idx <= 0) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const syncRes = await onAddAccount({
        memberId: member.id,
        gameName: lcu.currentSummoner.slice(0, idx),
        tagLine: lcu.currentSummoner.slice(idx + 1),
        region: lcu.region || "EUNE",
        accountKind: memberAccounts.length === 0 ? "MAIN" : "SMURF",
        knownPuuid: lcu.currentPuuid,
      });
      setShowAddForm(false);
      setFeedback(
        syncRes
          ? {
              type: syncRes.ok ? "ok" : "warn",
              msg: `Podpięto ${lcu.currentSummoner} — ${syncRes.detail}`,
            }
          : {
              type: "ok",
              msg: `Podpięto konto ${lcu.currentSummoner}.`,
            }
      );
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Konto jest już podpięte.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const bestAccountWr = bestAccount
    ? winrate(bestAccount.account.solo_wins, bestAccount.account.solo_losses)
    : null;
  const bestProgressPct = bestAccount
    ? bestAccount.account.solo_tier === "UNRANKED"
      ? 0
      : isApex(bestAccount.account.solo_tier)
      ? 100
      : Math.min(100, Math.max(4, bestAccount.account.solo_lp))
    : 0;

  return (
    <div className="space-y-5">
      {onBack && (
        <div className="flex items-center justify-between">
          <button
            onClick={onBack}
            className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Wróć</span>
          </button>
        </div>
      )}

      {/* HERO BANNER — kinowy widok profilu LoL */}
      <div
        style={{
          backgroundImage: `radial-gradient(100% 120% at 95% 0%, ${bestStyle.ambientHex} 0%, rgba(16,16,22,0) 65%)`,
        }}
        className="hero-aura-card relative overflow-hidden"
      >
        <div className="group relative h-56 sm:h-64 w-full overflow-hidden bg-[#08080C]">
          <SmartImg
            candidates={getMemberBannerCandidates(member)}
            className="w-full h-full object-cover object-[center_22%] group-hover:scale-[1.02] transition-transform duration-700"
            loading="eager"
            hideOnFail
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#101016] via-[#101016]/45 to-black/25 pointer-events-none" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#101016]/80 via-transparent to-transparent pointer-events-none" />

          {/* Lewy górny róg banera: status na żywo + oznaczenie "Twój profil" */}
          <div className="absolute top-3 left-4 flex items-center gap-2 flex-wrap">
            {liveMemberBadge && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border backdrop-blur-md text-[11px] font-medium ${liveMemberBadge.badgeCls}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${liveMemberBadge.dotCls}`} />
                {liveMemberBadge.label}
              </span>
            )}
            {isActiveMe && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 backdrop-blur-md text-[11px] font-medium text-emerald-200">
                <UserCheck className="w-3 h-3" strokeWidth={1.75} />
                Twój profil
              </span>
            )}
          </div>

          {/* Prawy górny róg banera: aktywny skin */}
          {isActiveMe ? (
            <button
              type="button"
              onClick={() => setCustomizerOpen(true)}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/[0.12] text-[11px] font-medium text-zinc-200 transition"
            >
              <Sparkles className="w-3 h-3 text-indigo-300" strokeWidth={1.5} />
              <span>
                {member.banner_skin_name ||
                  getChampionName(
                    member.banner_champion_id || member.avatar_champion_id
                  )}
              </span>
            </button>
          ) : (
            <span className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md border border-white/[0.10] text-[11px] font-medium text-zinc-300">
              <Sparkles className="w-3 h-3 text-indigo-300" strokeWidth={1.5} />
              <span>
                {member.banner_skin_name ||
                  getChampionName(
                    member.banner_champion_id || member.avatar_champion_id
                  )}
              </span>
            </span>
          )}
        </div>

        <div className="relative px-6 pb-5 -mt-14 space-y-4">
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div className="flex items-end gap-4">
              {isActiveMe ? (
                <button
                  type="button"
                  onClick={() => setCustomizerOpen(true)}
                  title="Kliknij, aby zmienić awatar lub banner skina"
                  className="group relative shrink-0 rounded-2xl focus:outline-none"
                >
                  <SmartImg
                    candidates={getMemberAvatarCandidates(member, memberAccounts)}
                    className={`w-24 h-24 rounded-2xl border-2 ${bestStyle.ring} ring-4 ring-[#101016] object-cover object-top bg-zinc-900 group-hover:ring-indigo-400/70 transition shadow-2xl shadow-black/70`}
                    loading="eager"
                  />
                  {maxLevel > 0 && (
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#09090E] border border-white/15 font-num text-[10px] font-semibold text-zinc-100 whitespace-nowrap shadow-md">
                      Lvl {maxLevel}
                    </span>
                  )}
                  <span className="absolute inset-0 rounded-2xl bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] font-medium text-white transition">
                    Edytuj
                  </span>
                </button>
              ) : (
                <div className="relative shrink-0 rounded-2xl">
                  <SmartImg
                    candidates={getMemberAvatarCandidates(member, memberAccounts)}
                    className={`w-24 h-24 rounded-2xl border-2 ${bestStyle.ring} ring-4 ring-[#101016] object-cover object-top bg-zinc-900 shadow-2xl shadow-black/70`}
                    loading="eager"
                  />
                  {maxLevel > 0 && (
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#09090E] border border-white/15 font-num text-[10px] font-semibold text-zinc-100 whitespace-nowrap shadow-md">
                      Lvl {maxLevel}
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-1.5 pb-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">
                    {member.nickname}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-sm border border-white/[0.12] text-xs font-medium text-zinc-200">
                    <RoleIcon role={member.role_main} className="w-3 h-3 text-zinc-300" />
                    {ROLE_LABELS[member.role_main] || member.role_main}
                  </span>
                </div>

                {badges.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {badges.map((b) => (
                      <span
                        key={b.label}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${b.style}`}
                      >
                        {b.isKing && <Crown className="w-3 h-3" strokeWidth={1.5} />}
                        {b.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {bestAccount && (
              <div className="flex items-center gap-3.5 px-4 py-2.5 rounded-xl bg-black/45 backdrop-blur-md border border-white/[0.10] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                <div className="text-right space-y-1">
                  <div className="text-[11px] text-zinc-400">Najwyższa ranga</div>
                  <div className={`text-base font-semibold font-num leading-none ${bestStyle.text}`}>
                    {formatRank(
                      bestAccount.account.solo_tier,
                      bestAccount.account.solo_division,
                      bestAccount.account.solo_lp
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-2 text-[11px] text-zinc-300 font-num">
                    <span className="truncate max-w-[140px]">
                      {bestAccount.account.game_name}#{bestAccount.account.tag_line}
                    </span>
                    {bestAccountWr !== null && <span>· {bestAccountWr}% WR</span>}
                  </div>
                  {bestAccount.account.solo_tier !== "UNRANKED" && (
                    <div className="h-[3px] w-36 ml-auto rounded-full bg-white/[0.10] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${bestStyle.bar}`}
                        style={{ width: `${bestProgressPct}%` }}
                      />
                    </div>
                  )}
                </div>
                <RankCrest tier={bestAccount.account.solo_tier} size="xl" />
              </div>
            )}
          </div>

          {/* Pasek akcji profilu */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              {isActiveMe && (
                <>
                  <button
                    type="button"
                    onClick={() => setCustomizerOpen(true)}
                    className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-300" strokeWidth={1.5} />
                    <span>Edytuj wygląd</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAccountKind(memberAccounts.length === 0 ? "MAIN" : "SMURF");
                      setShowAddForm(!showAddForm);
                    }}
                    className="btn-primary-sleek px-3.5 py-1.5 font-medium text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Podepnij konto</span>
                  </button>
                </>
              )}

              {onSyncAll && (
                <button
                  type="button"
                  onClick={onSyncAll}
                  disabled={!lcu.connected || syncingAll}
                  className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
                  title="Pobierz aktualne rangi, LP i mecze z włączonego klienta LoL"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`}
                    strokeWidth={1.5}
                  />
                  <span>Synchronizuj z LoL</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {!isActiveMe && onToggleSnipe && (
                <button
                  type="button"
                  onClick={() => onToggleSnipe(member)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-all duration-150 ease-out ${
                    isSnipingMember
                      ? "bg-indigo-500/15 border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/25"
                      : "btn-secondary-sleek"
                  }`}
                  title="Automatycznie wrzuć Cię do kolejki, gdy ta osoba kliknie Znajdź Mecz w LoL"
                >
                  <Crosshair className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{isSnipingMember ? "Snajp aktywny" : "Snajpuj w Q"}</span>
                </button>
              )}

              {!isActiveMe &&
                (Boolean(member.pin_hash) ||
                  lcuMatchesThisMember ||
                  !hasActiveMember) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!member.pin_hash && lcuMatchesThisMember) {
                        onSetAsMe(member);
                      } else {
                        setClaimError(null);
                        setShowClaimPin(!showClaimPin);
                      }
                    }}
                    className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.5} />
                    <span>Zaloguj (PIN)</span>
                  </button>
                )}
            </div>
          </div>

          {showClaimPin && !isActiveMe && (
            <form
              onSubmit={(e) => void handleClaimSubmit(e)}
              className="pt-3 border-t border-white/[0.06] flex items-center gap-2 flex-wrap"
            >
              <input
                type="password"
                value={claimPin}
                onChange={(e) => setClaimPin(e.target.value)}
                placeholder={
                  member.pin_hash
                    ? `Wpisz PIN dla ${member.nickname}`
                    : "Ustaw PIN (min. 4 znaki), aby zabezpieczyć profil"
                }
                className="flex-1 min-w-[210px] max-w-xs px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.10] focus:border-indigo-400/50 focus:outline-none text-xs text-white font-num"
                autoFocus
              />
              <button
                type="submit"
                disabled={claiming}
                className="btn-primary-sleek px-3.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
              >
                {claiming && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                )}
                <span>{member.pin_hash ? "Potwierdź" : "Ustaw PIN i zaloguj"}</span>
              </button>
              {claimError && (
                <span className="text-xs text-rose-400">{claimError}</span>
              )}
            </form>
          )}

          {/* Statystyki zbiorcze oddzielone cienką linią (zero card-in-card) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/[0.06]">
            <div>
              <div className="text-[11px] text-zinc-500">Podłączone konta</div>
              <div className="text-sm font-semibold text-zinc-100 mt-0.5 font-num">
                {memberAccounts.length}{" "}
                <span className="text-xs font-normal text-zinc-500 font-sans">
                  ({memberAccounts.filter((a) => a.account_kind === "SMURF").length} smurf)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Łączny Winrate</div>
              <div className="text-sm font-semibold text-zinc-100 mt-0.5 font-num">
                {combinedWr !== null ? `${combinedWr}%` : "—"}{" "}
                <span className="text-xs font-normal text-zinc-500">
                  ({totalWins}W {totalLosses}L)
                </span>
              </div>
              {combinedWr !== null && (
                <div className="h-[3px] w-28 rounded-full bg-rose-500/35 mt-1.5 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 rounded-full"
                    style={{ width: `${combinedWr}%` }}
                  />
                </div>
              )}
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Bilans dzisiaj</div>
              <div
                className={`text-sm font-semibold font-num mt-0.5 ${
                  combinedDailyLp > 0
                    ? "text-emerald-400"
                    : combinedDailyLp < 0
                    ? "text-rose-400"
                    : "text-zinc-500"
                }`}
              >
                {formatSignedLp(combinedDailyLp)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">
                {memberTopChamps.length > 0 ? "Główne postacie" : "Najczęstsze Duo"}
              </div>
              {memberTopChamps.length > 0 ? (
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex items-center -space-x-1.5">
                    {memberTopChamps.slice(0, 3).map((ch) => (
                      <SmartImg
                        key={ch.championId}
                        candidates={getChampionIconCandidates(ch.championId)}
                        className="w-6 h-6 rounded-full ring-2 ring-[#111114] object-cover"
                        title={`${getChampionName(ch.championId)} · ${ch.wr}% WR (${ch.games}g)`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] font-num text-zinc-300 truncate">
                    {getChampionName(memberTopChamps[0].championId)} · {memberTopChamps[0].wr}%
                  </span>
                </div>
              ) : (
                <div className="text-sm font-semibold text-zinc-100 mt-0.5 truncate">
                  {myDuos[0] ? (
                    <button
                      onClick={() => onSelectMemberById(myDuos[0].partner.id)}
                      className="hover:text-indigo-300 transition-colors duration-150"
                    >
                      {myDuos[0].partner.nickname}{" "}
                      <span className="font-num text-xs text-zinc-400">
                        ({myDuos[0].winrate}%)
                      </span>
                    </button>
                  ) : (
                    <span className="text-zinc-500 font-normal text-xs">Brak</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Formularz podpinania konta */}
      {isActiveMe && showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="surface-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-medium text-zinc-200">
              Dodaj konto
            </div>
            {lcu.connected && lcu.currentSummoner && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAddLoggedLcuAccount()}
                className="btn-secondary-sleek px-2.5 py-1 text-xs font-medium disabled:opacity-40"
              >
                + Podepnij zalogowane ({lcu.currentSummoner})
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={riotIdText}
              onChange={(e) => setRiotIdText(e.target.value)}
              placeholder="NickGracza#EUNE"
              className="flex-1 px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100 font-mono-code"
              autoFocus
            />
            <select
              value={accountKind}
              onChange={(e) => setAccountKind(e.target.value as AccountKind)}
              className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none"
            >
              <option value="MAIN">MAIN (Główne)</option>
              <option value="SMURF">SMURF</option>
              <option value="ALT">ALT</option>
            </select>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none"
            >
              <option value="EUNE">EUNE</option>
              <option value="EUW">EUW</option>
            </select>
            {member.pin_hash && (
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="PIN..."
                className="w-28 px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-100 font-mono-code focus:outline-none"
              />
            )}
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary-sleek px-4 py-2 font-medium text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Dodaj</span>
            </button>
          </div>
          {feedback && (
            <p
              className={`text-xs ${
                feedback.type === "ok"
                  ? "text-emerald-400"
                  : feedback.type === "warn"
                  ? "text-amber-300"
                  : "text-rose-400"
              }`}
            >
              {feedback.msg}
            </p>
          )}
        </form>
      )}

      {!showAddForm && feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs ${
            feedback.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
              : feedback.type === "warn"
              ? "bg-amber-500/10 border-amber-500/25 text-amber-200"
              : "bg-rose-500/10 border-rose-500/25 text-rose-300"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* PODŁĄCZONE KONTA — czysty układ bez wewnętrznych zagnieżdżonych ramek, paski LP w kolorze rangi! */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Podłączone konta ({enrichedAccounts.length})
        </h2>

        {enrichedAccounts.length === 0 ? (
          <div className="surface-card p-8 text-center text-xs text-zinc-500">
            Brak podpiętych kont.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {enrichedAccounts.map(({ account, stats }) => {
              const st = tierStyle(account.solo_tier);
              const wr = winrate(account.solo_wins, account.solo_losses);
              const fullId = `${account.game_name}#${account.tag_line}`;
              const progressPct =
                account.solo_tier === "UNRANKED"
                  ? 0
                  : isApex(account.solo_tier)
                  ? 100
                  : Math.min(100, Math.max(3, account.solo_lp));

              return (
                <div
                  key={account.id}
                  style={{
                    backgroundImage: `radial-gradient(110% 100% at 100% 0%, ${st.ambientHex} 0%, rgba(16,16,22,0) 68%)`,
                  }}
                  className="surface-card-interactive p-4 flex flex-col justify-between gap-4"
                >
                  {/* Górny wiersz konta */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <SmartImg
                          candidates={getProfileIconCandidates(account.profile_icon_id)}
                          className={`w-10 h-10 rounded-lg border ${st.ring} bg-zinc-900 object-cover`}
                        />
                        {account.live_status === "IN_GAME" && (
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#111114] shadow-[0_0_8px_rgba(52,211,153,0.9)] absolute -bottom-0.5 -right-0.5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-[13px] text-zinc-100 font-mono-code truncate">
                            {fullId}
                          </span>
                          <button
                            onClick={() => handleCopy(account.id, fullId)}
                            className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition-colors duration-150"
                            title="Kopiuj Riot ID"
                          >
                            {copiedId === account.id ? (
                              <Check className="w-3 h-3 text-emerald-400" strokeWidth={1.5} />
                            ) : (
                              <Copy className="w-3 h-3" strokeWidth={1.5} />
                            )}
                          </button>
                          <span className="px-1.5 py-0.2 rounded bg-white/[0.05] border border-white/[0.07] text-[10px] font-mono-code text-zinc-400">
                            {account.account_kind}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5 font-num">
                          {account.region}
                          {account.summoner_level > 0 &&
                            ` · Lvl ${account.summoner_level}`}{" "}
                          · {timeAgo(account.last_synced_at)}
                        </div>
                      </div>
                    </div>

                    {isActiveMe && (
                      <button
                        onClick={() => {
                          if (verifyPin()) {
                            void onRemoveAccount(account.id);
                          }
                        }}
                        className="p-1.5 rounded-lg text-zinc-600 hover:text-rose-400 hover:bg-white/[0.04] transition-colors duration-150"
                        title="Odepnij konto"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    )}
                  </div>

                  {/* Sekcja rangi i paska LP — bez ramki w ramce, oddzielona hairline separatorem */}
                  <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <RankCrest tier={account.solo_tier} size="md" />
                        <div>
                          <div className={`text-sm font-semibold ${st.text}`}>
                            {formatRankShort(
                              account.solo_tier,
                              account.solo_division
                            )}
                          </div>
                          {account.solo_tier === "UNRANKED" &&
                            account.flex_tier !== "UNRANKED" && (
                              <div className="text-[10px] text-zinc-400 font-num">
                                Flex:{" "}
                                {formatRank(
                                  account.flex_tier,
                                  account.flex_division,
                                  account.flex_lp
                                )}
                              </div>
                            )}
                          {account.peak_lp_total > account.solo_lp_total && (
                            <div className="text-[10px] text-zinc-500 font-num">
                              Peak: {formatLpTotal(account.peak_lp_total)}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right font-num">
                        <div className="text-sm font-semibold text-zinc-100">
                          {account.solo_tier === "UNRANKED"
                            ? "—"
                            : `${account.solo_lp} LP`}
                        </div>
                        <div
                          className={`text-[11px] ${
                            stats.dailyDeltaLp > 0
                              ? "text-emerald-400"
                              : stats.dailyDeltaLp < 0
                              ? "text-rose-400"
                              : "text-zinc-500"
                          }`}
                        >
                          Dziś {formatSignedLp(stats.dailyDeltaLp)}
                        </div>
                      </div>
                    </div>

                    {/* Pasek postępu LP w kolorze rangi! */}
                    {account.solo_tier !== "UNRANKED" && (
                      <div className="h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${st.bar} transition-all duration-300`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs text-zinc-400 font-num pt-0.5">
                      <span>
                        <span className="text-zinc-500 font-sans mr-1">WR</span>
                        <strong className="text-zinc-200 font-semibold">
                          {wr !== null ? `${wr}%` : "—"}
                        </strong>{" "}
                        <span className="text-zinc-500 text-[11px]">
                          ({account.solo_wins}W {account.solo_losses}L)
                        </span>
                      </span>

                      <div className="flex items-center gap-2">
                        {stats.topChamps.length > 0 && (
                          <div className="flex items-center -space-x-1">
                            {stats.topChamps.map((c) => (
                              <SmartImg
                                key={c.championId}
                                candidates={getChampionIconCandidates(c.championId)}
                                className="w-5 h-5 rounded-full ring-1 ring-[#111114] object-cover"
                                title={getChampionName(c.championId)}
                              />
                            ))}
                          </div>
                        )}
                        {stats.avgWinLp !== null && stats.avgLossLp !== null && (
                          <span className="text-[11px]">
                            <span className="text-emerald-400">
                              +{stats.avgWinLp}
                            </span>
                            <span className="text-zinc-600">/</span>
                            <span className="text-rose-400">
                              -{stats.avgLossLp}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Wykres LP wszystkich podłączonych kont tego gracza */}
      {memberAccounts.length > 0 && (
        <HeroLpChart squad={squad} filterMemberId={member.id} />
      )}

      {/* Ostatnie mecze + Wspólne Duo (bez wewnętrznych ramek card-in-card!) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <div className="lg:col-span-2 surface-card overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-200">
              Ostatnie mecze
            </h3>
            <span className="text-[11px] font-num text-zinc-500">
              {recentMatches.length}
            </span>
          </div>

          {recentMatches.length === 0 ? (
            <p className="text-xs text-zinc-500 p-6 text-center">
              Brak zsynchronizowanych meczów.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {recentMatches.map(({ entry, account }) => {
                const kdaRatio = (
                  (entry.kills + entry.assists) /
                  Math.max(1, entry.deaths)
                ).toFixed(2);

                return (
                  <div
                    key={`${entry.game_id}-${entry.puuid}`}
                    className={`relative px-4 py-3 hover:bg-white/[0.04] flex items-center justify-between gap-3 text-xs transition-colors duration-150 ease-out ${
                      entry.win
                        ? "bg-gradient-to-r from-emerald-500/[0.06] via-transparent to-transparent"
                        : "bg-gradient-to-r from-rose-500/[0.06] via-transparent to-transparent"
                    }`}
                  >
                    <span
                      className={`absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r ${
                        entry.win ? "bg-emerald-400" : "bg-rose-400"
                      }`}
                    />
                    <div className="flex items-center gap-3 min-w-0">
                      <SmartImg
                        candidates={getChampionIconCandidates(entry.champion_id)}
                        className="w-8 h-8 rounded-lg ring-1 ring-white/10 shrink-0 object-cover"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-medium ${
                              entry.win ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {entry.win ? "Zwycięstwo" : "Porażka"}
                          </span>
                          <span className="text-zinc-200 font-medium">
                            {getChampionName(entry.champion_id)}
                          </span>
                          <span className="text-zinc-500 hidden sm:inline">
                            · {queueLabel(entry.queue_id)}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono-code truncate">
                          {account.game_name}#{account.tag_line} ·{" "}
                          {timeAgo(entry.played_at)}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-num shrink-0">
                      <div className="font-semibold text-zinc-100">
                        {entry.kills} /{" "}
                        <span className="text-rose-400">{entry.deaths}</span> /{" "}
                        {entry.assists}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {kdaRatio} KDA · {entry.cs} CS
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Prawa kolumna: Pula championów + Duo + Zgłoszeni */}
        <div className="space-y-4">
          <div className="surface-card overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-200">
                Pula championów
              </h3>
              <span className="text-[11px] font-num text-zinc-500">
                {memberTopChamps.length}
              </span>
            </div>
            {memberTopChamps.length === 0 ? (
              <p className="text-xs text-zinc-500 p-4">Brak zsynchronizowanych gier.</p>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {memberTopChamps.map((ch) => (
                  <div
                    key={ch.championId}
                    className="px-4 py-2.5 hover:bg-white/[0.04] flex items-center justify-between gap-2 text-xs transition-colors duration-150 ease-out"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <SmartImg
                        candidates={getChampionIconCandidates(ch.championId)}
                        className="w-7 h-7 rounded-lg ring-1 ring-white/10 object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-zinc-100 truncate">
                          {getChampionName(ch.championId)}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-num">
                          {ch.games}g · {ch.avgCs} CS
                        </div>
                        <div className="h-[2.5px] w-20 rounded-full bg-white/[0.07] mt-1 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              ch.wr >= 55
                                ? "bg-emerald-400"
                                : ch.wr <= 45
                                ? "bg-rose-400"
                                : "bg-indigo-400"
                            }`}
                            style={{ width: `${ch.wr}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-num shrink-0">
                      <div
                        className={`font-semibold ${
                          ch.wr >= 55
                            ? "text-emerald-400"
                            : ch.wr <= 45
                            ? "text-rose-400"
                            : "text-zinc-200"
                        }`}
                      >
                        {ch.wr}% WR
                      </div>
                      <div className="text-[11px] text-zinc-500">{ch.kda} KDA</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07]">
              <h3 className="text-xs font-semibold text-zinc-200">
                Wspólne Duo
              </h3>
            </div>
            {myDuos.length === 0 ? (
              <p className="text-xs text-zinc-500 p-4">Brak wspólnych gier.</p>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {myDuos.map((d) => (
                  <button
                    key={d.partner.id}
                    onClick={() => onSelectMemberById(d.partner.id)}
                    className="w-full px-4 py-2.5 hover:bg-[#18181C] flex items-center justify-between text-xs transition-colors duration-150 ease-out"
                  >
                    <div className="flex items-center gap-2.5">
                      <SmartImg
                        candidates={getMemberAvatarCandidates(d.partner)}
                        className="w-7 h-7 rounded-full ring-1 ring-white/10 object-cover object-top"
                      />
                      <div className="text-left">
                        <div className="font-medium text-zinc-100">
                          {d.partner.nickname}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-num">
                          {d.wins}W {d.losses}L
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-num font-semibold ${
                        d.winrate >= 55
                          ? "text-emerald-400"
                          : d.winrate <= 45
                          ? "text-rose-400"
                          : "text-zinc-200"
                      }`}
                    >
                      {d.winrate}%
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="surface-card overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-200">
                Zgłoszeni
              </h3>
              <span className="text-[11px] font-num text-zinc-500">
                {notesAuthored.length}
              </span>
            </div>
            {notesAuthored.length === 0 ? (
              <p className="text-xs text-zinc-500 p-4">Brak zgłoszeń.</p>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {notesAuthored.slice(0, 4).map(({ player, note }) => (
                  <div
                    key={note.id}
                    className="px-4 py-2.5 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-code text-zinc-200 truncate">
                        {player.game_name}#{player.tag_line}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded border text-[10px] font-mono-code font-medium ${
                          TAG_META[note.tag].badgeClass
                        }`}
                      >
                        {note.tag}
                      </span>
                    </div>
                    <p className="text-zinc-500 line-clamp-2 text-[11px]">
                      {note.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {isActiveMe && (
        <ProfileCustomizerModal
          isOpen={customizerOpen}
          member={member}
          memberAccounts={memberAccounts}
          bestTier={bestAccount?.account.solo_tier || "UNRANKED"}
          onClose={() => setCustomizerOpen(false)}
          onSave={onUpdateProfile}
        />
      )}
    </div>
  );
};
