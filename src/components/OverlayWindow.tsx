import React, { useEffect, useState } from "react";
import { AlertOctagon, ExternalLink, RefreshCw, ShieldAlert, X } from "lucide-react";
import { OverlayAlertPayload } from "../types";
import { getChampionIconUrl, TAG_META } from "../lib/champions";
import {
  getOverlayPayload,
  hideAlertOverlay,
  openMainWindow,
  subscribeOverlayAlert,
} from "../lib/tauriBridge";

interface OverlayWindowProps {
  inlinePayload?: OverlayAlertPayload | null;
  onDismissInline?: () => void;
}

export const OverlayWindow: React.FC<OverlayWindowProps> = ({
  inlinePayload,
  onDismissInline,
}) => {
  const [payload, setPayload] = useState<OverlayAlertPayload | null>(
    inlinePayload ?? null
  );

  useEffect(() => {
    if (inlinePayload !== undefined) {
      setPayload(inlinePayload);
      return;
    }

    void getOverlayPayload().then((initial) => {
      if (initial) setPayload(initial);
    });

    let unlisten: (() => void) | undefined;
    void subscribeOverlayAlert((next) => {
      setPayload(next);
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, [inlinePayload]);

  const handleDismiss = () => {
    if (onDismissInline) {
      onDismissInline();
    } else {
      void hideAlertOverlay();
    }
  };

  const handleOpenDetails = () => {
    if (onDismissInline) {
      onDismissInline();
    } else {
      void openMainWindow();
      void hideAlertOverlay();
    }
  };

  if (!payload || payload.matches.length === 0) {
    return null;
  }

  const maxSeverity = Math.max(
    ...payload.matches.flatMap((m) => m.record.notes.map((n) => n.severity)),
    2
  );

  const isCritical = maxSeverity >= 3;

  return (
    <div className="p-2 w-full h-full select-none">
      <div
        className={`rounded-2xl overflow-hidden backdrop-blur-xl border-2 shadow-2xl ${
          isCritical
            ? "bg-[#120810]/95 border-rose-500 shadow-crimson"
            : "bg-[#0D1322]/95 border-amber-400/80 shadow-hextech"
        }`}
      >
        {/* Pasek nagłówka HUD (przeciągalny w Tauri) */}
        <div
          data-tauri-drag-region
          className={`px-4 py-2.5 flex items-center justify-between ${
            isCritical
              ? "bg-gradient-to-r from-rose-600/35 via-rose-900/20 to-transparent border-b border-rose-500/40"
              : "bg-gradient-to-r from-amber-500/25 to-transparent border-b border-amber-500/30"
          }`}
        >
          <div className="flex items-center gap-2 pointer-events-none">
            {isCritical ? (
              <AlertOctagon className="w-5 h-5 text-rose-400 animate-bounce" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-400" />
            )}
            <span className="font-extrabold text-xs tracking-wider uppercase text-white">
              {isCritical
                ? "🚨 DODGE ZALECANY • WYKRYTO INTERA!"
                : "⚠️ OSTRZEŻENIE INT LISTY W LOBBY"}
            </span>
          </div>

          <button
            onClick={handleDismiss}
            className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
            title="Ukryj ostrzeżenie"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Lista dopasowanych graczy */}
        <div className="p-3.5 space-y-2.5 max-h-[245px] overflow-y-auto">
          {payload.matches.map(({ participant, record, renameDetected }) => {
            const note = record.notes[0];
            return (
              <div
                key={record.id}
                className="p-2.5 rounded-xl bg-black/45 border border-white/10 space-y-1.5"
              >
                <div className="flex items-center gap-2.5">
                  <img
                    src={getChampionIconUrl(participant.championId)}
                    alt=""
                    className="w-9 h-9 rounded-lg border border-slate-700 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-sm text-white truncate">
                        {participant.gameName}
                        <span className="text-slate-400 font-mono-code font-normal">
                          #{participant.tagLine}
                        </span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${
                          TAG_META[note.tag].badgeClass
                        }`}
                      >
                        {note.tag}
                      </span>
                    </div>

                    {(renameDetected || record.previous_aliases.length > 0) && (
                      <div className="flex items-center gap-1 text-[11px] text-amber-300 font-mono-code">
                        <RefreshCw className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          Dawniej:{" "}
                          {renameDetected ||
                            record.previous_aliases[
                              record.previous_aliases.length - 1
                            ]}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-xs text-slate-100 leading-snug bg-white/5 px-2.5 py-1.5 rounded-lg border border-white/5">
                  „{note.reason}”
                </p>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    Wpisał: <strong className="text-slate-200">{note.added_by}</strong>
                  </span>
                  <span>Spotkany {record.encounters_count}x</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dolny pasek akcji */}
        <div className="px-3.5 py-2 bg-black/40 border-t border-white/10 flex items-center justify-between">
          <button
            onClick={handleOpenDetails}
            className="text-xs font-bold text-amber-300 hover:text-amber-200 flex items-center gap-1 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Otwórz pełną kartotekę</span>
          </button>
          <button
            onClick={handleDismiss}
            className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition"
          >
            Zrozumiałem
          </button>
        </div>
      </div>
    </div>
  );
};
