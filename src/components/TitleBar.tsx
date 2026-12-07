import React from "react";
import { Bell, BellOff, FlaskConical, Minus, Search, X } from "lucide-react";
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
  onToggleMock: () => void;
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
  onToggleMock,
  onOpenSearch,
}) => {
  const phaseLabel = PHASE_LABELS[lcu.phase] ?? lcu.phase;

  return (
    <header
      data-tauri-drag-region
      className="h-11 px-4 flex items-center justify-between bg-[#09090B] border-b border-white/[0.07] select-none shrink-0"
    >
      {/* Lewa strona */}
      <div className="flex items-center gap-2.5 pointer-events-none">
        <BrandLogo className="w-5 h-5" />
        <span className="font-semibold text-[13px] tracking-tight text-zinc-100">
          squad
        </span>
        <span className="kbd-badge">Alt+I</span>

        <div className="h-3.5 w-px bg-white/[0.07] mx-1" />

        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              lcu.isMock
                ? "bg-indigo-400"
                : lcu.connected
                ? "bg-emerald-400"
                : "bg-zinc-600"
            }`}
          />
          <span>{lcu.isMock ? "Symulacja lobby" : phaseLabel}</span>
          {lcu.currentSummoner && (
            <span className="text-zinc-500 font-mono-code text-[11px]">
              · {lcu.currentSummoner}
            </span>
          )}
        </div>
      </div>

      {/* Środek: Command Palette Trigger */}
      {onOpenSearch && (
        <button
          onClick={onOpenSearch}
          className="hidden md:flex items-center justify-between gap-6 px-3 py-1.5 rounded-lg bg-[#111114] hover:bg-[#18181C] border border-white/[0.07] hover:border-white/[0.12] text-xs text-zinc-500 hover:text-zinc-300 w-64 transition-all duration-150 ease-out"
        >
          <span className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Szukaj profilu lub gracza...</span>
          </span>
          <span className="kbd-badge">Ctrl+K</span>
        </button>
      )}

      {/* Prawa strona */}
      <div className="flex items-center gap-1.5">
        <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] text-zinc-500">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isCloudReady ? "bg-emerald-400" : "bg-zinc-600"
            }`}
          />
          {isCloudReady ? "Live" : "Demo"}
        </span>

        <button
          onClick={onToggleMock}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 ease-out border ${
            lcu.isMock
              ? "bg-indigo-500/20 text-indigo-200 border-indigo-400/35"
              : "bg-[#111114] hover:bg-[#18181C] border-white/[0.07] hover:border-white/[0.13] text-zinc-400 hover:text-zinc-200"
          }`}
          title="Przetestuj wykrywanie w lobby"
        >
          <FlaskConical className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>{lcu.isMock ? "Zakończ test" : "Symuluj lobby"}</span>
        </button>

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
