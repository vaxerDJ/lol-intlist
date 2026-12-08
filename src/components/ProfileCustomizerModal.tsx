import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Image as ImageIcon,
  Link2,
  Loader2,
  Search,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { RiotAccount, SquadMember } from "../types";
import {
  ChampionOption,
  ChampionSkinOption,
  CURATED_SUMMONER_ICONS,
  fetchAllChampions,
  fetchChampionSkins,
  getChampionIconCandidates,
  getChampionName,
  getProfileIconCandidates,
  getSkinSplashUrl,
  getSkinTileUrl,
  getStaticChampionOptions,
  ROLE_LABELS,
} from "../lib/champions";
import { tierStyle } from "../lib/ranks";
import { hashPin, UpdateMemberProfileInput } from "../lib/squadService";
import { RoleIcon } from "./RoleIcon";
import { SmartImg } from "./SmartImg";

interface ProfileCustomizerModalProps {
  isOpen: boolean;
  member: SquadMember;
  memberAccounts: RiotAccount[];
  bestTier: string;
  onClose: () => void;
  onSave: (input: UpdateMemberProfileInput) => Promise<void>;
}

type CustomizerTab = "banner" | "avatar";
type AvatarSourceMode = "CHAMP_OR_SKIN" | "SUMMONER_ICON" | "CUSTOM_URL";

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY", "FILL"];

export const ProfileCustomizerModal: React.FC<ProfileCustomizerModalProps> = ({
  isOpen,
  member,
  memberAccounts,
  bestTier,
  onClose,
  onSave,
}) => {
  const [tab, setTab] = useState<CustomizerTab>("banner");

  const [nickname, setNickname] = useState(member.nickname);
  const [roleMain, setRoleMain] = useState(member.role_main || "MIDDLE");

  const initialBannerChamp =
    member.banner_champion_id && member.banner_champion_id > 0
      ? member.banner_champion_id
      : member.avatar_champion_id >= 1000
      ? Math.floor(member.avatar_champion_id / 1000)
      : member.avatar_champion_id || 157;

  const [bannerChampId, setBannerChampId] = useState<number>(initialBannerChamp);
  const [bannerSkinId, setBannerSkinId] = useState<number>(
    member.banner_skin_id && member.banner_skin_id >= 1000
      ? member.banner_skin_id
      : initialBannerChamp * 1000
  );
  const [bannerSkinName, setBannerSkinName] = useState<string>(
    member.banner_skin_name || ""
  );

  const [avatarMode, setAvatarMode] = useState<AvatarSourceMode>(() => {
    if (member.avatar_custom_url) return "CUSTOM_URL";
    if (member.avatar_icon_id && member.avatar_icon_id > 0) return "SUMMONER_ICON";
    return "CHAMP_OR_SKIN";
  });
  const [avatarChampOrSkinId, setAvatarChampOrSkinId] = useState<number>(
    member.avatar_champion_id || 157
  );
  const [avatarIconId, setAvatarIconId] = useState<number>(
    member.avatar_icon_id && member.avatar_icon_id > 0
      ? member.avatar_icon_id
      : memberAccounts[0]?.profile_icon_id || 588
  );
  const [avatarCustomUrl, setAvatarCustomUrl] = useState<string>(
    member.avatar_custom_url || ""
  );

  const [champions, setChampions] = useState<ChampionOption[]>(() =>
    getStaticChampionOptions()
  );
  const [champSearch, setChampSearch] = useState("");
  const [avatarChampSearch, setAvatarChampSearch] = useState("");

  const [skins, setSkins] = useState<ChampionSkinOption[]>([]);
  const [loadingSkins, setLoadingSkins] = useState(false);

  const [pinInput, setPinInput] = useState("");
  const [newPinInput, setNewPinInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setPinInput("");
    setNewPinInput("");
    setNickname(member.nickname);
    setRoleMain(member.role_main || "MIDDLE");

    const bChamp =
      member.banner_champion_id && member.banner_champion_id > 0
        ? member.banner_champion_id
        : member.avatar_champion_id >= 1000
        ? Math.floor(member.avatar_champion_id / 1000)
        : member.avatar_champion_id || 157;

    setBannerChampId(bChamp);
    setBannerSkinId(
      member.banner_skin_id &&
        member.banner_skin_id >= 1000 &&
        Math.floor(member.banner_skin_id / 1000) === bChamp
        ? member.banner_skin_id
        : bChamp * 1000
    );
    setBannerSkinName(member.banner_skin_name || "");

    if (member.avatar_custom_url) {
      setAvatarMode("CUSTOM_URL");
    } else if (member.avatar_icon_id && member.avatar_icon_id > 0) {
      setAvatarMode("SUMMONER_ICON");
    } else {
      setAvatarMode("CHAMP_OR_SKIN");
    }
    setAvatarChampOrSkinId(member.avatar_champion_id || bChamp);
    setAvatarIconId(
      member.avatar_icon_id && member.avatar_icon_id > 0
        ? member.avatar_icon_id
        : memberAccounts[0]?.profile_icon_id || 588
    );
    setAvatarCustomUrl(member.avatar_custom_url || "");

    void fetchAllChampions().then(setChampions);
  }, [isOpen, member, memberAccounts]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingSkins(true);
    void fetchChampionSkins(bannerChampId).then((loaded) => {
      if (cancelled) return;
      setSkins(loaded);
      setLoadingSkins(false);

      const matching = loaded.find((s) => s.id === bannerSkinId);
      if (matching) {
        setBannerSkinName(matching.isBase ? "" : matching.name);
      } else if (loaded[0]) {
        setBannerSkinId(loaded[0].id);
        setBannerSkinName("");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, bannerChampId]);

  const filteredChampions = useMemo(() => {
    const q = champSearch.trim().toLowerCase();
    if (!q) return champions;
    return champions.filter((c) => c.name.toLowerCase().includes(q));
  }, [champions, champSearch]);

  const filteredAvatarChampions = useMemo(() => {
    const q = avatarChampSearch.trim().toLowerCase();
    if (!q) return champions.slice(0, 48);
    return champions.filter((c) => c.name.toLowerCase().includes(q));
  }, [champions, avatarChampSearch]);

  const activeSkinObj = useMemo(
    () => skins.find((s) => s.id === bannerSkinId) ?? null,
    [skins, bannerSkinId]
  );

  const previewBannerCandidates = useMemo(
    () =>
      [
        ...new Set([
          activeSkinObj?.splashUrl ?? "",
          getSkinSplashUrl(bannerChampId, bannerSkinId),
          getSkinSplashUrl(bannerChampId, bannerChampId * 1000),
        ]),
      ].filter(Boolean),
    [activeSkinObj, bannerChampId, bannerSkinId]
  );

  const previewAvatarCandidates = useMemo(() => {
    const list: string[] = [];
    if (avatarMode === "CUSTOM_URL" && /^https?:\/\//i.test(avatarCustomUrl.trim())) {
      list.push(avatarCustomUrl.trim());
    }
    if (avatarMode === "SUMMONER_ICON" && avatarIconId > 0) {
      list.push(...getProfileIconCandidates(avatarIconId));
    }
    if (
      avatarMode === "CHAMP_OR_SKIN" &&
      avatarChampOrSkinId === bannerSkinId &&
      activeSkinObj?.tileUrl
    ) {
      list.push(activeSkinObj.tileUrl);
    }
    list.push(...getChampionIconCandidates(avatarChampOrSkinId));
    return [...new Set(list.filter(Boolean))];
  }, [
    avatarMode,
    avatarCustomUrl,
    avatarIconId,
    avatarChampOrSkinId,
    bannerSkinId,
    activeSkinObj,
  ]);

  const st = tierStyle(bestTier);

  if (!isOpen) return null;

  const handleSelectBannerChampion = (champId: number) => {
    setBannerChampId(champId);
    setBannerSkinId(champId * 1000);
    setBannerSkinName("");
  };

  const handleSelectSkin = (skin: ChampionSkinOption) => {
    setBannerSkinId(skin.id);
    setBannerSkinName(skin.isBase ? "" : skin.name);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (member.pin_hash && hashPin(pinInput) !== member.pin_hash) {
      setErrorMsg("Nieprawidłowy PIN zabezpieczający tego profilu.");
      return;
    }

    if (!nickname.trim()) {
      setErrorMsg("Podaj nick profilu.");
      return;
    }

    if (
      avatarMode === "CUSTOM_URL" &&
      (!avatarCustomUrl.trim() || !/^https?:\/\//i.test(avatarCustomUrl.trim()))
    ) {
      setErrorMsg("Podaj pełny link https:// do obrazka awatara.");
      return;
    }

    if (!member.pin_hash && newPinInput.trim() && newPinInput.trim().length < 4) {
      setErrorMsg("PIN musi mieć co najmniej 4 znaki.");
      return;
    }

    setSaving(true);
    try {
      await onSave({
        memberId: member.id,
        nickname: nickname.trim(),
        roleMain,
        avatarChampionId:
          avatarMode === "CHAMP_OR_SKIN"
            ? avatarChampOrSkinId
            : member.avatar_champion_id || bannerChampId,
        avatarIconId: avatarMode === "SUMMONER_ICON" ? avatarIconId : null,
        avatarCustomUrl:
          avatarMode === "CUSTOM_URL" ? avatarCustomUrl.trim() : null,
        avatarTileUrl:
          avatarMode === "CHAMP_OR_SKIN" && avatarChampOrSkinId === bannerSkinId
            ? activeSkinObj?.tileUrl ?? getSkinTileUrl(bannerChampId, bannerSkinId)
            : null,
        bannerChampionId: bannerChampId,
        bannerSkinId,
        bannerSkinName: bannerSkinName.trim() || null,
        bannerSplashUrl:
          activeSkinObj?.splashUrl ?? getSkinSplashUrl(bannerChampId, bannerSkinId),
        newPinCode:
          !member.pin_hash && newPinInput.trim().length >= 4
            ? newPinInput.trim()
            : undefined,
      });
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Nie udało się zapisać profilu."
      );
    } finally {
      setSaving(false);
    }
  };

  const connectedAccountIcons = memberAccounts.filter(
    (a) => a.profile_icon_id > 0
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-xl bg-[#111114] border border-white/[0.11] overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Górny pasek modala */}
        <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-300" strokeWidth={1.5} />
            <h2 className="text-sm font-semibold text-zinc-100">
              Personalizacja profilu — {member.nickname}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] transition duration-150"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Podgląd na żywo (Live Banner + Avatar Preview) */}
        <div className="px-5 pt-4 shrink-0">
          <div
            style={{
              backgroundImage: `radial-gradient(110% 120% at 95% 0%, ${st.ambientHex} 0%, rgba(17,17,20,0) 68%)`,
            }}
            className="relative rounded-xl border border-white/[0.08] bg-[#09090B] overflow-hidden h-32 flex items-center px-5"
          >
            <SmartImg
              candidates={previewBannerCandidates}
              className="absolute inset-0 w-full h-full object-cover object-[center_22%] opacity-75 pointer-events-none"
              loading="eager"
              hideOnFail
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/90 via-[#09090B]/45 to-transparent pointer-events-none" />

            <div className="relative flex items-center gap-3.5 min-w-0">
              <SmartImg
                candidates={previewAvatarCandidates}
                className="w-14 h-14 rounded-xl ring-1 ring-white/25 object-cover object-top bg-[#111114] shrink-0"
                loading="eager"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-white truncate">
                    {nickname || member.nickname}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/50 backdrop-blur-sm border border-white/[0.1] text-[11px] font-medium text-zinc-200">
                    <RoleIcon role={roleMain} className="w-3 h-3 text-zinc-300" />
                    {ROLE_LABELS[roleMain] || roleMain}
                  </span>
                </div>
                <div className="text-[11px] text-zinc-400 mt-1 truncate">
                  Banner:{" "}
                  <span className="text-zinc-200 font-medium">
                    {bannerSkinName || getChampionName(bannerChampId)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Zakładki edytora */}
        <div className="px-5 pt-3.5 shrink-0 flex items-center gap-2 border-b border-white/[0.06] pb-3">
          <button
            type="button"
            onClick={() => setTab("banner")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition duration-150 ${
              tab === "banner"
                ? "bg-[#18181C] border-indigo-400/35 text-zinc-100"
                : "bg-transparent border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]"
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Banner</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("avatar")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition duration-150 ${
              tab === "avatar"
                ? "bg-[#18181C] border-indigo-400/35 text-zinc-100"
                : "bg-transparent border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]"
            }`}
          >
            <User className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Profil i awatar</span>
          </button>
        </div>

        {/* Zawartość zakładek */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 flex flex-col justify-between overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {tab === "banner" ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Kolumna wyboru postaci (5/12) */}
                <div className="md:col-span-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-zinc-400">
                      Wybierz postać ({champions.length})
                    </label>
                    <span className="text-[11px] text-indigo-300 font-medium">
                      {getChampionName(bannerChampId)}
                    </span>
                  </div>

                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2"
                      strokeWidth={1.5}
                    />
                    <input
                      type="text"
                      value={champSearch}
                      onChange={(e) => setChampSearch(e.target.value)}
                      placeholder="Szukaj postaci (np. Yasuo, Ahri, Jhin)..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100"
                    />
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-4 gap-1.5 max-h-64 overflow-y-auto pr-1">
                    {filteredChampions.map((c) => {
                      const active = c.id === bannerChampId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectBannerChampion(c.id)}
                          className={`p-1.5 rounded-lg border text-center flex flex-col items-center gap-1 transition duration-150 ${
                            active
                              ? "bg-indigo-500/15 border-indigo-400/45 text-white"
                              : "bg-[#09090B] border-white/[0.05] text-zinc-400 hover:bg-[#18181C] hover:text-zinc-200"
                          }`}
                        >
                          <SmartImg
                            candidates={getChampionIconCandidates(c.id)}
                            className="w-9 h-9 rounded-md object-cover"
                          />
                          <span className="text-[10px] leading-tight truncate w-full">
                            {c.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Kolumna wyboru konkretnego skina tej postaci (7/12) */}
                <div className="md:col-span-7 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-zinc-400">
                      Wybierz skina na banner{" "}
                      <span className="font-num text-zinc-500">
                        ({skins.length})
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        setAvatarMode("CHAMP_OR_SKIN");
                        setAvatarChampOrSkinId(bannerSkinId);
                      }}
                      className="text-[11px] text-indigo-300 hover:text-indigo-200 font-medium inline-flex items-center gap-1 transition"
                    >
                      {avatarMode === "CHAMP_OR_SKIN" &&
                      avatarChampOrSkinId === bannerSkinId ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" strokeWidth={1.5} />
                          <span className="text-emerald-300">
                            Ustawiono też na awatar
                          </span>
                        </>
                      ) : (
                        <span>Ustaw ten skin też jako awatar</span>
                      )}
                    </button>
                  </div>

                  {loadingSkins ? (
                    <div className="h-64 rounded-lg bg-[#09090B] border border-white/[0.06] flex items-center justify-center gap-2 text-xs text-zinc-400">
                      <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                      <span>Pobieranie skórek {getChampionName(bannerChampId)}...</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                      {skins.map((skin) => {
                        const selected = skin.id === bannerSkinId;
                        return (
                          <button
                            key={skin.id}
                            type="button"
                            onClick={() => handleSelectSkin(skin)}
                            className={`group relative rounded-lg overflow-hidden border text-left transition duration-150 ${
                              selected
                                ? "border-indigo-400 ring-1 ring-indigo-400/40 bg-[#18181C]"
                                : "border-white/[0.07] bg-[#09090B] hover:border-white/[0.18]"
                            }`}
                          >
                            <div className="aspect-[16/10] w-full overflow-hidden bg-zinc-900 relative">
                              <SmartImg
                                candidates={[
                                  getSkinSplashUrl(skin.championId, skin.id),
                                  skin.splashUrl,
                                  getSkinTileUrl(skin.championId, skin.id),
                                  skin.tileUrl,
                                ]}
                                alt={skin.name}
                                className="w-full h-full object-cover object-[center_20%] group-hover:scale-105 transition-transform duration-200"
                              />
                              {selected && (
                                <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-indigo-500 text-white flex items-center justify-center">
                                  <Check className="w-3 h-3" strokeWidth={2} />
                                </span>
                              )}
                            </div>
                            <div className="px-2 py-1.5 text-[11px] font-medium text-zinc-200 truncate">
                              {skin.name}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Nick + Główna Rola */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Nick
                    </label>
                    <input
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Główna rola
                    </label>
                    <div className="grid grid-cols-6 gap-1.5">
                      {ROLES.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRoleMain(r)}
                          className={`py-2 px-1 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 transition duration-150 ${
                            roleMain === r
                              ? "bg-indigo-500/15 border-indigo-400/40 text-indigo-200"
                              : "bg-[#09090B] border-white/[0.07] text-zinc-400 hover:bg-[#18181C]"
                          }`}
                        >
                          <RoleIcon role={r} className="w-3 h-3" />
                          <span>{ROLE_LABELS[r] || r}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Wybór źródła awatara */}
                <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-[11px] font-medium text-zinc-400">
                      Awatar
                    </label>
                    <div className="inline-flex p-0.5 rounded-lg bg-[#09090B] border border-white/[0.07] text-xs">
                      <button
                        type="button"
                        onClick={() => setAvatarMode("CHAMP_OR_SKIN")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                          avatarMode === "CHAMP_OR_SKIN"
                            ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                            : "text-zinc-500 hover:text-zinc-300"
                        }`}
                      >
                        Postać / Skin
                      </button>
                      <button
                        type="button"
                        onClick={() => setAvatarMode("SUMMONER_ICON")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                          avatarMode === "SUMMONER_ICON"
                            ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                            : "text-zinc-500 hover:text-zinc-300"
                        }`}
                      >
                        Ikona z LoL-a
                      </button>
                      <button
                        type="button"
                        onClick={() => setAvatarMode("CUSTOM_URL")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition ${
                          avatarMode === "CUSTOM_URL"
                            ? "bg-[#18181C] text-zinc-100 border border-white/[0.08]"
                            : "text-zinc-500 hover:text-zinc-300"
                        }`}
                      >
                        Własny URL
                      </button>
                    </div>
                  </div>

                  {avatarMode === "CHAMP_OR_SKIN" && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setAvatarChampOrSkinId(bannerSkinId)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition ${
                            avatarChampOrSkinId === bannerSkinId
                              ? "bg-indigo-500/15 border-indigo-400/40 text-indigo-200"
                              : "btn-secondary-sleek"
                          }`}
                        >
                          <SmartImg
                            candidates={[
                              activeSkinObj?.tileUrl ?? "",
                              getSkinTileUrl(bannerChampId, bannerSkinId),
                              ...getChampionIconCandidates(bannerChampId),
                            ].filter(Boolean)}
                            className="w-5 h-5 rounded object-cover object-top"
                          />
                          <span>
                            Portret aktualnego skina z banera (
                            {bannerSkinName || getChampionName(bannerChampId)})
                          </span>
                        </button>

                        <input
                          type="text"
                          value={avatarChampSearch}
                          onChange={(e) => setAvatarChampSearch(e.target.value)}
                          placeholder="Szukaj innej postaci na awatar..."
                          className="px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100 w-60"
                        />
                      </div>

                      <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5 max-h-40 overflow-y-auto pr-1">
                        {filteredAvatarChampions.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setAvatarChampOrSkinId(c.id)}
                            title={c.name}
                            className={`p-0.5 rounded-lg border transition ${
                              avatarChampOrSkinId === c.id
                                ? "border-indigo-400 ring-1 ring-indigo-400/40 opacity-100"
                                : "border-transparent opacity-65 hover:opacity-100"
                            }`}
                          >
                            <SmartImg
                              candidates={getChampionIconCandidates(c.id)}
                              alt={c.name}
                              className="w-full aspect-square rounded-md object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {avatarMode === "SUMMONER_ICON" && (
                    <div className="space-y-3">
                      {connectedAccountIcons.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] text-zinc-500">
                            Z podpiętych kont:
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {connectedAccountIcons.map((acc) => (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => setAvatarIconId(acc.profile_icon_id)}
                                className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-2 transition ${
                                  avatarIconId === acc.profile_icon_id
                                    ? "bg-indigo-500/15 border-indigo-400/40 text-zinc-100"
                                    : "bg-[#09090B] border-white/[0.07] text-zinc-300 hover:bg-[#18181C]"
                                }`}
                              >
                                <SmartImg
                                  candidates={getProfileIconCandidates(acc.profile_icon_id)}
                                  className="w-6 h-6 rounded-md object-cover"
                                />
                                <span className="font-num">
                                  {acc.game_name}#{acc.tag_line}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-zinc-500">
                            Ikona przywoływacza / ID:
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={9999}
                            value={avatarIconId}
                            onChange={(e) =>
                              setAvatarIconId(Math.max(1, Number(e.target.value) || 29))
                            }
                            className="w-24 px-2.5 py-1 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs font-num text-zinc-100 focus:outline-none focus:border-indigo-400/40"
                          />
                        </div>

                        <div className="grid grid-cols-10 gap-1.5">
                          {CURATED_SUMMONER_ICONS.map((iconId) => (
                            <button
                              key={iconId}
                              type="button"
                              onClick={() => setAvatarIconId(iconId)}
                              title={`Ikona #${iconId}`}
                              className={`p-0.5 rounded-lg border transition ${
                                avatarIconId === iconId
                                  ? "border-indigo-400 ring-1 ring-indigo-400/40"
                                  : "border-transparent opacity-70 hover:opacity-100"
                              }`}
                            >
                              <SmartImg
                                candidates={getProfileIconCandidates(iconId)}
                                loading="lazy"
                                className="w-full aspect-square rounded-md object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {avatarMode === "CUSTOM_URL" && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] text-zinc-500">
                        Link do obrazka (URL)
                      </label>
                      <div className="relative">
                        <Link2
                          className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2"
                          strokeWidth={1.5}
                        />
                        <input
                          type="url"
                          value={avatarCustomUrl}
                          onChange={(e) => setAvatarCustomUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-zinc-100 font-num"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {!member.pin_hash && tab === "avatar" && (
              <div className="pt-2 border-t border-white/[0.06] max-w-xs">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Ustaw PIN zabezpieczający (min. 4 znaki)
                </label>
                <input
                  type="password"
                  minLength={4}
                  maxLength={12}
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value)}
                  placeholder="np. 1234"
                  className="w-full px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-100 font-num focus:outline-none"
                />
              </div>
            )}

            {member.pin_hash && (
              <div className="pt-2 border-t border-white/[0.06] max-w-xs">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  PIN zabezpieczający profil
                </label>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Wpisz PIN..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-100 font-num focus:outline-none"
                />
              </div>
            )}

            {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
          </div>

          {/* Dolny pasek zapisu */}
          <div className="px-5 py-3.5 border-t border-white/[0.07] bg-[#0D0D10] flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary-sleek px-3.5 py-1.5 text-xs font-medium"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-sleek px-4 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {saving && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              )}
              <span>Zapisz</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
