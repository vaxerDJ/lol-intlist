import React, { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import {
  AccountKind,
  LcuSnapshot,
  SquadData,
  SquadMember,
  TrackedPlayer,
} from "../types";
import {
  getChampionIconCandidates,
  getChampionName,
  getMemberAvatarCandidates,
  getMemberBannerCandidates,
  ROLE_LABELS,
} from "../lib/champions";
import {
  AccountSyncResult,
  UpdateMemberProfileInput,
} from "../lib/squadService";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";
import { MemberProfileView } from "./MemberProfileView";

interface ProfilesViewProps {
  squad: SquadData;
  intListPlayers: TrackedPlayer[];
  activeMemberId: string;
  hasActiveMember?: boolean;
  lcu: LcuSnapshot;
  syncingAll?: boolean;
  onSyncAll?: () => void;
  onSelectActiveMember: (member: SquadMember) => void;
  onCreateMember: (input: {
    nickname: string;
    roleMain: string;
    avatarChampionId: number;
    pinCode?: string;
  }) => Promise<SquadMember>;
  onAddAccount: (input: {
    memberId: string;
    gameName: string;
    tagLine: string;
    region: string;
    accountKind: AccountKind;
    knownPuuid?: string | null;
  }) => Promise<AccountSyncResult | null>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  onUpdateProfile: (input: UpdateMemberProfileInput) => Promise<void>;
  snipeTargetMemberId?: string | null;
  onToggleSnipe?: (member: SquadMember) => void;
}

const POPULAR_AVATAR_CHAMPS = [
  157, 777, 64, 238, 266, 202, 145, 412, 103, 92, 119, 234,
];

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  squad,
  intListPlayers,
  activeMemberId,
  hasActiveMember = false,
  lcu,
  syncingAll = false,
  onSyncAll,
  onSelectActiveMember,
  onCreateMember,
  onAddAccount,
  onRemoveAccount,
  onUpdateProfile,
  snipeTargetMemberId,
  onToggleSnipe,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    activeMemberId || squad.members[0]?.id || ""
  );

  const [showCreateForm, setShowCreateForm] = useState(
    squad.members.length === 0
  );
  const [newNick, setNewNick] = useState("");
  const [newRole, setNewRole] = useState("MIDDLE");
  const [newAvatarChamp, setNewAvatarChamp] = useState(157);
  const [newPin, setNewPin] = useState("");
  const [creatingMember, setCreatingMember] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const selectedMember =
    squad.members.find((m) => m.id === selectedId) ?? squad.members[0] ?? null;

  useEffect(() => {
    if (squad.members.length === 0) return;
    if (!selectedId || !squad.members.some((m) => m.id === selectedId)) {
      const fallback =
        (activeMemberId && squad.members.some((m) => m.id === activeMemberId)
          ? activeMemberId
          : squad.members[0]?.id) ?? "";
      if (fallback) setSelectedId(fallback);
    }
  }, [squad.members, activeMemberId, selectedId]);

  const handleCreateMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNick.trim()) return;
    if (newPin.trim().length < 4) {
      setCreateError("Ustaw PIN (min. 4 znaki).");
      return;
    }
    setCreatingMember(true);
    setCreateError(null);
    try {
      const created = await onCreateMember({
        nickname: newNick.trim(),
        roleMain: newRole,
        avatarChampionId: newAvatarChamp,
        pinCode: newPin.trim(),
      });
      setSelectedId(created.id);
      onSelectActiveMember(created);
      setNewNick("");
      setNewPin("");
      setShowCreateForm(false);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Błąd tworzenia profilu."
      );
    } finally {
      setCreatingMember(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Nagłówek + przycisk Nowy profil */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <h1 className="text-lg font-semibold tracking-tight text-white">
          Profile
        </h1>

        <button
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="btn-primary-sleek px-3.5 py-1.5 font-medium text-xs inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>{showCreateForm ? "Anuluj" : "Nowy profil"}</span>
        </button>
      </div>

      {/* Pasek wyboru członka ekipy z mini-banerami */}
      {squad.members.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {squad.members.map((m) => {
            const isSelected = selectedMember?.id === m.id;
            const isMe = activeMemberId === m.id;
            const memberAccs = squad.accounts.filter((a) => a.member_id === m.id);

            return (
              <button
                key={m.id}
                onClick={() => setSelectedId(m.id)}
                className={`relative overflow-hidden px-3.5 py-2 rounded-xl border text-left transition-all duration-150 flex items-center gap-2.5 ${
                  isSelected
                    ? "bg-[#181822] border-indigo-400/55 text-white shadow-[0_0_20px_-6px_rgba(99,102,241,0.45)]"
                    : "bg-[#111116]/90 border-white/[0.08] text-zinc-400 hover:bg-[#181820] hover:text-zinc-200 hover:border-white/[0.16]"
                }`}
              >
                <SmartImg
                  candidates={getMemberBannerCandidates(m)}
                  className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-30 pointer-events-none"
                  hideOnFail
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0D0D13]/92 via-[#0D0D13]/68 to-transparent pointer-events-none" />
                <SmartImg
                  candidates={getMemberAvatarCandidates(m, memberAccs)}
                  className={`relative w-7 h-7 rounded-full border ${
                    isSelected ? "border-indigo-300/60" : "border-white/20"
                  } object-cover object-top shrink-0`}
                />
                <div className="relative flex items-center gap-1.5">
                  <RoleIcon role={m.role_main} className="w-3 h-3 text-zinc-300" />
                  <span className="font-medium text-xs text-zinc-100">
                    {m.nickname}
                  </span>
                  <span className="text-[11px] text-zinc-400 font-num">
                    ({memberAccs.length})
                  </span>
                  {isMe && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
                      title="Twój profil"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Formularz nowego profilu */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateMemberSubmit}
          className="surface-card p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-zinc-100">
            Nowy profil
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                Nick na Discordzie
              </label>
              <input
                type="text"
                value={newNick}
                onChange={(e) => setNewNick(e.target.value)}
                placeholder="np. Vaxer"
                className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/10 focus:border-white/30 focus:outline-none text-xs text-white"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                Główna rola
              </label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/10 text-xs text-white focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r] || r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                PIN profilu (min. 4 znaki)
              </label>
              <input
                type="password"
                minLength={4}
                maxLength={12}
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="np. 1234"
                className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/10 text-xs text-white font-mono-code focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-500 mb-1.5">
              Ikona profilu
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {POPULAR_AVATAR_CHAMPS.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setNewAvatarChamp(cid)}
                  className={`p-0.5 rounded-lg border transition duration-150 ${
                    newAvatarChamp === cid
                      ? "border-indigo-400 opacity-100 ring-1 ring-indigo-400/30"
                      : "border-transparent opacity-50 hover:opacity-90"
                  }`}
                  title={getChampionName(cid)}
                >
                  <SmartImg
                    candidates={getChampionIconCandidates(cid)}
                    className="w-8 h-8 rounded-md object-cover"
                  />
                </button>
              ))}
            </div>
          </div>

          {createError && (
            <p className="text-xs text-rose-400">{createError}</p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creatingMember}
              className="btn-primary-sleek px-4 py-2 font-medium text-xs flex items-center gap-1.5"
            >
              {creatingMember && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              )}
              <span>Utwórz profil</span>
            </button>
          </div>
        </form>
      )}

      {/* Jednolity pełny widok profilu (identyczny jak po kliknięciu siebie lub kolegi) */}
      {selectedMember && (
        <MemberProfileView
          key={selectedMember.id}
          member={selectedMember}
          squad={squad}
          intListPlayers={intListPlayers}
          isActiveMe={activeMemberId === selectedMember.id}
          hasActiveMember={hasActiveMember}
          lcu={lcu}
          syncingAll={syncingAll}
          onSyncAll={onSyncAll}
          onSelectMemberById={(id) => setSelectedId(id)}
          onSetAsMe={onSelectActiveMember}
          onAddAccount={onAddAccount}
          onRemoveAccount={onRemoveAccount}
          onUpdateProfile={onUpdateProfile}
          isSnipingMember={snipeTargetMemberId === selectedMember.id}
          onToggleSnipe={onToggleSnipe}
        />
      )}
    </div>
  );
};
