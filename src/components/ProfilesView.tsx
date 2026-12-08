import React, { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  AccountKind,
  LcuSnapshot,
  SquadData,
  SquadMember,
} from "../types";
import {
  getChampionIconCandidates,
  getChampionName,
  getMemberAvatarCandidates,
  getMemberBannerCandidates,
  ROLE_LABELS,
} from "../lib/champions";
import { formatRank, profileIconUrl, tierStyle } from "../lib/ranks";
import {
  AccountSyncResult,
  hashPin,
  UpdateMemberProfileInput,
} from "../lib/squadService";
import { RankCrest } from "./RankCrest";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";
import { ProfileCustomizerModal } from "./ProfileCustomizerModal";

interface ProfilesViewProps {
  squad: SquadData;
  activeMemberId: string;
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
  onOpenFullProfile?: (memberId: string) => void;
}

const POPULAR_AVATAR_CHAMPS = [
  157, 777, 64, 238, 266, 202, 145, 412, 103, 92, 119, 234,
];

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  squad,
  activeMemberId,
  lcu,
  syncingAll = false,
  onSyncAll,
  onSelectActiveMember,
  onCreateMember,
  onAddAccount,
  onRemoveAccount,
  onUpdateProfile,
  onOpenFullProfile,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    activeMemberId || squad.members[0]?.id || ""
  );
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(
    squad.members.length === 0
  );
  const [newNick, setNewNick] = useState("");
  const [newRole, setNewRole] = useState("MIDDLE");
  const [newAvatarChamp, setNewAvatarChamp] = useState(157);
  const [newPin, setNewPin] = useState("");
  const [creatingMember, setCreatingMember] = useState(false);

  const [riotIdText, setRiotIdText] = useState("");
  const [region, setRegion] = useState(lcu.region || "EUNE");
  const [accountKind, setAccountKind] = useState<AccountKind>("MAIN");
  const [pinConfirm, setPinConfirm] = useState("");
  const [addingAcc, setAddingAcc] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "warn" | "err";
    msg: string;
  } | null>(null);

  const selectedMember =
    squad.members.find((m) => m.id === selectedId) ?? squad.members[0] ?? null;

  const memberAccounts = selectedMember
    ? squad.accounts.filter((a) => a.member_id === selectedMember.id)
    : [];

  const checkPin = (member: SquadMember): boolean => {
    if (!member.pin_hash) return true;
    if (hashPin(pinConfirm) === member.pin_hash) return true;
    setFeedback({
      type: "err",
      msg: `Profil ${member.nickname} wymaga podania PIN-u.`,
    });
    return false;
  };

  const handleCreateMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNick.trim()) return;
    setCreatingMember(true);
    setFeedback(null);
    try {
      const created = await onCreateMember({
        nickname: newNick.trim(),
        roleMain: newRole,
        avatarChampionId: newAvatarChamp,
        pinCode: newPin.trim() || undefined,
      });
      setSelectedId(created.id);
      onSelectActiveMember(created);
      setNewNick("");
      setNewPin("");
      setShowCreateForm(false);
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Błąd tworzenia profilu.",
      });
    } finally {
      setCreatingMember(false);
    }
  };

  const handleAddAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    if (!checkPin(selectedMember)) return;

    const raw = riotIdText.trim();
    const hashIdx = raw.lastIndexOf("#");
    if (hashIdx <= 0 || hashIdx === raw.length - 1) {
      setFeedback({
        type: "err",
        msg: "Podaj pełny format Nick#TAG (np. TwojNick#EUNE).",
      });
      return;
    }

    setAddingAcc(true);
    setFeedback(null);
    try {
      const syncRes = await onAddAccount({
        memberId: selectedMember.id,
        gameName: raw.slice(0, hashIdx).trim(),
        tagLine: raw.slice(hashIdx + 1).trim().toUpperCase(),
        region,
        accountKind,
      });
      setRiotIdText("");
      setAccountKind("SMURF");
      setFeedback(
        syncRes
          ? {
              type: syncRes.ok ? "ok" : "warn",
              msg: `Konto zostało dodane — ${syncRes.detail}`,
            }
          : { type: "ok", msg: "Konto zostało dodane." }
      );
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Błąd dodawania konta.",
      });
    } finally {
      setAddingAcc(false);
    }
  };

  const handleAddLoggedLcuAccount = async () => {
    if (!selectedMember || !lcu.currentSummoner) return;
    if (!checkPin(selectedMember)) return;
    const idx = lcu.currentSummoner.lastIndexOf("#");
    if (idx <= 0) return;

    setAddingAcc(true);
    setFeedback(null);
    try {
      const syncRes = await onAddAccount({
        memberId: selectedMember.id,
        gameName: lcu.currentSummoner.slice(0, idx),
        tagLine: lcu.currentSummoner.slice(idx + 1),
        region: lcu.region || "EUNE",
        accountKind: memberAccounts.length === 0 ? "MAIN" : "SMURF",
        knownPuuid: lcu.currentPuuid,
      });
      setFeedback(
        syncRes
          ? {
              type: syncRes.ok ? "ok" : "warn",
              msg: `Podpięto ${lcu.currentSummoner} — ${syncRes.detail}`,
            }
          : {
              type: "ok",
              msg: `Podpięto konto ${lcu.currentSummoner}.`,
            }
      );
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Konto jest już podpięte.",
      });
    } finally {
      setAddingAcc(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Nagłówek */}
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-white">
            Profile i konta
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Wybierz osobę z Discorda i zarządzaj jej kontami League of Legends.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {onSyncAll && (
            <button
              onClick={onSyncAll}
              disabled={!(lcu.connected && !lcu.isMock) || syncingAll}
              className="btn-secondary-sleek px-3 py-1.5 font-medium text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`}
                strokeWidth={1.5}
              />
              <span>Synchronizuj z LoL</span>
            </button>
          )}
          <button
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="btn-primary-sleek px-3.5 py-1.5 font-medium text-xs inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>{showCreateForm ? "Anuluj" : "Nowy profil"}</span>
          </button>
        </div>
      </div>

      {/* Pigułki wyboru profilu */}
      {squad.members.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          {squad.members.map((m) => {
            const isSelected = selectedMember?.id === m.id;
            const isMe = activeMemberId === m.id;
            const count = squad.accounts.filter((a) => a.member_id === m.id).length;

            return (
              <button
                key={m.id}
                onClick={() => setSelectedId(m.id)}
                className={`relative overflow-hidden px-3 py-2 rounded-xl border text-left transition duration-150 flex items-center gap-2.5 ${
                  isSelected
                    ? "bg-[#18181C] border-indigo-400/45 text-white"
                    : "bg-[#111114] border-white/[0.07] text-zinc-400 hover:bg-[#18181C] hover:text-zinc-200 hover:border-white/[0.13]"
                }`}
              >
                <SmartImg
                  candidates={getMemberBannerCandidates(m)}
                  className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-25 pointer-events-none"
                  hideOnFail
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#111114]/90 via-[#111114]/65 to-transparent pointer-events-none" />
                <SmartImg
                  candidates={getMemberAvatarCandidates(
                    m,
                    squad.accounts.filter((a) => a.member_id === m.id)
                  )}
                  className="relative w-7 h-7 rounded-full border border-white/15 object-cover object-top shrink-0"
                />
                <div className="relative flex items-center gap-1.5">
                  <RoleIcon role={m.role_main} className="w-3 h-3 text-zinc-300" />
                  <span className="font-medium text-xs text-zinc-100">
                    {m.nickname}
                  </span>
                  <span className="text-[11px] text-zinc-400 font-num">
                    ({count})
                  </span>
                  {isMe && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Twój profil" />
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
            Nowy profil członka ekipy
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
                PIN zabezpieczający (opcjonalny)
              </label>
              <input
                type="password"
                maxLength={8}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="Brak"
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

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creatingMember}
              className="btn-primary-sleek px-4 py-2 font-medium text-xs flex items-center gap-1.5"
            >
              {creatingMember && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />}
              <span>Utwórz profil</span>
            </button>
          </div>
        </form>
      )}

      {/* Karta wybranego profilu */}
      {selectedMember && (
        <div className="surface-card overflow-hidden">
          <div className="relative border-b border-white/[0.06] overflow-hidden">
            <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-[#09090B]">
              <SmartImg
                candidates={getMemberBannerCandidates(selectedMember)}
                className="w-full h-full object-cover object-[center_22%]"
                loading="eager"
                hideOnFail
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/45 to-black/15 pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#111114]/70 via-transparent to-transparent pointer-events-none" />
              <button
                type="button"
                onClick={() => setCustomizerOpen(true)}
                className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/[0.12] text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1.5 transition"
              >
                <Sparkles className="w-3 h-3 text-indigo-300" strokeWidth={1.5} />
                <span>
                  {selectedMember.banner_skin_name ||
                    getChampionName(
                      selectedMember.banner_champion_id ||
                        selectedMember.avatar_champion_id
                    )}
                </span>
              </button>
            </div>

            <div className="relative px-5 pb-4 -mt-8 flex items-end justify-between gap-3 flex-wrap">
              <div className="flex items-end gap-3.5">
                <SmartImg
                  candidates={getMemberAvatarCandidates(
                    selectedMember,
                    memberAccounts
                  )}
                  className="w-14 h-14 rounded-xl border border-white/20 ring-2 ring-[#111114] object-cover object-top bg-zinc-900 shrink-0"
                  loading="eager"
                />
                <div className="pb-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-semibold text-white">
                      {selectedMember.nickname}
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-sm border border-white/[0.1] text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1.5">
                      <RoleIcon role={selectedMember.role_main} className="w-3 h-3 text-zinc-300" />
                      {ROLE_LABELS[selectedMember.role_main] || selectedMember.role_main}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5 font-num">
                    {memberAccounts.length} podpiętych kont
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap pb-0.5">
                <button
                  type="button"
                  onClick={() => setCustomizerOpen(true)}
                  className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-300" strokeWidth={1.5} />
                  <span>Banner i awatar</span>
                </button>

                {onOpenFullProfile && (
                  <button
                    onClick={() => onOpenFullProfile(selectedMember.id)}
                    className="btn-primary-sleek px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1"
                  >
                    <span>Otwórz pełny profil</span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                )}

                <button
                  onClick={() => onSelectActiveMember(selectedMember)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition duration-150 ${
                    activeMemberId === selectedMember.id
                      ? "bg-emerald-500/12 border-emerald-400/30 text-emerald-200"
                      : "btn-secondary-sleek"
                  }`}
                >
                  {activeMemberId === selectedMember.id && (
                    <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.5} />
                  )}
                  <span>
                    {activeMemberId === selectedMember.id
                      ? "Twój aktywny profil"
                      : "Ustaw jako mój profil"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-5">

          {/* Konta tego gracza — czysta lista z separatorami (bez card-in-card) */}
          {memberAccounts.length === 0 ? (
            <p className="text-xs text-zinc-500 py-2">
              Brak podpiętych kont League of Legends.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] -mx-2">
              {memberAccounts.map((acc) => {
                const st = tierStyle(acc.solo_tier);
                return (
                  <div
                    key={acc.id}
                    className="px-2 py-3 rounded-lg hover:bg-[#18181C] transition duration-150 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={profileIconUrl(acc.profile_icon_id)}
                        alt=""
                        className="w-9 h-9 rounded-lg border border-white/10 bg-[#09090B] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-xs text-zinc-100 font-num truncate">
                            {acc.game_name}
                            <span className="text-zinc-500">#{acc.tag_line}</span>
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.06] text-[10px] font-medium text-zinc-400 font-num">
                            {acc.account_kind}
                          </span>
                        </div>
                        <div className={`text-xs font-medium mt-0.5 font-num inline-flex items-center gap-1.5 ${st.text}`}>
                          <RankCrest tier={acc.solo_tier} size="sm" />
                          <span>
                            {acc.solo_tier === "UNRANKED" && acc.flex_tier !== "UNRANKED"
                              ? `Flex: ${formatRank(acc.flex_tier, acc.flex_division, acc.flex_lp)}`
                              : formatRank(acc.solo_tier, acc.solo_division, acc.solo_lp)}
                          </span>
                          {acc.summoner_level > 0 && (
                            <span className="text-zinc-600 font-normal">
                              · Lvl {acc.summoner_level}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        if (checkPin(selectedMember)) {
                          void onRemoveAccount(acc.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-zinc-600 hover:text-rose-400 hover:bg-white/[0.04] transition duration-150"
                      title="Odepnij konto"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Dodawanie konta */}
          <form
            onSubmit={handleAddAccountSubmit}
            className="pt-4 border-t border-white/[0.06] space-y-3"
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-medium text-zinc-300">
                Dodaj konto League of Legends
              </span>

              {lcu.connected && lcu.currentSummoner && !lcu.isMock && (
                <button
                  type="button"
                  onClick={() => void handleAddLoggedLcuAccount()}
                  className="btn-secondary-sleek px-2.5 py-1 text-xs font-medium"
                >
                  + Podepnij zalogowane ({lcu.currentSummoner})
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={riotIdText}
                onChange={(e) => setRiotIdText(e.target.value)}
                placeholder="NickGracza#EUNE"
                className="flex-1 px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-white font-num"
              />

              <select
                value={accountKind}
                onChange={(e) => setAccountKind(e.target.value as AccountKind)}
                className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none"
              >
                <option value="MAIN">Główne (MAIN)</option>
                <option value="SMURF">Smurf</option>
                <option value="ALT">Alt</option>
              </select>

              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none"
              >
                <option value="EUNE">EUNE</option>
                <option value="EUW">EUW</option>
              </select>

              <button
                type="submit"
                disabled={addingAcc}
                className="btn-primary-sleek px-4 py-2 font-medium text-xs flex items-center justify-center gap-1.5 shrink-0"
              >
                {addingAcc ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
                <span>Dodaj</span>
              </button>
            </div>

            {selectedMember.pin_hash && (
              <div className="max-w-xs">
                <input
                  type="password"
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value)}
                  placeholder="PIN profilu..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/15 text-xs text-white font-mono-code focus:outline-none"
                />
              </div>
            )}

            {feedback && (
              <p
                className={`text-xs ${
                  feedback.type === "ok"
                    ? "text-emerald-400"
                    : feedback.type === "warn"
                    ? "text-amber-300"
                    : "text-rose-400"
                }`}
              >
                {feedback.msg}
              </p>
            )}
          </form>
          </div>
        </div>
      )}

      {selectedMember && (
        <ProfileCustomizerModal
          isOpen={customizerOpen}
          member={selectedMember}
          memberAccounts={memberAccounts}
          bestTier={
            [...memberAccounts].sort(
              (a, b) => b.solo_lp_total - a.solo_lp_total
            )[0]?.solo_tier || "UNRANKED"
          }
          onClose={() => setCustomizerOpen(false)}
          onSave={onUpdateProfile}
        />
      )}
    </div>
  );
};
