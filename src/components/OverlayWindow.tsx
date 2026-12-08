import React, { useEffect, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { OverlayAlertPayload } from "../types";
import { getChampionIconCandidates, TAG_META } from "../lib/champions";
import {
  getOverlayPayload,
  hideAlertOverlay,
  openMainWindow,
  subscribeOverlayAlert,
} from "../lib/tauriBridge";
import { BrandLogo } from "./BrandLogo";
import { SmartImg } from "./SmartImg";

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
        className={`rounded-xl overflow-hidden bg-[#111114]/95 backdrop-blur-xl border ${
          isCritical
            ? "border-rose-500/40 border-l-2 border-l-rose-500"
            : "border-white/[0.10] border-l-2 border-l-indigo-400"
        }`}
      >
        <div
          data-tauri-drag-region
          className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between"
        >
          <div className="flex items-center gap-2 pointer-events-none">
            <BrandLogo className="w-4 h-4" />
            <span
              className={`font-semibold text-xs ${
                isCritical ? "text-rose-300" : "text-zinc-100"
              }`}
            >
              {isCritical ? "Zalecany dodge w lobby" : "Notatka o graczu w lobby"}
            </span>
          </div>

          <button
            onClick={handleDismiss}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06] transition duration-150"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="px-3.5 divide-y divide-white/[0.06] max-h-[245px] overflow-y-auto">
          {payload.matches.map(({ participant, record, renameDetected }) => {
            const note = record.notes[0];
            return (
              <div
                key={record.id}
                className="py-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SmartImg
                      candidates={getChampionIconCandidates(
                        participant.championId
                      )}
                      className="w-7 h-7 rounded-md border border-white/10 object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-xs text-zinc-100 truncate font-num">
                        {participant.gameName}
                        <span className="text-zinc-500 font-normal">#{participant.tagLine}</span>
                      </div>
                      {(renameDetected || record.previous_aliases.length > 0) && (
                        <div className="text-[10px] text-zinc-500 font-num truncate">
                          dawniej:{" "}
                          {renameDetected ||
                            record.previous_aliases[
                              record.previous_aliases.length - 1
                            ]}
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold font-num shrink-0 ${
                      TAG_META[note.tag].badgeClass
                    }`}
                  >
                    {note.tag}
                  </span>
                </div>

                <p className="text-xs text-zinc-200 leading-snug">
                  „{note.reason}”
                </p>

                <div className="flex items-center justify-between text-[10px] text-zinc-500 font-num">
                  <span>Dodał {note.added_by}</span>
                  <span>Spotkany {record.encounters_count}×</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-3.5 py-2 border-t border-white/[0.06] flex items-center justify-between">
          <button
            onClick={handleOpenDetails}
            className="text-xs font-medium text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1 transition duration-150"
          >
            <span>Otwórz aplikację</span>
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={handleDismiss}
            className="btn-secondary-sleek px-3 py-1 text-xs font-medium"
          >
            Ukryj
          </button>
        </div>
      </div>
    </div>
  );
};
