import React from "react";
import { Bell, BellOff, Minus, Search, X } from "lucide-react";
import { AppSettings, LcuSnapshot } from "../types";
import {
  hideWindowToTray,
  isTauriRuntime,
  minimizeMainWindow,
} from "../lib/tauriBridge";
import { BrandLogo } from "./BrandLogo";

interface TitleBarProps {
  lcu: LcuSnapshot;
  settings: AppSettings;
  isCloudReady: boolean;
  onToggleSound: () => void;
  onOpenSearch?: () => void;
}

const PHASE_LABELS: Record<string, string> = {
  Disconnected: "LoL offline",
  None: "Klient otwarty",
  Lobby: "W lobby",
  Matchmaking: "W kolejce",
  ReadyCheck: "Akceptacja meczu",
  ChampSelect: "Champ Select",
  GameStart: "Start meczu",
  InProgress: "W grze",
  PreEndOfGame: "Koniec gry",
  EndOfGame: "Podsumowanie",
};

export const TitleBar: React.FC<TitleBarProps> = ({
  lcu,
  settings,
  isCloudReady,
  onToggleSound,
  onOpenSearch,
}) => {
  const phaseLabel = PHASE_LABELS[lcu.phase] ?? lcu.phase;
  const isQueuePhase = lcu.phase === "Matchmaking" || lcu.phase === "ReadyCheck";
  const isLobbyOrSelect = lcu.phase === "ChampSelect" || lcu.phase === "Lobby";
  const isGamePhase = lcu.phase === "InProgress" || lcu.phase === "GameStart";

  return (
    <header
      data-tauri-drag-region
      className="h-11 px-4 flex items-center justify-between bg-[#08080C]/85 backdrop-blur-xl border-b border-white/[0.08] select-none shrink-0"
    >
      {/* Lewa strona */}
      <div className="flex items-center gap-2.5 pointer-events-none">
        <BrandLogo className="w-5 h-5" />
        <span className="font-semibold text-[13px] tracking-tight text-white">
          squad
        </span>
        <span className="kbd-badge">Alt+I</span>

        <div className="h-3.5 w-px bg-white/[0.08] mx-1" />

        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${
            isQueuePhase
              ? "bg-amber-500/12 border-amber-400/35 text-amber-200"
              : isLobbyOrSelect
              ? "bg-indigo-500/12 border-indigo-400/35 text-indigo-200"
              : isGamePhase || lcu.connected
              ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-200"
              : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isQueuePhase
                ? "bg-amber-400 animate-pulse shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                : isLobbyOrSelect
                ? "bg-indigo-400 animate-pulse shadow-[0_0_8px_rgba(129,140,248,0.8)]"
                : lcu.connected
                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                : "bg-zinc-600"
            }`}
          />
          <span>{phaseLabel}</span>
          {lcu.currentSummoner && (
            <span className="text-zinc-300/80 font-mono-code text-[11px]">
              · {lcu.currentSummoner}
            </span>
          )}
        </div>
      </div>

      {/* Środek: Command Palette Trigger */}
      {onOpenSearch && (
        <button
          onClick={onOpenSearch}
          className="hidden md:flex items-center justify-between gap-6 px-3.5 py-1.5 rounded-lg bg-[#101015]/90 hover:bg-[#181820] border border-white/[0.08] hover:border-indigo-400/35 text-xs text-zinc-400 hover:text-zinc-200 w-72 transition-all duration-150 ease-out shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.5} />
            <span>Szukaj profilu lub gracza...</span>
          </span>
          <span className="kbd-badge">Ctrl+K</span>
        </button>
      )}

      {/* Prawa strona */}
      <div className="flex items-center gap-1.5">
        <span
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${
            isCloudReady
              ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-300"
              : "bg-white/[0.03] border-white/[0.07] text-zinc-500"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isCloudReady
                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                : "bg-zinc-600"
            }`}
          />
          {isCloudReady ? "Online" : "Offline"}
        </span>

        <button
          onClick={onToggleSound}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-[#18181C] transition-colors duration-150 ease-out"
          title={settings.soundEnabled ? "Dźwięk włączony" : "Dźwięk wyciszony"}
        >
          {settings.soundEnabled ? (
            <Bell className="w-3.5 h-3.5" strokeWidth={1.5} />
          ) : (
            <BellOff className="w-3.5 h-3.5 text-zinc-600" strokeWidth={1.5} />
          )}
        </button>

        {isTauriRuntime() && (
          <>
            <div className="h-3.5 w-px bg-white/[0.07] mx-0.5" />
            <button
              onClick={() => void minimizeMainWindow()}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-[#18181C] transition-colors duration-150 ease-out"
              title="Minimalizuj"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
            <button
              onClick={() => void hideWindowToTray()}
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-[#18181C] transition-colors duration-150 ease-out"
              title="Ukryj w tle"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </>
        )}
      </div>
    </header>
  );
};
