import React from "react";
import {
  Bell,
  BellOff,
  FlaskConical,
  Minus,
  Radio,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { AppSettings, LcuSnapshot } from "../types";
import { hideWindowToTray, minimizeMainWindow } from "../lib/tauriBridge";

interface TitleBarProps {
  lcu: LcuSnapshot;
  settings: AppSettings;
  isCloudReady: boolean;
  onToggleSound: () => void;
  onToggleMock: () => void;
}

const PHASE_LABELS: Record<string, string> = {
  Disconnected: "Oczekiwanie na klienta LoL",
  None: "Klient LoL otwarty",
  Lobby: "W Lobby",
  Matchmaking: "W kolejce...",
  ReadyCheck: "Znaleziono mecz!",
  ChampSelect: "CHAMP SELECT • Skanowanie aktywne",
  GameStart: "Start meczu",
  InProgress: "W trakcie gry (10 graczy)",
  PreEndOfGame: "Koniec meczu (Honor)",
  EndOfGame: "Ekran pomeczowy",
};

export const TitleBar: React.FC<TitleBarProps> = ({
  lcu,
  settings,
  isCloudReady,
  onToggleSound,
  onToggleMock,
}) => {
  const phaseLabel = PHASE_LABELS[lcu.phase] ?? lcu.phase;

  return (
    <header
      data-tauri-drag-region
      className="h-12 px-4 flex items-center justify-between bg-[#090E1A]/95 border-b border-amber-500/20 select-none shrink-0"
    >
      {/* Lewa strona: Logo + Status LCU */}
      <div className="flex items-center gap-3 pointer-events-none">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-500/25 to-rose-500/20 border border-amber-400/50 flex items-center justify-center shadow-hextech">
          <ShieldAlert className="w-4 h-4 text-amber-300" />
        </div>
        <div className="flex items-center gap-2">
          <span className="font-extrabold tracking-tight text-sm text-amber-100">
            INT<span className="text-amber-400">LISTA</span>
          </span>
          <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-slate-400 font-mono-code">
            Alt+I
          </span>
        </div>

        <div className="h-4 w-px bg-slate-800 mx-1" />

        {/* Status klienta LoL */}
        <div
          className={`flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-medium border ${
            lcu.isMock
              ? "bg-purple-500/15 border-purple-400/40 text-purple-200"
              : lcu.connected
              ? lcu.phase === "ChampSelect"
                ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-200"
                : "bg-cyan-500/10 border-cyan-400/30 text-cyan-200"
              : "bg-slate-800/70 border-slate-700/80 text-slate-400"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              lcu.isMock
                ? "bg-purple-400 animate-pulse"
                : lcu.connected
                ? "bg-emerald-400 animate-pulse"
                : "bg-slate-500"
            }`}
          />
          <span>{lcu.isMock ? "Symulacja: Champ Select" : phaseLabel}</span>
          {lcu.currentSummoner && (
            <span className="text-slate-400 font-mono-code text-[11px]">
              ({lcu.currentSummoner})
            </span>
          )}
        </div>
      </div>

      {/* Prawa strona: Przyciski akcji i kontrolki okna */}
      <div className="flex items-center gap-2">
        {/* Status bazy */}
        <div
          className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border ${
            isCloudReady
              ? "bg-emerald-950/50 border-emerald-500/30 text-emerald-300"
              : "bg-amber-950/40 border-amber-500/30 text-amber-300"
          }`}
          title={
            isCloudReady
              ? "Połączono ze wspólną bazą Supabase Realtime"
              : "Tryb lokalny Demo — skonfiguruj Kod Ekipy w Ustawieniach"
          }
        >
          {isCloudReady ? (
            <>
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              <span>Chmura Ekipy</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Tryb Demo</span>
            </>
          )}
        </div>

        {/* Przycisk symulacji Champ Selectu */}
        <button
          onClick={onToggleMock}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition border ${
            lcu.isMock
              ? "bg-purple-500/25 border-purple-400/60 text-purple-100 hover:bg-purple-500/35"
              : "bg-slate-800/80 border-slate-700 text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
          }`}
          title="Przetestuj wykrywanie intera w Champ Selecie i wyskakujący alert bez włączania LoL-a"
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>{lcu.isMock ? "Wyłącz test" : "Test Lobby"}</span>
        </button>

        {/* Dźwięk */}
        <button
          onClick={onToggleSound}
          className={`p-1.5 rounded-md border transition ${
            settings.soundEnabled
              ? "bg-slate-800/70 border-slate-700 text-amber-300 hover:border-amber-400/50"
              : "bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300"
          }`}
          title={settings.soundEnabled ? "Dźwięk ostrzeżeń włączony" : "Dźwięk wyciszony"}
        >
          {settings.soundEnabled ? (
            <Bell className="w-4 h-4" />
          ) : (
            <BellOff className="w-4 h-4" />
          )}
        </button>

        <div className="h-4 w-px bg-slate-800 mx-0.5" />

        {/* Minimalizuj */}
        <button
          onClick={() => void minimizeMainWindow()}
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition"
          title="Minimalizuj"
        >
          <Minus className="w-4 h-4" />
        </button>

        {/* Ukryj do zasobnika (Tray) */}
        <button
          onClick={() => void hideWindowToTray()}
          className="p-1.5 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/20 transition"
          title="Ukryj do zasobnika systemowego (działa w tle obok Reveala)"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
