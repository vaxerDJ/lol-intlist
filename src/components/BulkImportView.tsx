import React, { useMemo, useState } from "react";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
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
    let left = line;
    let right = "Zaimportowano z ręcznej listy";

    const sepMatch = line.match(
      /^([^|\-:]+?#[A-Za-z0-9]{2,6})\s*(?:\||-|–|:)\s*(.+)$/
    );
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
      reason: right || "Zaimportowano z ręcznej listy",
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
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(
    null
  );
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
          skipDiscord: true,
        });
        success++;
      } catch {
        // Kontynuuj
      }
      setProgress({ done: i + 1, total: preview.length });
    }

    setImporting(false);
    setCompletedCount(success);
    setRawText("");
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-white">
            Import z tekstu
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Wklej dotychczasową listę graczy (jedna osoba w wierszu).
          </p>
        </div>
        <button
          onClick={onDone}
          className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Powrót</span>
        </button>
      </div>

      <div className="surface-card p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-zinc-500 mb-1">
              Domyślny TAG (jeśli brakuje #TAG)
            </label>
            <input
              type="text"
              value={fallbackTag}
              onChange={(e) => setFallbackTag(e.target.value.toUpperCase())}
              placeholder="EUNE"
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-white font-num focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-500 mb-1">
              Autor wpisów
            </label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Ekipa"
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-zinc-500 mb-1.5">
            Lista (np. „Nick#EUNE - powód”)
          </label>
          <textarea
            rows={7}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`YasuoGod#EUNE - dodge, robi 0/12 jak nie dostanie ganka\nDiscoNunu#EUNE | TROLL | ghost cleanse w lobby`}
            className="w-full p-3.5 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100 font-num leading-relaxed"
          />
        </div>

        {preview.length > 0 && (
          <div className="pt-3 border-t border-white/[0.06] space-y-2">
            <span className="text-xs font-medium text-zinc-300">
              Rozpoznano <span className="font-num">{preview.length}</span> wierszy:
            </span>
            <div className="max-h-36 overflow-y-auto divide-y divide-white/[0.05] pr-1">
              {preview.slice(0, 20).map((item, idx) => (
                <div
                  key={idx}
                  className="text-xs flex items-center gap-2 py-1.5"
                >
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold font-num ${
                      TAG_META[item.tag].badgeClass
                    }`}
                  >
                    {item.tag}
                  </span>
                  <span className="font-num text-zinc-100">
                    {item.gameName}
                    <span className="text-zinc-500">#{item.tagLine}</span>
                  </span>
                  <span className="text-zinc-500 truncate">— {item.reason}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {completedCount !== null && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between text-xs text-emerald-300">
            <span className="inline-flex items-center gap-1.5 font-num">
              <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
              Zaimportowano {completedCount} wpisów.
            </span>
            <button onClick={onDone} className="underline font-medium">
              Przejdź do listy
            </button>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          {progress && importing && (
            <span className="text-xs text-zinc-400 font-num">
              {progress.done} / {progress.total}
            </span>
          )}
          <button
            onClick={() => void handleRunImport()}
            disabled={importing || preview.length === 0}
            className="btn-primary-sleek px-4 py-2 font-medium text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />}
            <span className="font-num">
              Importuj {preview.length > 0 ? `(${preview.length})` : ""}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
