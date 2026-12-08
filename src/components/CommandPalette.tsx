import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Plus, Search, ShieldAlert, X } from "lucide-react";
import { SquadData, TrackedPlayer } from "../types";
import { getMemberAvatarCandidates, TAG_META } from "../lib/champions";
import { formatRank, tierStyle } from "../lib/ranks";
import { RankCrest } from "./RankCrest";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";

interface CommandPaletteProps {
  isOpen: boolean;
  squad: SquadData;
  intListPlayers: TrackedPlayer[];
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
  onOpenIntList: () => void;
  onQuickAddNote: (riotIdPrefill?: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  squad,
  intListPlayers,
  onClose,
  onSelectMember,
  onOpenIntList,
  onQuickAddNote,
}) => {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (isOpen) setQuery("");
  }, [isOpen]);

  const q = query.trim().toLowerCase();

  const matchingMembers = useMemo(() => {
    return squad.members
      .map((m) => {
        const accs = squad.accounts
          .filter((a) => a.member_id === m.id)
          .sort((a, b) => b.solo_lp_total - a.solo_lp_total);
        return { member: m, accounts: accs, best: accs[0] ?? null };
      })
      .filter(({ member, accounts }) => {
        if (!q) return true;
        if (member.nickname.toLowerCase().includes(q)) return true;
        return accounts.some((a) =>
          `${a.game_name}#${a.tag_line}`.toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [squad, q]);

  const matchingIntPlayers = useMemo(() => {
    if (!q) return intListPlayers.slice(0, 3);
    return intListPlayers
      .filter((p) => {
        const full = `${p.game_name}#${p.tag_line}`.toLowerCase();
        return (
          full.includes(q) ||
          p.previous_aliases.some((al) => al.toLowerCase().includes(q)) ||
          p.notes.some((n) => n.reason.toLowerCase().includes(q))
        );
      })
      .slice(0, 5);
  }, [intListPlayers, q]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#111114] border border-white/[0.12] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/[0.07] flex items-center gap-3">
          <Search className="w-4 h-4 text-zinc-500 shrink-0" strokeWidth={1.5} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj profilu kolegi, smurfa lub gracza na Int liście..."
            className="flex-1 bg-transparent text-[13px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            autoFocus
          />
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-[#18181C] transition-colors duration-150"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {matchingMembers.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Profile ekipy
              </div>
              <div className="space-y-0.5">
                {matchingMembers.map(({ member, accounts, best }) => (
                  <button
                    key={member.id}
                    onClick={() => {
                      onSelectMember(member.id);
                      onClose();
                    }}
                    className="group w-full px-2.5 py-2 rounded-lg hover:bg-[#18181C] flex items-center justify-between text-left transition-colors duration-150 ease-out"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SmartImg
                        candidates={getMemberAvatarCandidates(member, accounts)}
                        className="w-7 h-7 rounded-lg ring-1 ring-white/10 object-cover object-top shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-100 flex items-center gap-1.5">
                          <RoleIcon role={member.role_main} className="w-3 h-3 text-zinc-400" />
                          <span>{member.nickname}</span>
                          <span className="text-zinc-500 font-num text-[11px]">
                            ({accounts.length})
                          </span>
                        </div>
                        {accounts.length > 0 && (
                          <div className="text-[11px] text-zinc-500 font-mono-code truncate">
                            {accounts
                              .map((a) => `${a.game_name}#${a.tag_line}`)
                              .join(" · ")}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {best && (
                        <div className="flex items-center gap-1.5">
                          <RankCrest tier={best.solo_tier} size="sm" />
                          <span
                            className={`text-xs font-num font-medium ${
                              tierStyle(best.solo_tier).text
                            }`}
                          >
                            {formatRank(
                              best.solo_tier,
                              best.solo_division,
                              best.solo_lp
                            )}
                          </span>
                        </div>
                      )}
                      <ArrowRight
                        className="w-3.5 h-3.5 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity duration-150"
                        strokeWidth={1.5}
                      />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {matchingIntPlayers.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                Int lista
              </div>
              <div className="space-y-0.5">
                {matchingIntPlayers.map((p) => {
                  const top = p.notes[0];
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        onOpenIntList();
                        onClose();
                      }}
                      className="w-full px-2.5 py-2 rounded-lg hover:bg-[#18181C] flex items-center justify-between text-left transition-colors duration-150 ease-out"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldAlert
                          className="w-3.5 h-3.5 text-rose-400 shrink-0"
                          strokeWidth={1.5}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-100 font-mono-code truncate">
                            {p.game_name}#{p.tag_line}
                          </div>
                          {top && (
                            <div className="text-[11px] text-zinc-500 truncate">
                              „{top.reason}” — {top.added_by}
                            </div>
                          )}
                        </div>
                      </div>
                      {top && (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono-code font-medium shrink-0 ${
                            TAG_META[top.tag].badgeClass
                          }`}
                        >
                          {top.tag}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-1 border-t border-white/[0.06]">
            <button
              onClick={() => {
                onQuickAddNote(query.includes("#") ? query : undefined);
                onClose();
              }}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-[#18181C] flex items-center gap-2 text-xs font-medium text-indigo-300 transition-colors duration-150 ease-out"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>
                Dodaj notatkę na Int listę{" "}
                {query.includes("#") ? `dla „${query}”` : ""}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
