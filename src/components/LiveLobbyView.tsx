import React from "react";
import { AlertTriangle, Plus } from "lucide-react";
import { LcuSnapshot, LobbyParticipant, TrackedPlayer } from "../types";
import {
  getChampionIconCandidates,
  getChampionName,
  ROLE_LABELS,
  TAG_META,
} from "../lib/champions";
import { PrefillTarget } from "./AddNoteModal";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";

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
    const champName = getChampionName(p.championId);
    const roleLabel = ROLE_LABELS[p.assignedPosition] || p.assignedPosition || "";

    return (
      <div
        key={`${p.puuid}-${p.gameName}`}
        className={`rounded-xl px-3.5 py-2.5 border transition duration-150 flex items-center justify-between gap-3 ${
          tracked
            ? "bg-rose-500/[0.06] border-rose-500/35 hover:bg-rose-500/[0.09]"
            : "surface-card-interactive"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <SmartImg
            candidates={getChampionIconCandidates(p.championId)}
            className="w-9 h-9 rounded-lg object-cover border border-white/10 bg-[#09090B] shrink-0"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium text-xs text-zinc-100 truncate">
                {p.gameName}
                <span className="text-zinc-500 font-num font-normal">
                  #{p.tagLine}
                </span>
              </span>

              {roleLabel && (
                <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                  <RoleIcon role={p.assignedPosition} className="w-3 h-3 text-zinc-500" />
                  {roleLabel}
                </span>
              )}
              {champName && (
                <span className="text-[11px] text-zinc-500">· {champName}</span>
              )}
              <span className="text-[10px] text-zinc-600 uppercase font-num">
                {p.team === "ENEMY" ? "Przeciwnik" : "Sojusznik"}
              </span>
            </div>

            {tracked && topNote ? (
              <div className="mt-1 flex items-center gap-2 flex-wrap text-xs">
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border font-num ${
                    TAG_META[topNote.tag].badgeClass
                  }`}
                >
                  {topNote.tag}
                </span>
                <span className="text-zinc-200">„{topNote.reason}”</span>
                <span className="text-zinc-500">— {topNote.added_by}</span>
                {tracked.previous_aliases.length > 0 && (
                  <span className="text-zinc-400 font-num text-[11px]">
                    (dawniej: {tracked.previous_aliases[tracked.previous_aliases.length - 1]})
                  </span>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-zinc-600 mt-0.5">Brak notatek</div>
            )}
          </div>
        </div>

        <button
          onClick={() =>
            onQuickAdd({
              puuid: p.puuid,
              gameName: p.gameName,
              tagLine: p.tagLine,
              championPlayed: champName,
            })
          }
          className="btn-secondary-sleek shrink-0 px-2.5 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>{tracked ? "Dopisz" : "Notatka"}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Czysty, wyraźny alert bez card-in-card */}
      {flaggedInLobby.length > 0 && (
        <div className="rounded-xl p-4 bg-[#111114] border border-rose-500/35 border-l-2 border-l-rose-500 space-y-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" strokeWidth={1.5} />
            <span className="text-xs font-semibold text-rose-300 tracking-wide">
              Wykryto gracza z Int listy w lobby{" "}
              <span className="font-num text-rose-400">({flaggedInLobby.length})</span>
            </span>
          </div>
          <div className="divide-y divide-white/[0.06] pt-1">
            {flaggedInLobby.map(({ participant, tracked }) => {
              const mainNote = tracked.notes[0];
              return (
                <div
                  key={tracked.id}
                  className="py-2.5 first:pt-1 last:pb-0 text-xs space-y-1"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-zinc-100 font-num">
                      {participant.gameName}
                      <span className="text-zinc-500">#{participant.tagLine}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border font-semibold text-[10px] font-num ${
                        TAG_META[mainNote.tag].badgeClass
                      }`}
                    >
                      {mainNote.tag}
                    </span>
                    <span className="text-zinc-500 font-num">
                      Dodał {mainNote.added_by} · spotkany {tracked.encounters_count}×
                    </span>
                    {tracked.previous_aliases.length > 0 && (
                      <span className="text-zinc-400 font-num text-[11px]">
                        · dawniej: {tracked.previous_aliases[tracked.previous_aliases.length - 1]}
                      </span>
                    )}
                  </div>
                  <p className="text-zinc-200">{mainNote.reason}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Twoje obecne lobby */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Twoje lokalne lobby
            </h2>
            <p className="text-xs text-zinc-500">
              Automatyczny skan Twojego Champ Selectu w tle obok Reveala.
            </p>
          </div>
          {activePlayers.length === 0 && (
            <button
              onClick={onToggleMock}
              className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium"
            >
              Przetestuj na przykładowym lobby
            </button>
          )}
        </div>

        {activePlayers.length > 0 ? (
          <div className="space-y-2">
            {activePlayers.map(renderParticipantRow)}
          </div>
        ) : (
          <div className="surface-card p-6 text-center text-xs text-zinc-500">
            Oczekiwanie na wejście do Champ Selectu w League of Legends.
          </div>
        )}
      </section>

      {/* Ostatni mecz */}
      {lcu.recentPlayers.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Gracze z ostatniego meczu
            </h2>
            <p className="text-xs text-zinc-500">
              Dodaj notatkę jednym kliknięciem bez ręcznego wpisywania nicku.
            </p>
          </div>
          <div className="space-y-1.5">
            {lcu.recentPlayers.map(renderParticipantRow)}
          </div>
        </section>
      )}
    </div>
  );
};
