import React, { useMemo, useState } from "react";
import { Check, Copy, Plus, Search, Trash2, Upload } from "lucide-react";
import { NoteTag, TrackedPlayer } from "../types";
import { TAG_META } from "../lib/champions";
import { PrefillTarget } from "./AddNoteModal";

interface IntListViewProps {
  players: TrackedPlayer[];
  onOpenAddModal: (target: PrefillTarget | null) => void;
  onDeleteNote: (noteId: string, playerId: string) => Promise<void>;
  onOpenImport?: () => void;
}

const FILTER_OPTIONS: Array<"ALL" | NoteTag> = [
  "ALL",
  "DODGE",
  "INT",
  "AFK",
  "TROLL",
  "TOXIC",
  "INFO",
];

function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return "przed chwilą";
  if (mins < 60) return `${mins} min temu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} godz. temu`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} dni temu`;
  return new Date(iso).toLocaleDateString("pl-PL");
}

export const IntListView: React.FC<IntListViewProps> = ({
  players,
  onOpenAddModal,
  onDeleteNote,
  onOpenImport,
}) => {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"ALL" | NoteTag>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((p) => {
      if (activeFilter !== "ALL") {
        if (!p.notes.some((n) => n.tag === activeFilter)) return false;
      }
      if (!q) return true;

      const fullRiotId = `${p.game_name}#${p.tag_line}`.toLowerCase();
      const aliasMatch = p.previous_aliases.some((a) =>
        a.toLowerCase().includes(q)
      );
      const noteMatch = p.notes.some(
        (n) =>
          n.reason.toLowerCase().includes(q) ||
          n.added_by.toLowerCase().includes(q) ||
          (n.champion_played?.toLowerCase().includes(q) ?? false)
      );

      return fullRiotId.includes(q) || aliasMatch || noteMatch;
    });
  }, [players, query, activeFilter]);

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-5">
      {/* Nagłówek */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <h1 className="text-lg font-semibold tracking-tight text-white">
          Int lista
        </h1>

        <div className="flex items-center gap-2">
          {onOpenImport && (
            <button
              onClick={onOpenImport}
              className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Importuj tekst</span>
            </button>
          )}
          <button
            onClick={() => onOpenAddModal(null)}
            className="btn-primary-sleek px-3.5 py-1.5 font-medium text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Dodaj wpis</span>
          </button>
        </div>
      </div>

      {/* Wyszukiwarka + filtry */}
      <div className="space-y-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj gracza lub notatki..."
            className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#111114] border border-white/[0.07] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100 placeholder:text-zinc-600 transition duration-150"
          />
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {FILTER_OPTIONS.map((opt) => {
              const active = activeFilter === opt;
              const activeClass =
                opt === "ALL"
                  ? "bg-indigo-500/15 text-indigo-200 border-indigo-400/35"
                  : TAG_META[opt].badgeClass;
              return (
                <button
                  key={opt}
                  onClick={() => setActiveFilter(opt)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition duration-150 ${
                    active
                      ? activeClass
                      : "bg-[#111114] text-zinc-400 hover:bg-[#18181C] hover:text-zinc-200 border-white/[0.07]"
                  }`}
                >
                  {opt === "ALL" ? (
                    <span>
                      Wszyscy <span className="font-num opacity-80">({players.length})</span>
                    </span>
                  ) : (
                    <span className="font-num">{opt}</span>
                  )}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-zinc-600 font-num">
            Wyników: {filtered.length}
          </span>
        </div>
      </div>

      {/* Lista graczy */}
      {filtered.length === 0 ? (
        <div className="surface-card p-10 text-center text-xs text-zinc-500">
          Brak pasujących wpisów.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((player) => {
            const fullRiotId = `${player.game_name}#${player.tag_line}`;
            const maxSev = Math.max(
              ...player.notes.map((n) => n.severity),
              1
            );
            const accentCls =
              maxSev >= 3
                ? "border-l-2 border-l-rose-500"
                : maxSev === 2
                ? "border-l-2 border-l-amber-400"
                : "border-l-2 border-l-zinc-500/60";
            return (
              <div
                key={player.id}
                className={`surface-card p-4 space-y-3 hover:border-white/[0.14] ${accentCls}`}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-zinc-100">
                        {player.game_name}
                        <span className="text-zinc-500 font-num font-normal">
                          #{player.tag_line}
                        </span>
                      </span>

                      <button
                        onClick={() => handleCopy(player.id, fullRiotId)}
                        className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition duration-150"
                        title="Kopiuj Riot ID"
                      >
                        {copiedId === player.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.5} />
                        ) : (
                          <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                      </button>

                      <span className="text-[11px] text-zinc-500 font-num">
                        · spotkany {player.encounters_count}×
                      </span>

                      {player.puuid && (
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.06] text-[10px] text-zinc-400 font-num">
                          PUUID
                        </span>
                      )}
                    </div>

                    {player.previous_aliases.length > 0 && (
                      <div className="text-[11px] text-zinc-500 font-num">
                        Poprzednie nicki: {player.previous_aliases.join(" → ")}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() =>
                      onOpenAddModal({
                        puuid: player.puuid,
                        gameName: player.game_name,
                        tagLine: player.tag_line,
                      })
                    }
                    className="btn-secondary-sleek px-2.5 py-1 text-xs font-medium"
                  >
                    + Dopisz
                  </button>
                </div>

                {/* Czysty podział linią bez card-in-card */}
                <div className="divide-y divide-white/[0.05] border-t border-white/[0.06] pt-1">
                  {player.notes.map((note) => (
                    <div
                      key={note.id}
                      className="py-2.5 first:pt-2 last:pb-0 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-[11px] text-zinc-500">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold font-num ${
                              TAG_META[note.tag].badgeClass
                            }`}
                          >
                            {note.tag}
                          </span>
                          {note.champion_played && (
                            <span className="text-zinc-300 font-medium">
                              {note.champion_played}
                            </span>
                          )}
                          <span className="font-num">
                            · {note.added_by} · {formatRelativeDate(note.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-200 leading-relaxed break-words">
                          {note.reason}
                        </p>
                      </div>

                      <button
                        onClick={() => void onDeleteNote(note.id, player.id)}
                        className="p-1 rounded-md text-zinc-600 hover:text-rose-400 hover:bg-white/[0.04] transition duration-150 shrink-0"
                        title="Usuń notatkę"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
