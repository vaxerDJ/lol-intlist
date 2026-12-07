import React, { useEffect, useMemo, useState } from "react";
import { normalizeTier, TIER_LABEL, tierStyle } from "../lib/ranks";

interface RankCrestProps {
  tier: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

export function getOfficialRankEmblemCandidates(tierRaw: string): string[] {
  const norm = normalizeTier(tierRaw);
  const slug = norm.toLowerCase();

  const urls = [
    `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/${slug}.png`,
    `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/images/${slug}.png`,
    `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests/${slug}.png`,
    `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests/${slug}.svg`,
  ];

  if (slug !== "unranked") {
    urls.push(
      `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/emblem-${slug}.png`
    );
  }

  return urls;
}

/**
 * Oficjalny emblemat rangi prosto z zasobów klienta League of Legends (CommunityDragon CDN)
 * z wielostopniowym fallbackiem URL na wypadek zmian ścieżek w nowych patchach Riotu.
 */
export const RankCrest: React.FC<RankCrestProps> = ({
  tier,
  size = "md",
  className = "",
}) => {
  const norm = normalizeTier(tier);
  const candidates = useMemo(() => getOfficialRankEmblemCandidates(norm), [norm]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [norm]);

  const dim =
    size === "sm"
      ? "w-6 h-6"
      : size === "lg"
      ? "w-14 h-14"
      : size === "xl"
      ? "w-16 h-16"
      : "w-9 h-9";

  if (idx >= candidates.length) {
    const st = tierStyle(norm);
    return (
      <span
        className={`${dim} ${className} rounded-lg bg-[#18181C] border border-white/10 inline-flex items-center justify-center text-[10px] font-bold font-num shrink-0 ${st.text}`}
      >
        {(TIER_LABEL[norm] ?? norm).slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={candidates[idx]}
      alt={TIER_LABEL[norm] ?? norm}
      loading="lazy"
      draggable={false}
      onError={() => setIdx((prev) => prev + 1)}
      className={`${dim} ${className} object-contain shrink-0 select-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]`}
    />
  );
};
