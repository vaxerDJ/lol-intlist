import React, { useEffect, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";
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

  const parseRiotId = (
    raw: string
  ): { gameName: string; tagLine: string } | null => {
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
      setLookupStatus("Podaj pełny format Nick#TAG (np. YasuoGod#EUNE).");
      return;
    }
    setResolvingPuuid(true);
    setLookupStatus(null);
    const res = await lookupRiotId(parsed.gameName, parsed.tagLine);
    setResolvingPuuid(false);

    if (res?.puuid) {
      setPuuid(res.puuid);
      setRiotIdInput(`${res.gameName}#${res.tagLine}`);
      setLookupStatus("Pobrano PUUID z klienta LoL.");
    } else {
      setLookupStatus(
        "Zapiszemy po Riot ID — PUUID dopnie się automatycznie przy spotkaniu."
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
      setErrorMsg("Wpisz poprawny Riot ID z hashem, np. Nick#EUNE.");
      return;
    }
    if (!reason.trim()) {
      setErrorMsg("Wpisz krótki powód.");
      return;
    }
    if (!author.trim()) {
      setErrorMsg("Podaj swoją ksywkę.");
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
      setErrorMsg(err instanceof Error ? err.message : "Błąd zapisu.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl bg-[#111114] border border-white/[0.10] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
          <h2 className="font-semibold text-sm text-zinc-100">
            Dodaj notatkę o graczu
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition duration-150"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-zinc-400">
                Riot ID
              </label>
              {puuid && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-num">
                  <Check className="w-3 h-3" strokeWidth={1.5} />
                  PUUID aktywne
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
                placeholder="NickGracza#EUNE"
                className="flex-1 px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-white font-num"
                autoFocus={!initialTarget}
              />
              <button
                type="button"
                onClick={() => void handleManualLookup()}
                disabled={resolvingPuuid}
                className="btn-secondary-sleek px-3 py-2 text-xs font-medium flex items-center gap-1.5"
                title="Wyszukaj PUUID w kliencie LoL"
              >
                {resolvingPuuid ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Search className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
                <span className="font-num">PUUID</span>
              </button>
            </div>
            {lookupStatus && (
              <p className="mt-1 text-[11px] text-zinc-500">{lookupStatus}</p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Kategoria
            </label>
            <div className="grid grid-cols-6 gap-1.5">
              {ALL_TAGS.map((tag) => {
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleSelectTag(tag)}
                    className={`py-1.5 px-1 rounded-lg border text-[11px] font-semibold font-num transition duration-150 ${
                      active
                        ? TAG_META[tag].badgeClass
                        : "bg-[#09090B] border-white/[0.07] text-zinc-400 hover:bg-[#18181C] hover:text-zinc-200"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1.5">
              Priorytet ostrzeżenia
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([3, 2, 1] as SeverityLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSeverity(lvl)}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-medium transition duration-150 ${
                    severity === lvl
                      ? SEVERITY_META[lvl].colorClass
                      : "bg-[#09090B] border-white/[0.07] text-zinc-500 hover:bg-[#18181C] hover:text-zinc-300"
                  }`}
                >
                  {SEVERITY_META[lvl].shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
              Notatka
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Krótki powód ostrzeżenia..."
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100 resize-none"
              autoFocus={Boolean(initialTarget)}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                Postać (opcjonalnie)
              </label>
              <input
                type="text"
                value={championPlayed}
                onChange={(e) => setChampionPlayed(e.target.value)}
                placeholder="np. Yasuo"
                className="w-full px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-zinc-200 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                Twój podpis
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="np. Vaxer"
                className="w-full px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-zinc-200 focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary-sleek px-3.5 py-1.5 text-xs font-medium"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary-sleek px-4 py-1.5 font-medium text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />}
              <span>Zapisz</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
