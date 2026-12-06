import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Fingerprint,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { NoteTag, TrackedPlayer } from "../types";
import { TAG_META } from "../lib/champions";
import { PrefillTarget } from "./AddNoteModal";

interface IntListViewProps {
  players: TrackedPlayer[];
  onOpenAddModal: (target: PrefillTarget | null) => void;
  onDeleteNote: (noteId: string, playerId: string) => Promise<void>;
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
}) => {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"ALL" | NoteTag>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players.filter((p) => {
      if (activeFilter !== "ALL") {
        const hasTag = p.notes.some((n) => n.tag === activeFilter);
        if (!hasTag) return false;
      }
      if (!q) return true;

      const fullRiotId = `${p.game_name}#${p.tag_line}`.toLowerCase();
      const aliasMatch = p.previous_aliases.some((a) => a.toLowerCase().includes(q));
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
    <div className="space-y-4">
      {/* Pasek wyszukiwania + dodawanie */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj po nicku, dawnym nicku, postaci, autorze lub treści notatki..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0B101D] border border-slate-800 focus:border-amber-400/60 focus:outline-none text-sm text-slate-100"
          />
        </div>
        <button
          onClick={() => onOpenAddModal(null)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-hextech shrink-0 transition"
        >
          <UserPlus className="w-4 h-4" />
          <span>Nowy wpis</span>
        </button>
      </div>

      {/* Filtry tagów */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt;
            return (
              <button
                key={opt}
                onClick={() => setActiveFilter(opt)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                  active
                    ? opt === "ALL"
                      ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                      : TAG_META[opt].badgeClass
                    : "bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                {opt === "ALL" ? `Wszyscy (${players.length})` : opt}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-slate-500">
          Wyświetlono: <strong className="text-slate-300">{filtered.length}</strong> graczy
        </span>
      </div>

      {/* Lista kartotek */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0B101D]/60 p-10 text-center text-sm text-slate-400">
          Brak pasujących graczy w kartotece.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((player) => {
            const fullRiotId = `${player.game_name}#${player.tag_line}`;
            const highestSeverity = Math.max(
              ...player.notes.map((n) => n.severity),
              1
            );

            return (
              <div
                key={player.id}
                className={`rounded-2xl p-4 border transition ${
                  highestSeverity >= 3
                    ? "bg-gradient-to-br from-rose-950/25 to-[#0E1526] border-rose-500/40"
                    : highestSeverity === 2
                    ? "bg-[#0F172A]/90 border-amber-500/30"
                    : "bg-[#0F172A]/80 border-slate-800"
                }`}
              >
                {/* Nagłówek karty gracza */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-extrabold text-white">
                        {player.game_name}
                        <span className="text-slate-400 font-mono-code font-normal">
                          #{player.tag_line}
                        </span>
                      </span>

                      <button
                        onClick={() => handleCopy(player.id, fullRiotId)}
                        className="p-1 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition"
                        title="Skopiuj RiotID#TAG"
                      >
                        {copiedId === player.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {player.puuid ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 font-mono-code"
                          title={`Śledzony po niezmiennym PUUID: ${player.puuid}`}
                        >
                          <Fingerprint className="w-3 h-3" />
                          PUUID aktywne
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[11px] text-slate-400"
                          title="PUUID zostanie automatycznie przypisane przy pierwszym spotkaniu w lobby"
                        >
                          Tylko RiotID
                        </span>
                      )}

                      <span className="text-xs text-slate-400">
                        • Spotkany:{" "}
                        <strong className="text-amber-300">
                          {player.encounters_count}x
                        </strong>
                      </span>
                    </div>

                    {/* Historia poprzednich nicków */}
                    {player.previous_aliases.length > 0 && (
                      <div className="flex items-center gap-1.5 text-xs text-amber-300/90">
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Poprzednie nicki:{" "}
                          <span className="font-mono-code text-amber-200">
                            {player.previous_aliases.join(" → ")}
                          </span>
                        </span>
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
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 border border-slate-700 hover:border-amber-400 text-xs font-bold text-slate-200 flex items-center gap-1 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Dopisz notatkę</span>
                  </button>
                </div>

                {/* Lista notatek przypisanych do tego gracza */}
                <div className="mt-3 space-y-2">
                  {player.notes.map((note) => (
                    <div
                      key={note.id}
                      className="p-3 rounded-xl bg-[#080C16]/85 border border-slate-800/90 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-extrabold ${
                              TAG_META[note.tag].badgeClass
                            }`}
                          >
                            {note.tag}
                          </span>
                          {note.champion_played && (
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-[11px] font-semibold text-slate-300">
                              Grał: {note.champion_played}
                            </span>
                          )}
                          <span className="text-xs text-slate-400">
                            Dodał:{" "}
                            <strong className="text-slate-200">
                              {note.added_by}
                            </strong>{" "}
                            • {formatRelativeDate(note.created_at)}
                          </span>
                        </div>
                        <p className="text-sm text-slate-100 leading-relaxed break-words">
                          {note.reason}
                        </p>
                      </div>

                      <button
                        onClick={() => void onDeleteNote(note.id, player.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition shrink-0"
                        title="Usuń tę notatkę"
                      >
                        <Trash2 className="w-4 h-4" />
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
