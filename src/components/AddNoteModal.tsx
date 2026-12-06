import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Search, ShieldAlert, X } from "lucide-react";
import { NoteTag, SeverityLevel } from "../types";
import { SEVERITY_META, TAG_META } from "../lib/champions";
import { lookupRiotId } from "../lib/tauriBridge";
import { AddNoteInput } from "../lib/supabase";

export interface PrefillTarget {
  puuid?: string | null;
  gameName: string;
  tagLine: string;
  championPlayed?: string;
}

interface AddNoteModalProps {
  isOpen: boolean;
  initialTarget: PrefillTarget | null;
  defaultAuthor: string;
  region: string;
  lcuConnected: boolean;
  onClose: () => void;
  onSubmit: (input: AddNoteInput) => Promise<void>;
}

const ALL_TAGS: NoteTag[] = ["DODGE", "INT", "AFK", "TROLL", "TOXIC", "INFO"];

export const AddNoteModal: React.FC<AddNoteModalProps> = ({
  isOpen,
  initialTarget,
  defaultAuthor,
  region,
  lcuConnected,
  onClose,
  onSubmit,
}) => {
  const [riotIdInput, setRiotIdInput] = useState("");
  const [puuid, setPuuid] = useState<string | null>(null);
  const [championPlayed, setChampionPlayed] = useState("");
  const [selectedTag, setSelectedTag] = useState<NoteTag>("INT");
  const [severity, setSeverity] = useState<SeverityLevel>(3);
  const [reason, setReason] = useState("");
  const [author, setAuthor] = useState(defaultAuthor);
  const [resolvingPuuid, setResolvingPuuid] = useState(false);
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setLookupStatus(null);
    setAuthor(defaultAuthor || "");

    if (initialTarget) {
      setRiotIdInput(
        initialTarget.gameName
          ? `${initialTarget.gameName}#${initialTarget.tagLine || region}`
          : ""
      );
      setPuuid(initialTarget.puuid ?? null);
      setChampionPlayed(initialTarget.championPlayed ?? "");
    } else {
      setRiotIdInput("");
      setPuuid(null);
      setChampionPlayed("");
    }
    setSelectedTag("INT");
    setSeverity(3);
    setReason("");
  }, [isOpen, initialTarget, defaultAuthor, region]);

  if (!isOpen) return null;

  const parseRiotId = (raw: string): { gameName: string; tagLine: string } | null => {
    const trimmed = raw.trim();
    const hashIdx = trimmed.lastIndexOf("#");
    if (hashIdx <= 0 || hashIdx === trimmed.length - 1) return null;
    return {
      gameName: trimmed.slice(0, hashIdx).trim(),
      tagLine: trimmed.slice(hashIdx + 1).trim().toUpperCase(),
    };
  };

  const handleManualLookup = async () => {
    const parsed = parseRiotId(riotIdInput);
    if (!parsed) {
      setLookupStatus("Podaj pełny format Nick#TAG (np. YasuoGod#EUNE)");
      return;
    }
    setResolvingPuuid(true);
    setLookupStatus(null);
    const res = await lookupRiotId(parsed.gameName, parsed.tagLine);
    setResolvingPuuid(false);

    if (res?.puuid) {
      setPuuid(res.puuid);
      setRiotIdInput(`${res.gameName}#${res.tagLine}`);
      setLookupStatus("Pobrano stałe PUUID z klienta LoL!");
    } else {
      setLookupStatus(
        "Klient LoL niedostępny lub nie znaleziono gracza — zapiszemy po RiotID#TAG (PUUID dopnie się automatycznie przy pierwszym spotkaniu)."
      );
    }
  };

  const handleSelectTag = (tag: NoteTag) => {
    setSelectedTag(tag);
    setSeverity(TAG_META[tag].defaultSeverity);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = parseRiotId(riotIdInput);
    if (!parsed) {
      setErrorMsg("Wpisz poprawny Riot ID z hashem, np. NickGracza#EUNE.");
      return;
    }
    if (!reason.trim()) {
      setErrorMsg("Wpisz krótki powód (żeby ekipa wiedziała w Champ Selecie o co chodzi).");
      return;
    }
    if (!author.trim()) {
      setErrorMsg("Podaj swoją ksywkę (zapiszemy ją też w Ustawieniach).");
      return;
    }

    setSubmitting(true);
    try {
      let finalPuuid = puuid;
      if (!finalPuuid && lcuConnected) {
        const lookedUp = await lookupRiotId(parsed.gameName, parsed.tagLine);
        if (lookedUp?.puuid) {
          finalPuuid = lookedUp.puuid;
        }
      }

      await onSubmit({
        puuid: finalPuuid,
        gameName: parsed.gameName,
        tagLine: parsed.tagLine,
        region,
        tag: selectedTag,
        severity,
        reason: reason.trim(),
        championPlayed: championPlayed.trim() || undefined,
        addedBy: author.trim(),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Nie udało się zapisać wpisu.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0D1322] border border-amber-500/35 shadow-hextech overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-500/10 via-rose-500/10 to-transparent border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-400" />
            <h2 className="font-bold text-base text-slate-100">
              Dodaj notatkę do wspólnej Int Listy
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
          {/* Riot ID + PUUID status */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Gracz (RiotID#TAG)
              </label>
              {puuid ? (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-mono-code">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  PUUID przypięte ({puuid.slice(0, 10)}…)
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  Fallback RiotID (lub kliknij lupę z włączonym LoL-em)
                </span>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={riotIdInput}
                onChange={(e) => {
                  setRiotIdInput(e.target.value);
                  if (!initialTarget) setPuuid(null);
                }}
                placeholder="np. YasuoGod#EUNE"
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white font-mono-code"
                autoFocus={!initialTarget}
              />
              <button
                type="button"
                onClick={() => void handleManualLookup()}
                disabled={resolvingPuuid}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 transition"
                title="Pobierz niezmienne PUUID z lokalnego klienta LoL"
              >
                {resolvingPuuid ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>PUUID</span>
              </button>
            </div>
            {lookupStatus && (
              <p className="mt-1.5 text-xs text-amber-300/90">{lookupStatus}</p>
            )}
          </div>

          {/* Kategoria (Tag) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Tag przewinienia
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {ALL_TAGS.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleSelectTag(tag)}
                    className={`py-1.5 px-2 rounded-lg border text-xs font-bold transition ${
                      active
                        ? `${TAG_META[tag].badgeClass} ring-2 ring-amber-400/50 scale-[1.02]`
                        : "bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {TAG_META[selectedTag].description}
            </p>
          </div>

          {/* Poziom zagrożenia (Severity) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Poziom alarmu w Champ Selecie
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([3, 2, 1] as SeverityLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverity(lvl)}
                  className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition text-center ${
                    severity === lvl
                      ? `${SEVERITY_META[lvl].colorClass} ring-1 ring-white/20`
                      : "bg-slate-900/60 border-slate-800 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  {SEVERITY_META[lvl].shortLabel} (Poz. {lvl})
                </button>
              ))}
            </div>
          </div>

          {/* Powód */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Treść notatki (widoczna na ostrzeżeniu)
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="np. 0/11 przed 15 min, strzelił focha o kraba i biegał za junglerem do końca gry..."
              className="w-full px-3.5 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-slate-100 resize-none"
              autoFocus={Boolean(initialTarget)}
            />
          </div>

          {/* Postać + Kto dodaje */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Grana postać (opcjonalnie)
              </label>
              <input
                type="text"
                value={championPlayed}
                onChange={(e) => setChampionPlayed(e.target.value)}
                placeholder="np. Yasuo / Nunu"
                className="w-full px-3 py-1.5 rounded-lg bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                Kto dodaje (Twoja ksywka)
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="np. Vaxer"
                className="w-full px-3 py-1.5 rounded-lg bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-200"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/70 border border-rose-500/50 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Przyciski */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-hextech flex items-center gap-2 transition disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Zapisz na Int Liście</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
