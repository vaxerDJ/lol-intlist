import React, { useMemo, useState } from "react";
import { CheckCircle2, FileUp, Loader2, Sparkles } from "lucide-react";
import { NoteTag, SeverityLevel } from "../types";
import { TAG_META } from "../lib/champions";
import { lookupRiotId } from "../lib/tauriBridge";
import { AddNoteInput } from "../lib/supabase";

interface BulkImportViewProps {
  defaultAuthor: string;
  defaultRegion: string;
  lcuConnected: boolean;
  onImportEntry: (entry: AddNoteInput) => Promise<void>;
  onDone: () => void;
}

interface ParsedLine {
  gameName: string;
  tagLine: string;
  tag: NoteTag;
  severity: SeverityLevel;
  reason: string;
}

function detectTagFromText(text: string): NoteTag {
  const lower = text.toLowerCase();
  if (lower.includes("dodge") || lower.includes("uciek") || lower.includes("hostage")) {
    return "DODGE";
  }
  if (lower.includes("afk") || lower.includes("ragequit") || lower.includes("fontann")) {
    return "AFK";
  }
  if (lower.includes("disco") || lower.includes("troll")) {
    return "TROLL";
  }
  if (lower.includes("toxic") || lower.includes("flame") || lower.includes("psycha")) {
    return "TOXIC";
  }
  return "INT";
}

function parseRawList(raw: string, fallbackTag: string): ParsedLine[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("//"));

  const out: ParsedLine[] = [];

  for (const line of lines) {
    // Obsługa formatów:
    // 1) Nick#TAG - powód
    // 2) Nick#TAG | DODGE | powód
    // 3) Nick#TAG: powód
    // 4) Sam Nick#TAG (lub stary nick bez #TAG -> dopisze domyślny region)
    let left = line;
    let right = "Zaimportowano z ręcznej listy ekipy";

    const sepMatch = line.match(/^([^|\-:]+?#[A-Za-z0-9]{2,6})\s*(?:\||-|–|:)\s*(.+)$/);
    if (sepMatch) {
      left = sepMatch[1].trim();
      right = sepMatch[2].trim();
    } else {
      const genericSep = line.split(/\s+(?:\||-|–|:)\s+/);
      if (genericSep.length >= 2) {
        left = genericSep[0].trim();
        right = genericSep.slice(1).join(" - ").trim();
      }
    }

    let gameName = left;
    let tagLine = fallbackTag;
    const hashIdx = left.lastIndexOf("#");
    if (hashIdx > 0 && hashIdx < left.length - 1) {
      gameName = left.slice(0, hashIdx).trim();
      tagLine = left.slice(hashIdx + 1).trim().toUpperCase();
    }

    if (!gameName) continue;

    // Sprawdź czy w prawej części podano jawny tag np. "AFK | wyszedł w 5 min"
    let detectedTag = detectTagFromText(right);
    const explicitParts = right.split("|").map((s) => s.trim());
    if (explicitParts.length >= 2) {
      const candidate = explicitParts[0].toUpperCase() as NoteTag;
      if (candidate in TAG_META) {
        detectedTag = candidate;
        right = explicitParts.slice(1).join(" | ");
      }
    }

    out.push({
      gameName,
      tagLine,
      tag: detectedTag,
      severity: TAG_META[detectedTag].defaultSeverity,
      reason: right || "Zaimportowano z ręcznej listy ekipy",
    });
  }

  return out;
}

export const BulkImportView: React.FC<BulkImportViewProps> = ({
  defaultAuthor,
  defaultRegion,
  lcuConnected,
  onImportEntry,
  onDone,
}) => {
  const [rawText, setRawText] = useState("");
  const [fallbackTag, setFallbackTag] = useState(defaultRegion || "EUNE");
  const [author, setAuthor] = useState(defaultAuthor || "Ekipa");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [completedCount, setCompletedCount] = useState<number | null>(null);

  const preview = useMemo(
    () => parseRawList(rawText, fallbackTag.trim().toUpperCase() || "EUNE"),
    [rawText, fallbackTag]
  );

  const handleRunImport = async () => {
    if (preview.length === 0) return;
    setImporting(true);
    setCompletedCount(null);
    setProgress({ done: 0, total: preview.length });

    let success = 0;
    for (let i = 0; i < preview.length; i++) {
      const item = preview[i];
      let puuid: string | null = null;
      if (lcuConnected) {
        const lookedUp = await lookupRiotId(item.gameName, item.tagLine);
        puuid = lookedUp?.puuid ?? null;
      }

      try {
        await onImportEntry({
          puuid,
          gameName: item.gameName,
          tagLine: item.tagLine,
          region: fallbackTag,
          tag: item.tag,
          severity: item.severity,
          reason: item.reason,
          addedBy: author.trim() || "Ekipa",
          skipDiscord: true, // Nie spamuj Discorda przy imporcie 100 starych nicków!
        });
        success++;
      } catch {
        // Kontynuuj pozostałe rekordy
      }
      setProgress({ done: i + 1, total: preview.length });
    }

    setImporting(false);
    setCompletedCount(success);
    setRawText("");
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl p-5 bg-[#0E1526] border border-slate-800 space-y-4">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <FileUp className="w-5 h-5 text-amber-400" />
              Hurtowy import Waszej dotychczasowej listy
            </h2>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed max-w-2xl">
              Wklej Waszą obecną listę z Notatnika / Discorda / Arkusza (jedna osoba na linię).
              Jeśli odpalisz import na Windowsie przy włączonym kliencie LoL, aplikacja automatycznie dociągnie też{" "}
              <span className="text-amber-300 font-mono-code">PUUID</span> dla każdego konta. Jeśli zrobisz to teraz na sucho — wpisy zapiszą się po{" "}
              <span className="text-slate-200 font-mono-code">Nick#TAG</span>, a stałe PUUID przypnie się samo przy pierwszym spotkaniu gracza!
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Domyślny TAG (gdy w linii brakuje #TAG)
            </label>
            <input
              type="text"
              value={fallbackTag}
              onChange={(e) => setFallbackTag(e.target.value.toUpperCase())}
              placeholder="EUNE"
              className="w-full px-3 py-2 rounded-lg bg-[#070A12] border border-slate-700 text-xs text-white font-mono-code"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Podpis autora importu
            </label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="np. Archiwum Ekipy"
              className="w-full px-3 py-2 rounded-lg bg-[#070A12] border border-slate-700 text-xs text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            Wklej wiersze (np. „YasuoGod#EUNE - 0/12 sprint midem”)
          </label>
          <textarea
            rows={7}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`YasuoGod#EUNE - dodge, robi 0/12 jak nie dostanie ganka\nDiscoNunu#EUNE | TROLL | bierze ghost cleanse w lobby\nRageQuitADC#EUW - afk na fontannie od 6 minuty`}
            className="w-full p-3.5 rounded-xl bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-100 font-mono-code leading-relaxed"
          />
        </div>

        {/* Podgląd rozpoznanych wierszy */}
        {preview.length > 0 && (
          <div className="rounded-xl bg-[#080C16] border border-slate-800 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Rozpoznano {preview.length} graczy do zaimportowania:
              </span>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {preview.slice(0, 25).map((item, idx) => (
                <div
                  key={idx}
                  className="text-xs flex items-center gap-2 py-1 border-b border-slate-800/60 last:border-0"
                >
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                      TAG_META[item.tag].badgeClass
                    }`}
                  >
                    {item.tag}
                  </span>
                  <span className="font-mono-code font-bold text-white">
                    {item.gameName}#{item.tagLine}
                  </span>
                  <span className="text-slate-400 truncate">— {item.reason}</span>
                </div>
              ))}
              {preview.length > 25 && (
                <p className="text-xs text-slate-500 pt-1">
                  ...oraz {preview.length - 25} kolejnych wierszy.
                </p>
              )}
            </div>
          </div>
        )}

        {completedCount !== null && (
          <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 flex items-center justify-between text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>
                Zaimportowano pomyślnie <strong>{completedCount}</strong> wpisów do bazy!
              </span>
            </div>
            <button
              onClick={onDone}
              className="px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 font-bold text-emerald-200"
            >
              Przejdź do Kartoteki →
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          {progress && importing && (
            <span className="text-xs text-amber-300 font-mono-code">
              Importowanie {progress.done} / {progress.total}...
            </span>
          )}
          <button
            onClick={() => void handleRunImport()}
            disabled={importing || preview.length === 0}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold text-xs flex items-center gap-2 shadow-hextech disabled:opacity-40 transition"
          >
            {importing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileUp className="w-4 h-4" />
            )}
            <span>Importuj {preview.length > 0 ? `(${preview.length})` : ""}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
