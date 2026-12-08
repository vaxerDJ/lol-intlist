import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Crosshair,
  Loader2,
  type LucideIcon,
  Plus,
  Settings,
  ShieldAlert,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  AccountKind,
  AppSettings,
  LcuSnapshot,
  OverlayAlertPayload,
  QueueSignalPayload,
  QueueSnipeConfig,
  QueueSnipeStatus,
  SeverityLevel,
  SquadData,
  SquadMember,
  TrackedPlayer,
} from "../types";
import {
  addPlayerAndNote,
  AddNoteInput,
  checkLobbyAgainstDatabase,
  deleteNoteById,
  fetchTrackedPlayers,
  isCloudConfigured,
  loadSettings,
  saveSettings,
  sendQueueSignal,
  subscribeRealtimeChanges,
} from "../lib/supabase";
import {
  type AccountSyncResult,
  addRiotAccount,
  createSquadMember,
  fetchSquadData,
  removeRiotAccount,
  syncLiveStateForCurrentSummoner,
  syncSingleAccountViaLcu,
  UpdateMemberProfileInput,
  updateSquadMemberProfile,
} from "../lib/squadService";
import { sendLobbyEnteredDiscordReport } from "../lib/discordReporter";
import {
  getLcuSnapshot,
  hideAlertOverlay,
  isTauriRuntime,
  showAlertOverlay,
  startLcuMatchmaking,
  subscribeLcuUpdates,
  toggleMockLobby,
} from "../lib/tauriBridge";
import {
  getMemberAvatarCandidates,
  getMemberBannerCandidates,
} from "../lib/champions";
import { queueLabel } from "../lib/ranks";
import { playAlertTone, playSnipeTone } from "../lib/sound";
import { TitleBar } from "./TitleBar";
import { SmartImg } from "./SmartImg";
import { LeaderboardView } from "./LeaderboardView";
import { LiveMatchesView } from "./LiveMatchesView";
import { QueueSniperCard } from "./QueueSniperCard";
import { ProfilesView } from "./ProfilesView";
import { MemberProfileView } from "./MemberProfileView";
import { AnalyticsView } from "./AnalyticsView";
import { LiveLobbyView } from "./LiveLobbyView";
import { IntListView } from "./IntListView";
import { BulkImportView } from "./BulkImportView";
import { SettingsView } from "./SettingsView";
import { AddNoteModal, PrefillTarget } from "./AddNoteModal";
import { OverlayWindow } from "./OverlayWindow";
import { CommandPalette } from "./CommandPalette";

type ActiveTab =
  | "leaderboard"
  | "live"
  | "profiles"
  | "analytics"
  | "intlist"
  | "import"
  | "settings";

const DEFAULT_LCU: LcuSnapshot = {
  connected: false,
  isMock: false,
  phase: "Disconnected",
  queueId: null,
  currentSummoner: null,
  currentPuuid: null,
  region: "EUNE",
  lobbyPlayers: [],
  recentPlayers: [],
};

const EMPTY_SQUAD: SquadData = {
  members: [],
  accounts: [],
  snapshots: [],
  entries: [],
};

export const MainApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("leaderboard");
  const [viewingMemberId, setViewingMemberId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [lcu, setLcu] = useState<LcuSnapshot>(DEFAULT_LCU);
  const [players, setPlayers] = useState<TrackedPlayer[]>([]);
  const [squad, setSquad] = useState<SquadData>(EMPTY_SQUAD);
  const [dbError, setDbError] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncSummary, setSyncSummary] = useState<{
    type: "ok" | "warn";
    text: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTarget, setModalTarget] = useState<PrefillTarget | null>(null);
  const [browserOverlayPreview, setBrowserOverlayPreview] =
    useState<OverlayAlertPayload | null>(null);

  const [snipeConfig, setSnipeConfig] = useState<QueueSnipeConfig | null>(null);
  const [snipeStatus, setSnipeStatus] = useState<QueueSnipeStatus>({
    state: "IDLE",
    message: "",
  });

  const lastScannedSignatureRef = useRef<string>("");
  const lastDiscordLobbyReportedRef = useRef<string>("");
  const lastLivePhaseSigRef = useRef<string>("");
  const prevLocalPhaseRef = useRef<string>("");
  const autoSyncedOnConnectRef = useRef<boolean>(false);

  const snipeConfigRef = useRef<QueueSnipeConfig | null>(null);
  const squadRef = useRef<SquadData>(EMPTY_SQUAD);
  const lcuRef = useRef<LcuSnapshot>(DEFAULT_LCU);
  const settingsRef = useRef<AppSettings>(settings);
  const lastFiredAtRef = useRef<{ memberId: string; ts: number }>({
    memberId: "",
    ts: 0,
  });
  const pendingTimerRef = useRef<number | null>(null);
  const prevTargetInQueueRef = useRef<boolean>(false);

  snipeConfigRef.current = snipeConfig;
  squadRef.current = squad;
  lcuRef.current = lcu;
  settingsRef.current = settings;

  const activeMember =
    squad.members.find((m) => m.id === settings.activeMemberId) ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const refreshAllData = useCallback(async (cfg: AppSettings) => {
    try {
      setDbError(null);
      const [intPlayers, squadRes] = await Promise.all([
        fetchTrackedPlayers(cfg),
        fetchSquadData(cfg),
      ]);
      setPlayers(intPlayers);
      setSquad(squadRes);
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : "Błąd połączenia z bazą danych."
      );
    }
  }, []);

  const clearPendingSnipeTimer = useCallback(() => {
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPendingSnipeTimer();
  }, [clearPendingSnipeTimer]);

  const executeSnipeMatchmaking = useCallback(
    async (
      cfg: QueueSnipeConfig,
      sourceLabel: string,
      queueId: number | null,
      signalTs?: number
    ) => {
      try {
        const targetQueue = cfg.matchQueueMode ? queueId : null;
        await startLcuMatchmaking(targetQueue);
        const latencyMs = signalTs ? Math.max(0, Date.now() - signalTs) : null;
        if (settingsRef.current.soundEnabled) {
          playSnipeTone();
        }
        setSnipeStatus({
          state: "TRIGGERED",
          message: `Wystrzelono w kolejkę z ${cfg.targetNickname} (${queueLabel(
            queueId ?? 420
          )}) — źródło: ${sourceLabel}.`,
          latencyMs,
          triggeredAt: new Date().toISOString(),
        });
        if (!cfg.autoRearmOnDodge) {
          setSnipeConfig(null);
          snipeConfigRef.current = null;
        }
      } catch (err) {
        setSnipeStatus({
          state: "ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Nie udało się automatycznie uruchomić kolejki.",
        });
      }
    },
    []
  );

  const triggerSnipeLaunch = useCallback(
    (
      sourceLabel: string,
      queueId: number | null,
      signalTs?: number,
      forceRun?: boolean
    ) => {
      const cfg = snipeConfigRef.current;
      if (!cfg) return;

      const now = Date.now();
      if (
        !forceRun &&
        lastFiredAtRef.current.memberId === cfg.targetMemberId &&
        now - lastFiredAtRef.current.ts < 12000
      ) {
        return;
      }

      lastFiredAtRef.current = { memberId: cfg.targetMemberId, ts: now };
      clearPendingSnipeTimer();

      if (cfg.delayMs > 0 && !forceRun) {
        setSnipeStatus({
          state: "FIRING",
          message: `${cfg.targetNickname} wszedł w Q! Uruchamiam kolejkę za ${(
            cfg.delayMs / 1000
          ).toFixed(0)}s...`,
        });
        pendingTimerRef.current = window.setTimeout(() => {
          pendingTimerRef.current = null;
          const activeCfg = snipeConfigRef.current;
          if (!activeCfg || activeCfg.targetMemberId !== cfg.targetMemberId) {
            return;
          }
          void executeSnipeMatchmaking(activeCfg, sourceLabel, queueId, signalTs);
        }, cfg.delayMs);
        return;
      }

      setSnipeStatus({
        state: "FIRING",
        message: `Wykryto wejście ${cfg.targetNickname} w Q! Klikam Znajdź Mecz...`,
      });
      void executeSnipeMatchmaking(cfg, sourceLabel, queueId, signalTs);
    },
    [clearPendingSnipeTimer, executeSnipeMatchmaking]
  );

  const handleIncomingQueueSignal = useCallback(
    (signal: QueueSignalPayload) => {
      if (signal.status === "IN_QUEUE" || signal.status === "CANCELLED") {
        void refreshAllData(settingsRef.current);
      }
      const cfg = snipeConfigRef.current;
      if (!cfg || signal.status !== "IN_QUEUE") return;

      const matchesMember = signal.memberId === cfg.targetMemberId;
      const matchesPuuid =
        Boolean(signal.puuid) &&
        squadRef.current.accounts.some(
          (a) => a.member_id === cfg.targetMemberId && a.puuid === signal.puuid
        );

      if (!matchesMember && !matchesPuuid) return;

      triggerSnipeLaunch(
        signal.riotId || signal.memberNickname || cfg.targetNickname,
        signal.queueId,
        signal.ts
      );
    },
    [refreshAllData, triggerSnipeLaunch]
  );

  useEffect(() => {
    void refreshAllData(settings);
    const unsubscribe = subscribeRealtimeChanges(
      settings,
      () => {
        void refreshAllData(settings);
      },
      handleIncomingQueueSignal
    );
    return unsubscribe;
  }, [settings, refreshAllData, handleIncomingQueueSignal]);

  useEffect(() => {
    void getLcuSnapshot().then(setLcu);
    let unlisten: (() => void) | undefined;
    void subscribeLcuUpdates((snap) => {
      setLcu(snap);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleSyncAllAccounts = useCallback(async () => {
    if (!lcu.connected || lcu.isMock || syncingAll) return;
    setSyncingAll(true);
    try {
      const memberMap = new Map(squad.members.map((m) => [m.id, m.nickname]));
      const results: AccountSyncResult[] = [];
      for (const acc of squad.accounts) {
        const res = await syncSingleAccountViaLcu(
          settings,
          acc,
          memberMap.get(acc.member_id),
          lcu.currentPuuid,
          lcu.currentSummoner
        );
        results.push(res);
      }
      await refreshAllData(settings);
      if (results.length > 0) {
        const okCount = results.filter((r) => r.ok).length;
        const firstErr = results.find((r) => !r.ok);
        if (okCount === results.length) {
          setSyncSummary({
            type: "ok",
            text: `Zsynchronizowano z LoL: ${okCount}/${results.length} kont.`,
          });
        } else {
          setSyncSummary({
            type: "warn",
            text: `Zsynchronizowano ${okCount}/${results.length} kont.${
              firstErr ? ` ${firstErr.riotId}: ${firstErr.detail}` : ""
            }`,
          });
        }
      }
    } finally {
      setSyncingAll(false);
    }
  }, [
    lcu.connected,
    lcu.isMock,
    lcu.currentPuuid,
    lcu.currentSummoner,
    syncingAll,
    squad,
    settings,
    refreshAllData,
  ]);

  useEffect(() => {
    if (!lcu.connected || lcu.isMock) {
      autoSyncedOnConnectRef.current = false;
      return;
    }
    if (!autoSyncedOnConnectRef.current && squad.accounts.length > 0) {
      autoSyncedOnConnectRef.current = true;
      void handleSyncAllAccounts();
    }
  }, [lcu.connected, lcu.isMock, squad.accounts.length, handleSyncAllAccounts]);

  useEffect(() => {
    if (!lcu.connected || lcu.isMock) {
      prevLocalPhaseRef.current = "";
      return;
    }
    const phaseSig = `${lcu.phase}:${lcu.queueId ?? 0}:${lcu.currentPuuid}:${lcu.lobbyPlayers.length}`;
    if (phaseSig === lastLivePhaseSigRef.current) return;
    const prevSig = lastLivePhaseSigRef.current;
    const prevPhase = prevLocalPhaseRef.current;
    lastLivePhaseSigRef.current = phaseSig;
    prevLocalPhaseRef.current = lcu.phase;

    const myAcc = squad.accounts.find(
      (a) => a.puuid && a.puuid === lcu.currentPuuid
    );
    const ownerMember = myAcc
      ? squad.members.find((m) => m.id === myAcc.member_id) ?? activeMember
      : activeMember;

    if (lcu.phase === "Matchmaking" && prevPhase !== "Matchmaking") {
      sendQueueSignal({
        memberId: myAcc?.member_id ?? ownerMember?.id ?? null,
        memberNickname:
          ownerMember?.nickname ?? lcu.currentSummoner ?? "Gracz",
        accountId: myAcc?.id ?? null,
        puuid: lcu.currentPuuid,
        riotId: lcu.currentSummoner ?? "",
        queueId: lcu.queueId,
        status: "IN_QUEUE",
        ts: Date.now(),
      });
    } else if (lcu.phase === "Lobby" && prevPhase === "Matchmaking") {
      sendQueueSignal({
        memberId: myAcc?.member_id ?? ownerMember?.id ?? null,
        memberNickname:
          ownerMember?.nickname ?? lcu.currentSummoner ?? "Gracz",
        accountId: myAcc?.id ?? null,
        puuid: lcu.currentPuuid,
        riotId: lcu.currentSummoner ?? "",
        queueId: lcu.queueId,
        status: "CANCELLED",
        ts: Date.now(),
      });
    } else if (
      lcu.phase === "Lobby" &&
      (prevPhase === "None" || prevPhase === "" || prevPhase === "Disconnected")
    ) {
      sendQueueSignal({
        memberId: myAcc?.member_id ?? ownerMember?.id ?? null,
        memberNickname:
          ownerMember?.nickname ?? lcu.currentSummoner ?? "Gracz",
        accountId: myAcc?.id ?? null,
        puuid: lcu.currentPuuid,
        riotId: lcu.currentSummoner ?? "",
        queueId: lcu.queueId,
        status: "LOBBY",
        ts: Date.now(),
      });
    } else if (
      (lcu.phase === "InProgress" || lcu.phase === "GameStart") &&
      prevPhase !== lcu.phase
    ) {
      sendQueueSignal({
        memberId: myAcc?.member_id ?? ownerMember?.id ?? null,
        memberNickname:
          ownerMember?.nickname ?? lcu.currentSummoner ?? "Gracz",
        accountId: myAcc?.id ?? null,
        puuid: lcu.currentPuuid,
        riotId: lcu.currentSummoner ?? "",
        queueId: null,
        status: "IN_GAME",
        ts: Date.now(),
      });
    }

    void (async () => {
      await syncLiveStateForCurrentSummoner(settings, lcu, squad);
      if (
        lcu.phase === "EndOfGame" ||
        lcu.phase === "PreEndOfGame" ||
        (prevSig.startsWith("InProgress:") && lcu.phase === "Lobby")
      ) {
        await handleSyncAllAccounts();
      } else {
        await refreshAllData(settings);
      }
    })();
  }, [lcu, settings, squad, activeMember, handleSyncAllAccounts, refreshAllData]);

  // DB fallback dla Snajpera kolejki (gdy broadcast Realtime nie dotarł, a odpytanie bazy zobaczy IN_QUEUE)
  useEffect(() => {
    if (!snipeConfig) {
      prevTargetInQueueRef.current = false;
      return;
    }

    const nowMs = Date.now();
    const targetAccounts = squad.accounts.filter(
      (a) => a.member_id === snipeConfig.targetMemberId
    );
    const activeQueueAcc = targetAccounts.find(
      (a) =>
        a.live_status === "IN_QUEUE" &&
        nowMs - new Date(a.live_updated_at).getTime() <= 180000
    );
    const isNowInQueue = Boolean(activeQueueAcc);

    if (isNowInQueue && !prevTargetInQueueRef.current) {
      prevTargetInQueueRef.current = true;
      triggerSnipeLaunch(
        activeQueueAcc
          ? `${activeQueueAcc.game_name}#${activeQueueAcc.tag_line}`
          : snipeConfig.targetNickname,
        420
      );
    } else {
      prevTargetInQueueRef.current = isNowInQueue;
    }
  }, [squad.accounts, snipeConfig, triggerSnipeLaunch]);

  useEffect(() => {
    const nonSelf = lcu.lobbyPlayers.filter((p) => !p.isSelf);
    if (nonSelf.length === 0) {
      lastScannedSignatureRef.current = "";
      if (lcu.phase !== "ChampSelect") {
        lastDiscordLobbyReportedRef.current = "";
      }
      setBrowserOverlayPreview(null);
      void hideAlertOverlay();
      return;
    }

    const sig = `${lcu.phase}:${nonSelf
      .map((p) => p.puuid || `${p.gameName}#${p.tagLine}`)
      .sort()
      .join(",")}`;

    if (sig === lastScannedSignatureRef.current) return;
    lastScannedSignatureRef.current = sig;

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const matches = await checkLobbyAgainstDatabase(settings, nonSelf);
          await refreshAllData(settings);

          if (matches.length > 0) {
            const maxSev = Math.max(
              ...matches.flatMap((m) => m.record.notes.map((n) => n.severity)),
              1
            ) as SeverityLevel;

            if (settings.soundEnabled) {
              playAlertTone(maxSev);
            }

            if (settings.autoOverlayEnabled) {
              const alertPayload: OverlayAlertPayload = {
                detectedAt: new Date().toISOString(),
                phase: lcu.phase,
                matches,
              };
              if (isTauriRuntime()) {
                await showAlertOverlay(alertPayload);
              } else {
                setBrowserOverlayPreview(alertPayload);
              }
            }
          }

          if (
            lcu.phase === "ChampSelect" &&
            settings.discordWebhookUrl.trim() &&
            lastDiscordLobbyReportedRef.current !== sig
          ) {
            lastDiscordLobbyReportedRef.current = sig;
            await sendLobbyEnteredDiscordReport({
              settings,
              lcu,
              activeMember,
              intMatches: matches,
            }).catch(() => {});
          }
        } catch (err) {
          setDbError(
            err instanceof Error ? err.message : "Błąd podczas skanowania lobby."
          );
        }
      })();
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [lcu, settings, activeMember, refreshAllData]);

  const handleUpdateSettings = async (next: AppSettings) => {
    saveSettings(next);
    setSettings(next);
    lastScannedSignatureRef.current = "";
    await refreshAllData(next);
  };

  const handleSelectActiveMember = (member: SquadMember) => {
    const next: AppSettings = {
      ...settings,
      activeMemberId: member.id,
      authorName: member.nickname,
    };
    saveSettings(next);
    setSettings(next);
  };

  const handleToggleSound = () => {
    const next = { ...settings, soundEnabled: !settings.soundEnabled };
    saveSettings(next);
    setSettings(next);
  };

  const handleToggleMock = async () => {
    lastScannedSignatureRef.current = "";
    lastDiscordLobbyReportedRef.current = "";
    const snap = await toggleMockLobby(!lcu.isMock);
    setLcu(snap);
    if (snap.isMock) {
      setViewingMemberId(null);
      setActiveTab("live");
    }
  };

  const handleOpenAddModal = (target: PrefillTarget | null) => {
    setModalTarget(target);
    setModalOpen(true);
  };

  const handleAddNoteSubmit = async (input: AddNoteInput) => {
    if (input.addedBy && input.addedBy !== settings.authorName) {
      const nextCfg = { ...settings, authorName: input.addedBy };
      saveSettings(nextCfg);
      setSettings(nextCfg);
    }
    await addPlayerAndNote(settings, input);
    await refreshAllData(settings);
  };

  const handleDeleteNote = async (noteId: string, playerId: string) => {
    await deleteNoteById(settings, noteId, playerId);
    await refreshAllData(settings);
  };

  const handleCreateMember = async (input: {
    nickname: string;
    roleMain: string;
    avatarChampionId: number;
    pinCode?: string;
  }) => {
    const m = await createSquadMember(settings, input);
    await refreshAllData(settings);
    return m;
  };

  const handleAddAccount = async (input: {
    memberId: string;
    gameName: string;
    tagLine: string;
    region: string;
    accountKind: AccountKind;
    knownPuuid?: string | null;
  }): Promise<AccountSyncResult | null> => {
    const res = await addRiotAccount(
      settings,
      input,
      lcu.currentPuuid,
      lcu.currentSummoner
    );
    await refreshAllData(settings);
    return res.syncResult;
  };

  const handleRemoveAccount = async (accountId: string) => {
    await removeRiotAccount(settings, accountId);
    await refreshAllData(settings);
  };

  const handleUpdateMemberProfile = async (input: UpdateMemberProfileInput) => {
    const updated = await updateSquadMemberProfile(settings, input);
    if (settings.activeMemberId === updated.id && updated.nickname !== settings.authorName) {
      const nextCfg = { ...settings, authorName: updated.nickname };
      saveSettings(nextCfg);
      setSettings(nextCfg);
    }
    await refreshAllData(settings);
  };

  const handleCancelSnipe = useCallback(() => {
    clearPendingSnipeTimer();
    setSnipeConfig(null);
    snipeConfigRef.current = null;
    prevTargetInQueueRef.current = false;
    setSnipeStatus({ state: "IDLE", message: "" });
  }, [clearPendingSnipeTimer]);

  const handleArmSnipe = useCallback(
    (
      member: SquadMember,
      options?: Partial<
        Pick<
          QueueSnipeConfig,
          "delayMs" | "matchQueueMode" | "autoRearmOnDodge"
        >
      >
    ) => {
      if (
        !options &&
        snipeConfigRef.current?.targetMemberId === member.id
      ) {
        handleCancelSnipe();
        return;
      }

      clearPendingSnipeTimer();
      lastFiredAtRef.current = { memberId: "", ts: 0 };

      const nextCfg: QueueSnipeConfig = {
        targetMemberId: member.id,
        targetNickname: member.nickname,
        delayMs: options?.delayMs ?? snipeConfigRef.current?.delayMs ?? 0,
        matchQueueMode:
          options?.matchQueueMode ??
          snipeConfigRef.current?.matchQueueMode ??
          true,
        autoRearmOnDodge:
          options?.autoRearmOnDodge ??
          snipeConfigRef.current?.autoRearmOnDodge ??
          true,
        armedAt: new Date().toISOString(),
      };

      setSnipeConfig(nextCfg);
      snipeConfigRef.current = nextCfg;

      // Jeśli cel już teraz siedzi w kolejce (< 5 min), odpal od razu!
      const nowMs = Date.now();
      const alreadyInQueueAcc = squadRef.current.accounts.find(
        (a) =>
          a.member_id === member.id &&
          a.live_status === "IN_QUEUE" &&
          nowMs - new Date(a.live_updated_at).getTime() <= 300000
      );

      if (alreadyInQueueAcc) {
        prevTargetInQueueRef.current = true;
        triggerSnipeLaunch(
          `${alreadyInQueueAcc.game_name}#${alreadyInQueueAcc.tag_line}`,
          420
        );
      } else {
        prevTargetInQueueRef.current = false;
        setSnipeStatus({
          state: "ARMED",
          message: `Nasłuchuję wejścia ${member.nickname} w kolejkę...`,
        });
      }
    },
    [clearPendingSnipeTimer, handleCancelSnipe, triggerSnipeLaunch]
  );

  const handleUpdateSnipeOptions = useCallback(
    (
      patch: Partial<
        Pick<
          QueueSnipeConfig,
          "delayMs" | "matchQueueMode" | "autoRearmOnDodge"
        >
      >
    ) => {
      setSnipeConfig((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        snipeConfigRef.current = next;
        return next;
      });
    },
    []
  );

  const handleTestSnipeNow = useCallback(() => {
    if (!snipeConfigRef.current) return;
    triggerSnipeLaunch("Test ręczny", 420, Date.now(), true);
  }, [triggerSnipeLaunch]);

  const openMemberProfile = (memberId: string) => {
    setViewingMemberId(memberId);
  };

  const switchMainTab = (tab: ActiveTab) => {
    setViewingMemberId(null);
    setActiveTab(tab);
  };

  const liveGamesCount = squad.accounts.filter(
    (a) =>
      (a.live_status === "IN_GAME" || a.live_status === "CHAMP_SELECT") &&
      a.live_match !== null &&
      (Date.now() - new Date(a.live_updated_at).getTime()) / 60000 <= 45
  ).length;

  const flaggedInActiveCount = lcu.lobbyPlayers
    .filter((p) => !p.isSelf)
    .filter((p) =>
      players.some(
        (tr) =>
          (p.puuid && tr.puuid === p.puuid) ||
          (tr.game_name.toLowerCase() === p.gameName.toLowerCase() &&
            tr.tag_line.toLowerCase() === p.tagLine.toLowerCase())
      )
    ).length;

  const viewedMember = viewingMemberId
    ? squad.members.find((m) => m.id === viewingMemberId) ?? null
    : null;

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: LucideIcon;
    badge?: React.ReactNode;
  }> = [
    { id: "leaderboard", label: "Ranking", icon: Trophy },
    {
      id: "live",
      label: "Na żywo",
      icon: Activity,
      badge:
        flaggedInActiveCount > 0 ? (
          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/35 text-rose-300 text-[10px] font-mono-code font-semibold">
            {flaggedInActiveCount}
          </span>
        ) : liveGamesCount > 0 ? (
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        ) : null,
    },
    {
      id: "profiles",
      label: "Profile",
      icon: Users,
      badge: (
        <span className="text-[11px] text-zinc-500 font-mono-code">
          {squad.accounts.length}
        </span>
      ),
    },
    { id: "analytics", label: "Statystyki", icon: BarChart3 },
    {
      id: "intlist",
      label: "Int lista",
      icon: ShieldAlert,
      badge: (
        <span className="text-[11px] text-zinc-500 font-mono-code">
          {players.length}
        </span>
      ),
    },
  ];

  return (
    <div className="h-screen w-screen bg-[#09090B] text-zinc-100 flex flex-col overflow-hidden">
      <TitleBar
        lcu={lcu}
        settings={settings}
        isCloudReady={isCloudConfigured(settings)}
        onToggleSound={handleToggleSound}
        onToggleMock={() => void handleToggleMock()}
        onOpenSearch={() => setPaletteOpen(true)}
      />

      <div className="flex-1 flex min-h-0">
        {/* Sidebar w stylu Linear / Raycast: subtelne tło + 2px pasek akcentu po lewej */}
        <aside className="w-52 bg-[#09090B] border-r border-white/[0.07] px-2.5 py-3 flex flex-col justify-between shrink-0">
          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                !viewedMember &&
                (activeTab === item.id ||
                  (item.id === "intlist" && activeTab === "import"));
              return (
                <button
                  key={item.id}
                  onClick={() => switchMainTab(item.id)}
                  className={`relative w-full px-3 py-2 rounded-lg text-[13px] font-medium flex items-center justify-between transition-all duration-150 ease-out ${
                    active
                      ? "bg-white/[0.06] text-zinc-100"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-[#18181C]/60"
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[2px] h-4 rounded-r bg-indigo-400" />
                  )}
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 ${
                        active ? "text-indigo-300" : "text-zinc-500"
                      }`}
                      strokeWidth={1.5}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge}
                </button>
              );
            })}
          </nav>

          {/* Dolna sekcja sidebara */}
          <div className="space-y-2.5 pt-3 border-t border-white/[0.07]">
            <button
              onClick={() => handleOpenAddModal(null)}
              className="btn-primary-sleek w-full py-2 px-3 font-medium text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Dodaj notatkę</span>
            </button>

            <div className="flex items-center justify-between gap-1 pt-0.5">
              <button
                onClick={() =>
                  activeMember
                    ? openMemberProfile(activeMember.id)
                    : switchMainTab("profiles")
                }
                className="relative overflow-hidden flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-[#18181C] text-left min-w-0 flex-1 transition-colors duration-150 ease-out"
                title={activeMember ? "Otwórz mój profil" : "Wybierz profil"}
              >
                {activeMember && (
                  <>
                    <SmartImg
                      candidates={getMemberBannerCandidates(activeMember)}
                      className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-30 pointer-events-none"
                      hideOnFail
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/90 via-[#09090B]/70 to-transparent pointer-events-none" />
                  </>
                )}
                {activeMember ? (
                  <SmartImg
                    candidates={getMemberAvatarCandidates(activeMember)}
                    className="relative w-6 h-6 rounded-full ring-1 ring-white/20 object-cover object-top shrink-0"
                    loading="eager"
                  />
                ) : (
                  <div className="relative w-6 h-6 rounded-full bg-[#18181C] border border-white/10 flex items-center justify-center text-[11px] font-medium text-zinc-400 shrink-0">
                    {(settings.authorName || "?").slice(0, 1).toUpperCase()}
                  </div>
                )}
                <span className="relative text-xs font-medium text-zinc-200 truncate">
                  {activeMember?.nickname ||
                    settings.authorName ||
                    "Wybierz profil"}
                </span>
              </button>

              <button
                onClick={() => switchMainTab("settings")}
                className={`p-2 rounded-lg transition-colors duration-150 ease-out ${
                  !viewedMember && activeTab === "settings"
                    ? "bg-white/[0.06] text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-200 hover:bg-[#18181C]"
                }`}
                title="Ustawienia"
              >
                <Settings className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </aside>

        {/* Główny obszar — czyste tło OLED #09090B */}
        <main className="flex-1 overflow-y-auto px-7 py-6 bg-[#09090B]">
          <div className="max-w-5xl mx-auto">
            {(snipeConfig !== null ||
              snipeStatus.state === "TRIGGERED" ||
              snipeStatus.state === "ERROR") && (
              <div
                className={`mb-5 px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 flex-wrap text-xs transition-colors duration-150 ${
                  snipeStatus.state === "ERROR"
                    ? "bg-rose-500/10 border-rose-500/35 text-rose-200"
                    : snipeStatus.state === "TRIGGERED"
                    ? "bg-emerald-500/10 border-emerald-400/35 text-emerald-200"
                    : "bg-indigo-500/10 border-indigo-400/35 text-indigo-100"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {snipeStatus.state === "FIRING" ? (
                    <Loader2
                      className="w-4 h-4 animate-spin text-indigo-300 shrink-0"
                      strokeWidth={1.5}
                    />
                  ) : snipeStatus.state === "TRIGGERED" ? (
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-400 shrink-0"
                      strokeWidth={1.5}
                    />
                  ) : (
                    <Crosshair
                      className={`w-4 h-4 shrink-0 ${
                        snipeStatus.state === "ERROR"
                          ? "text-rose-400"
                          : "text-indigo-300"
                      }`}
                      strokeWidth={1.5}
                    />
                  )}
                  <span className="truncate font-medium">
                    {snipeConfig
                      ? `Snajper Q → ${snipeConfig.targetNickname}${
                          snipeConfig.delayMs > 0
                            ? ` (+${snipeConfig.delayMs / 1000}s)`
                            : " (natychmiast)"
                        }: ${snipeStatus.message}`
                      : snipeStatus.message}
                  </span>
                  {snipeStatus.latencyMs !== undefined &&
                    snipeStatus.latencyMs !== null &&
                    snipeStatus.state === "TRIGGERED" && (
                      <span className="px-1.5 py-0.5 rounded bg-black/30 font-num text-[10px] text-emerald-300 shrink-0">
                        {snipeStatus.latencyMs} ms
                      </span>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeTab !== "live" && (
                    <button
                      onClick={() => switchMainTab("live")}
                      className="btn-secondary-sleek px-2.5 py-1 text-[11px] font-medium"
                    >
                      Ustawienia Snajpera
                    </button>
                  )}
                  <button
                    onClick={handleCancelSnipe}
                    className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition"
                    title={snipeConfig ? "Rozbrój snajpera" : "Zamknij komunikat"}
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            )}

            {syncSummary && (
              <div
                className={`mb-5 px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                  syncSummary.type === "ok"
                    ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-300"
                    : "bg-amber-500/10 border-amber-500/25 text-amber-200"
                }`}
              >
                <span>{syncSummary.text}</span>
                <button
                  type="button"
                  onClick={() => setSyncSummary(null)}
                  className="p-1 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition shrink-0"
                  title="Zamknij komunikat"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}

            {dbError && (
              <div className="mb-5 px-4 py-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
                {dbError}
              </div>
            )}

            {viewedMember ? (
              <MemberProfileView
                member={viewedMember}
                squad={squad}
                intListPlayers={players}
                isActiveMe={settings.activeMemberId === viewedMember.id}
                lcu={lcu}
                syncingAll={syncingAll}
                onSyncAll={() => void handleSyncAllAccounts()}
                onBack={() => setViewingMemberId(null)}
                onSelectMemberById={openMemberProfile}
                onSetAsMe={handleSelectActiveMember}
                onAddAccount={handleAddAccount}
                onRemoveAccount={handleRemoveAccount}
                onUpdateProfile={handleUpdateMemberProfile}
                isSnipingMember={
                  snipeConfig?.targetMemberId === viewedMember.id
                }
                onToggleSnipe={(m) => handleArmSnipe(m)}
              />
            ) : (
              <>
                {activeTab === "leaderboard" && (
                  <LeaderboardView
                    squad={squad}
                    intListPlayers={players}
                    lcuConnected={lcu.connected && !lcu.isMock}
                    syncingAll={syncingAll}
                    onSyncAll={() => void handleSyncAllAccounts()}
                    onGoToProfiles={() => switchMainTab("profiles")}
                    onSelectMember={openMemberProfile}
                    snipeTargetMemberId={snipeConfig?.targetMemberId ?? null}
                    onToggleSnipe={(m) => handleArmSnipe(m)}
                  />
                )}

                {activeTab === "live" && (
                  <div className="space-y-8">
                    <QueueSniperCard
                      squad={squad}
                      activeMemberId={settings.activeMemberId}
                      lcuConnected={lcu.connected}
                      snipeConfig={snipeConfig}
                      snipeStatus={snipeStatus}
                      onArmSnipe={handleArmSnipe}
                      onUpdateOptions={handleUpdateSnipeOptions}
                      onCancelSnipe={handleCancelSnipe}
                      onTestSnipeNow={handleTestSnipeNow}
                      onSelectMember={openMemberProfile}
                    />
                    <div className="border-t border-white/[0.07]" />
                    <LiveMatchesView squad={squad} />
                    <div className="border-t border-white/[0.07]" />
                    <LiveLobbyView
                      lcu={lcu}
                      players={players}
                      onQuickAdd={handleOpenAddModal}
                      onToggleMock={() => void handleToggleMock()}
                    />
                  </div>
                )}

                {activeTab === "profiles" && (
                  <ProfilesView
                    squad={squad}
                    intListPlayers={players}
                    activeMemberId={settings.activeMemberId}
                    lcu={lcu}
                    syncingAll={syncingAll}
                    onSyncAll={() => void handleSyncAllAccounts()}
                    onSelectActiveMember={handleSelectActiveMember}
                    onCreateMember={handleCreateMember}
                    onAddAccount={handleAddAccount}
                    onRemoveAccount={handleRemoveAccount}
                    onUpdateProfile={handleUpdateMemberProfile}
                    snipeTargetMemberId={snipeConfig?.targetMemberId ?? null}
                    onToggleSnipe={(m) => handleArmSnipe(m)}
                  />
                )}

                {activeTab === "analytics" && <AnalyticsView squad={squad} />}

                {activeTab === "intlist" && (
                  <IntListView
                    players={players}
                    onOpenAddModal={handleOpenAddModal}
                    onDeleteNote={handleDeleteNote}
                    onOpenImport={() => switchMainTab("import")}
                  />
                )}

                {activeTab === "import" && (
                  <BulkImportView
                    defaultAuthor={settings.authorName}
                    defaultRegion={lcu.region}
                    lcuConnected={lcu.connected}
                    onImportEntry={(entry) => addPlayerAndNote(settings, entry)}
                    onDone={() => switchMainTab("intlist")}
                  />
                )}

                {activeTab === "settings" && (
                  <SettingsView
                    settings={settings}
                    onSaveSettings={handleUpdateSettings}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <AddNoteModal
        isOpen={modalOpen}
        initialTarget={modalTarget}
        defaultAuthor={settings.authorName}
        region={lcu.region}
        lcuConnected={lcu.connected}
        onClose={() => setModalOpen(false)}
        onSubmit={handleAddNoteSubmit}
      />

      <CommandPalette
        isOpen={paletteOpen}
        squad={squad}
        intListPlayers={players}
        onClose={() => setPaletteOpen(false)}
        onSelectMember={openMemberProfile}
        onOpenIntList={() => switchMainTab("intlist")}
        onQuickAddNote={(riotId) => {
          if (riotId && riotId.includes("#")) {
            const idx = riotId.lastIndexOf("#");
            handleOpenAddModal({
              gameName: riotId.slice(0, idx),
              tagLine: riotId.slice(idx + 1),
            });
          } else {
            handleOpenAddModal(null);
          }
        }}
      />

      {browserOverlayPreview && (
        <div className="fixed bottom-4 right-4 z-40 w-[390px]">
          <OverlayWindow
            inlinePayload={browserOverlayPreview}
            onDismissInline={() => setBrowserOverlayPreview(null)}
          />
        </div>
      )}
    </div>
  );
};
