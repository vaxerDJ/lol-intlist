import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  FileUp,
  PlusCircle,
  Radar,
  Settings,
} from "lucide-react";
import {
  AppSettings,
  LcuSnapshot,
  OverlayAlertPayload,
  SeverityLevel,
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
  subscribeRealtimeChanges,
} from "../lib/supabase";
import {
  getLcuSnapshot,
  hideAlertOverlay,
  isTauriRuntime,
  showAlertOverlay,
  subscribeLcuUpdates,
  toggleMockLobby,
} from "../lib/tauriBridge";
import { playAlertTone } from "../lib/sound";
import { TitleBar } from "./TitleBar";
import { LiveLobbyView } from "./LiveLobbyView";
import { IntListView } from "./IntListView";
import { BulkImportView } from "./BulkImportView";
import { SettingsView } from "./SettingsView";
import { AddNoteModal, PrefillTarget } from "./AddNoteModal";
import { OverlayWindow } from "./OverlayWindow";

type ActiveTab = "live" | "list" | "import" | "settings";

const DEFAULT_LCU: LcuSnapshot = {
  connected: false,
  isMock: false,
  phase: "Disconnected",
  currentSummoner: null,
  currentPuuid: null,
  region: "EUNE",
  lobbyPlayers: [],
  recentPlayers: [],
};

export const MainApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>("live");
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [lcu, setLcu] = useState<LcuSnapshot>(DEFAULT_LCU);
  const [players, setPlayers] = useState<TrackedPlayer[]>([]);
  const [dbError, setDbError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalTarget, setModalTarget] = useState<PrefillTarget | null>(null);
  const [browserOverlayPreview, setBrowserOverlayPreview] =
    useState<OverlayAlertPayload | null>(null);

  const lastScannedSignatureRef = useRef<string>("");

  const refreshPlayers = useCallback(async (cfg: AppSettings) => {
    try {
      setDbError(null);
      const data = await fetchTrackedPlayers(cfg);
      setPlayers(data);
    } catch (err) {
      setDbError(
        err instanceof Error ? err.message : "Błąd połączenia z bazą danych."
      );
    }
  }, []);

  // 1. Pobierz kartotekę + subskrypcja Supabase Realtime
  useEffect(() => {
    void refreshPlayers(settings);
    const unsubscribe = subscribeRealtimeChanges(settings, () => {
      void refreshPlayers(settings);
    });
    return unsubscribe;
  }, [settings, refreshPlayers]);

  // 2. Pobierz stan LCU i subskrybuj zmiany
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

  // 3. Automatyczne skanowanie przy wejściu w Champ Select lub Mecz
  useEffect(() => {
    const nonSelf = lcu.lobbyPlayers.filter((p) => !p.isSelf);
    if (nonSelf.length === 0) {
      lastScannedSignatureRef.current = "";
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

    void (async () => {
      try {
        const matches = await checkLobbyAgainstDatabase(settings, nonSelf);
        await refreshPlayers(settings);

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
      } catch (err) {
        setDbError(
          err instanceof Error ? err.message : "Błąd podczas skanowania lobby."
        );
      }
    })();
  }, [lcu, settings, refreshPlayers]);

  const handleUpdateSettings = async (next: AppSettings) => {
    saveSettings(next);
    setSettings(next);
    lastScannedSignatureRef.current = "";
    await refreshPlayers(next);
  };

  const handleToggleSound = () => {
    const next = { ...settings, soundEnabled: !settings.soundEnabled };
    saveSettings(next);
    setSettings(next);
  };

  const handleToggleMock = async () => {
    lastScannedSignatureRef.current = "";
    const snap = await toggleMockLobby(!lcu.isMock);
    setLcu(snap);
    if (snap.isMock) {
      setActiveTab("live");
    }
  };

  const handleOpenAddModal = (target: PrefillTarget | null) => {
    setModalTarget(target);
    setModalOpen(true);
  };

  const handleAddSubmit = async (input: AddNoteInput) => {
    if (input.addedBy && input.addedBy !== settings.authorName) {
      const nextCfg = { ...settings, authorName: input.addedBy };
      saveSettings(nextCfg);
      setSettings(nextCfg);
    }
    await addPlayerAndNote(settings, input);
    await refreshPlayers(settings);
  };

  const handleDeleteNote = async (noteId: string, playerId: string) => {
    await deleteNoteById(settings, noteId, playerId);
    await refreshPlayers(settings);
  };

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

  return (
    <div className="h-screen w-screen bg-[#070A12] text-slate-100 flex flex-col overflow-hidden border border-slate-800/90 rounded-none sm:rounded-xl">
      {/* Pasek tytułowy Hextech */}
      <TitleBar
        lcu={lcu}
        settings={settings}
        isCloudReady={isCloudConfigured(settings)}
        onToggleSound={handleToggleSound}
        onToggleMock={() => void handleToggleMock()}
      />

      {/* Główny układ: Sidebar + Widok */}
      <div className="flex-1 flex min-h-0">
        {/* Nawigacja boczna */}
        <aside className="w-56 bg-[#090E1A]/90 border-r border-slate-800/80 p-3 flex flex-col justify-between shrink-0">
          <nav className="space-y-1.5">
            <button
              onClick={() => setActiveTab("live")}
              className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                activeTab === "live"
                  ? "bg-gradient-to-r from-amber-500/20 to-transparent border border-amber-500/40 text-amber-200"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Radar className="w-4 h-4 text-amber-400" />
                <span>Na żywo (Lobby)</span>
              </span>
              {flaggedInActiveCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold animate-pulse">
                  {flaggedInActiveCount}!
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab("list")}
              className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between transition ${
                activeTab === "list"
                  ? "bg-gradient-to-r from-amber-500/20 to-transparent border border-amber-500/40 text-amber-200"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-cyan-400" />
                <span>Kartoteka Ekipy</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[11px] font-mono-code">
                {players.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("import")}
              className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2.5 transition ${
                activeTab === "import"
                  ? "bg-gradient-to-r from-amber-500/20 to-transparent border border-amber-500/40 text-amber-200"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              <FileUp className="w-4 h-4 text-emerald-400" />
              <span>Import starej listy</span>
            </button>

            <button
              onClick={() => setActiveTab("settings")}
              className={`w-full px-3 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2.5 transition ${
                activeTab === "settings"
                  ? "bg-gradient-to-r from-amber-500/20 to-transparent border border-amber-500/40 text-amber-200"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              <Settings className="w-4 h-4 text-slate-400" />
              <span>Ustawienia & Ekipa</span>
            </button>
          </nav>

          {/* Szybki przycisk na dole sidebara */}
          <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <button
              onClick={() => handleOpenAddModal(null)}
              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-hextech transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Dodaj gracza</span>
            </button>

            <div className="px-2 text-[11px] text-slate-500 leading-snug">
              Działa w tle obok{" "}
              <span className="text-slate-300 font-semibold">Reveala</span>.
              Zamknięcie okna chowa aplikację do zasobnika.
            </div>
          </div>
        </aside>

        {/* Obszar roboczy */}
        <main className="flex-1 overflow-y-auto p-6 bg-[radial-gradient(ellipse_at_top_right,_rgba(200,155,60,0.07),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(10,200,185,0.05),_transparent_50%)]">
          {dbError && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200">
              <strong>Błąd bazy danych:</strong> {dbError}
            </div>
          )}

          {activeTab === "live" && (
            <LiveLobbyView
              lcu={lcu}
              players={players}
              onQuickAdd={handleOpenAddModal}
              onToggleMock={() => void handleToggleMock()}
            />
          )}

          {activeTab === "list" && (
            <IntListView
              players={players}
              onOpenAddModal={handleOpenAddModal}
              onDeleteNote={handleDeleteNote}
            />
          )}

          {activeTab === "import" && (
            <BulkImportView
              defaultAuthor={settings.authorName}
              defaultRegion={lcu.region}
              lcuConnected={lcu.connected}
              onImportEntry={(entry) => addPlayerAndNote(settings, entry)}
              onDone={() => setActiveTab("list")}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              settings={settings}
              onSaveSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>

      {/* Modal dodawania notatki */}
      <AddNoteModal
        isOpen={modalOpen}
        initialTarget={modalTarget}
        defaultAuthor={settings.authorName}
        region={lcu.region}
        lcuConnected={lcu.connected}
        onClose={() => setModalOpen(false)}
        onSubmit={handleAddSubmit}
      />

      {/* Podgląd pływającego Overlay'a w trybie przeglądarkowym (poza natywnym Tauri) */}
      {browserOverlayPreview && (
        <div className="fixed bottom-4 right-4 z-40 w-[420px]">
          <OverlayWindow
            inlinePayload={browserOverlayPreview}
            onDismissInline={() => setBrowserOverlayPreview(null)}
          />
        </div>
      )}
    </div>
  );
};
