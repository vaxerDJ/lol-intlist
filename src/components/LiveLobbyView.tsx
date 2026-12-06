import React from "react";
import {
  AlertOctagon,
  CheckCircle2,
  FlaskConical,
  History,
  Plus,
  RefreshCw,
  ShieldCheck,
  Swords,
  UserPlus,
  Users,
} from "lucide-react";
import { LcuSnapshot, LobbyParticipant, TrackedPlayer } from "../types";
import {
  getChampionIconUrl,
  getChampionName,
  ROLE_LABELS,
  TAG_META,
} from "../lib/champions";
import { PrefillTarget } from "./AddNoteModal";

interface LiveLobbyViewProps {
  lcu: LcuSnapshot;
  players: TrackedPlayer[];
  onQuickAdd: (target: PrefillTarget | null) => void;
  onToggleMock: () => void;
}

function findTrackedMatch(
  p: LobbyParticipant,
  list: TrackedPlayer[]
): TrackedPlayer | undefined {
  return list.find(
    (item) =>
      (p.puuid && item.puuid === p.puuid) ||
      (item.game_name.toLowerCase() === p.gameName.toLowerCase() &&
        item.tag_line.toLowerCase() === p.tagLine.toLowerCase())
  );
}

export const LiveLobbyView: React.FC<LiveLobbyViewProps> = ({
  lcu,
  players,
  onQuickAdd,
  onToggleMock,
}) => {
  const activePlayers = lcu.lobbyPlayers.filter((p) => !p.isSelf);
  const flaggedInLobby = activePlayers
    .map((p) => ({ participant: p, tracked: findTrackedMatch(p, players) }))
    .filter(
      (x): x is { participant: LobbyParticipant; tracked: TrackedPlayer } =>
        Boolean(x.tracked && x.tracked.notes.length > 0)
    );

  const renderParticipantRow = (p: LobbyParticipant) => {
    const tracked = findTrackedMatch(p, players);
    const topNote = tracked?.notes[0];
    const maxSeverity = topNote?.severity ?? 0;
    const champName = getChampionName(p.championId);
    const roleLabel = ROLE_LABELS[p.assignedPosition] || p.assignedPosition || "";

    return (
      <div
        key={`${p.puuid}-${p.gameName}`}
        className={`group rounded-xl p-3 border transition flex items-center justify-between gap-3 ${
          maxSeverity >= 3
            ? "bg-rose-950/35 border-rose-500/60 shadow-crimson"
            : maxSeverity === 2
            ? "bg-amber-950/30 border-amber-500/50"
            : maxSeverity === 1
            ? "bg-cyan-950/25 border-cyan-500/40"
            : "bg-[#101729]/85 border-slate-800/90 hover:border-slate-700"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Ikona championa */}
          <div className="relative shrink-0">
            <img
              src={getChampionIconUrl(p.championId)}
              alt={champName || "Champion"}
              className="w-11 h-11 rounded-xl object-cover border border-slate-700 bg-slate-900"
            />
            {roleLabel && (
              <span className="absolute -bottom-1 -right-1 px-1.5 py-0.2 rounded bg-slate-950 border border-slate-700 text-[10px] font-bold text-amber-300">
                {roleLabel}
              </span>
            )}
          </div>

          {/* Dane gracza */}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-sm text-white truncate">
                {p.gameName}
                <span className="text-slate-400 font-mono-code font-normal">
                  #{p.tagLine}
                </span>
              </span>

              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  p.team === "ENEMY"
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                    : "bg-blue-500/10 border-blue-500/30 text-blue-300"
                }`}
              >
                {p.team === "ENEMY" ? "ENEMY" : "ALLY"}
              </span>

              {champName && (
                <span className="text-xs text-slate-400">• {champName}</span>
              )}
            </div>

            {tracked && topNote ? (
              <div className="mt-1 space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded border ${
                      TAG_META[topNote.tag].badgeClass
                    }`}
                  >
                    {topNote.tag}
                  </span>
                  <span className="text-xs text-rose-100 font-medium">
                    „{topNote.reason}”
                  </span>
                  <span className="text-[11px] text-slate-400">
                    — {topNote.added_by}
                  </span>
                </div>
                {tracked.previous_aliases.length > 0 && (
                  <div className="flex items-center gap-1 text-[11px] text-amber-300/90">
                    <RefreshCw className="w-3 h-3" />
                    <span>
                      Wykryto po PUUID! Dawny nick:{" "}
                      <strong className="font-mono-code">
                        {tracked.previous_aliases.join(", ")}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-0.5 flex items-center gap-1 text-xs text-emerald-400/80">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Brak wpisów w kartotece ekipy</span>
              </div>
            )}
          </div>
        </div>

        {/* Akcja dodania wpisu */}
        <button
          onClick={() =>
            onQuickAdd({
              puuid: p.puuid,
              gameName: p.gameName,
              tagLine: p.tagLine,
              championPlayed: champName,
            })
          }
          className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-amber-500 hover:text-slate-950 border border-slate-700 hover:border-amber-400 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tracked ? "Dopisz" : "Dodaj"}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* BANER ALARMOWY W CHAMP SELECIE */}
      {flaggedInLobby.length > 0 && (
        <div className="rounded-2xl p-4 bg-gradient-to-r from-rose-950/90 via-red-950/75 to-[#121A2E] border-2 border-rose-500/80 animate-alert-glow">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-300 shrink-0 mt-0.5">
                <AlertOctagon className="w-7 h-7" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-rose-500 text-white text-xs font-extrabold uppercase tracking-wider">
                    ALARM LOBBY ({flaggedInLobby.length})
                  </span>
                  <h3 className="text-base font-extrabold text-white">
                    W Twoim lobby znajduje się gracz ze wspólnej Int Listy!
                  </h3>
                </div>
                <div className="mt-2 space-y-2">
                  {flaggedInLobby.map(({ participant, tracked }) => {
                    const mainNote = tracked.notes[0];
                    return (
                      <div
                        key={tracked.id}
                        className="p-2.5 rounded-xl bg-black/35 border border-rose-500/30 text-xs"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-rose-200 font-mono-code">
                            {participant.gameName}#{participant.tagLine}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded border font-bold text-[10px] ${
                              TAG_META[mainNote.tag].badgeClass
                            }`}
                          >
                            {mainNote.tag}
                          </span>
                          <span className="text-slate-400">
                            Dodał: <strong className="text-slate-200">{mainNote.added_by}</strong> •
                            Spotkania: <strong className="text-amber-300">{tracked.encounters_count}x</strong>
                          </span>
                          {tracked.previous_aliases.length > 0 && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono-code text-[11px]">
                              Zmienił nick! Dawniej: {tracked.previous_aliases[tracked.previous_aliases.length - 1]}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-slate-100 text-sm">
                          „{mainNote.reason}”
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SEKCJA 1: Obecne Lobby / Mecz */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
              Obecne Lobby / Aktywna Gra
            </h2>
            {activePlayers.length > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                {activePlayers.length} graczy
              </span>
            )}
          </div>

          <button
            onClick={() => onQuickAdd(null)}
            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-bold text-amber-200 flex items-center gap-1.5 transition"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Dodaj ręcznie (Nick#TAG)</span>
          </button>
        </div>

        {activePlayers.length > 0 ? (
          <div className="grid grid-cols-1 gap-2.5">
            {activePlayers.map(renderParticipantRow)}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0B101D]/70 p-7 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800/70 border border-slate-700 mx-auto flex items-center justify-center text-amber-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="max-w-md mx-auto space-y-1">
              <h3 className="text-sm font-bold text-slate-200">
                Strażnik Champ Selectu czuwa w tle obok Reveala
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Gdy wejdziesz do lobby w League of Legends, aplikacja automatycznie odczyta ukrytych graczy po{" "}
                <span className="text-amber-300 font-mono-code">PUUID</span> i wyświetli wyskakujący alert, jeśli trafisz na kogoś z listy.
              </p>
            </div>
            <div className="pt-1 flex items-center justify-center gap-2.5">
              <button
                onClick={onToggleMock}
                className="px-4 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/50 text-xs font-bold text-purple-200 inline-flex items-center gap-2 transition"
              >
                <FlaskConical className="w-4 h-4" />
                <span>Symuluj Champ Select z Interem (Test)</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* SEKCJA 2: Ostatnio spotkani gracze (1-click dodawanie po meczu!) */}
      {lcu.recentPlayers.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
                Ostatni mecz / Poprzednie lobby (Dodaj 1 kliknięciem)
              </h2>
            </div>
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              Bez przepisywania nicków po grze
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {lcu.recentPlayers.map(renderParticipantRow)}
          </div>
        </section>
      )}
    </div>
  );
};
