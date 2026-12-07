import {
  AppSettings,
  LcuSnapshot,
  LobbyParticipant,
  SquadMember,
  TrackedPlayer,
} from "../types";
import { getChampionIconUrl, getChampionName, ROLE_LABELS } from "./champions";
import { fetchRankedForPuuid, ParsedRanked } from "./lcuData";
import {
  computeLpTotal,
  formatLpTotal,
  formatRank,
  winrate,
} from "./ranks";
import { sendDiscordNotification } from "./tauriBridge";

export interface IntMatchInfo {
  participant: LobbyParticipant;
  record: TrackedPlayer;
  renameDetected: string | null;
}

const MOCK_RANKS_BY_PUUID: Record<string, ParsedRanked> = {
  "mock-self-puuid": {
    soloTier: "MASTER",
    soloDivision: "",
    soloLp: 148,
    soloWins: 94,
    soloLosses: 71,
    soloLpTotal: computeLpTotal("MASTER", "", 148),
    flexTier: "UNRANKED",
    flexDivision: "",
    flexLp: 0,
  },
  "mock-puuid-inter-001": {
    soloTier: "DIAMOND",
    soloDivision: "I",
    soloLp: 62,
    soloWins: 88,
    soloLosses: 92,
    soloLpTotal: computeLpTotal("DIAMOND", "I", 62),
    flexTier: "UNRANKED",
    flexDivision: "",
    flexLp: 0,
  },
  "mock-puuid-disco-002": {
    soloTier: "MASTER",
    soloDivision: "",
    soloLp: 34,
    soloWins: 65,
    soloLosses: 61,
    soloLpTotal: computeLpTotal("MASTER", "", 34),
    flexTier: "UNRANKED",
    flexDivision: "",
    flexLp: 0,
  },
  "mock-puuid-clean-003": {
    soloTier: "MASTER",
    soloDivision: "",
    soloLp: 112,
    soloWins: 79,
    soloLosses: 58,
    soloLpTotal: computeLpTotal("MASTER", "", 112),
    flexTier: "UNRANKED",
    flexDivision: "",
    flexLp: 0,
  },
  "mock-puuid-clean-004": {
    soloTier: "DIAMOND",
    soloDivision: "I",
    soloLp: 89,
    soloWins: 54,
    soloLosses: 41,
    soloLpTotal: computeLpTotal("DIAMOND", "I", 89),
    flexTier: "UNRANKED",
    flexDivision: "",
    flexLp: 0,
  },
};

export async function sendLobbyEnteredDiscordReport(params: {
  settings: AppSettings;
  lcu: LcuSnapshot;
  activeMember: SquadMember | null;
  intMatches: IntMatchInfo[];
}): Promise<void> {
  const { settings, lcu, activeMember, intMatches } = params;
  const webhookUrl = settings.discordWebhookUrl.trim();
  if (!webhookUrl) return;

  const allies = lcu.lobbyPlayers.filter((p) => p.team === "ALLY");
  if (allies.length === 0) return;

  const playerDisplay =
    activeMember?.nickname ||
    settings.authorName.trim() ||
    lcu.currentSummoner?.split("#")[0] ||
    "Członek ekipy";

  const summonerAccount = lcu.currentSummoner || playerDisplay;

  // Pobierz rangi wszystkich członków lobby (w tym własną)
  const rankMap = new Map<string, ParsedRanked | null>();

  if (lcu.isMock) {
    for (const p of allies) {
      rankMap.set(p.puuid, MOCK_RANKS_BY_PUUID[p.puuid] ?? null);
    }
    if (lcu.currentPuuid) {
      rankMap.set(lcu.currentPuuid, MOCK_RANKS_BY_PUUID[lcu.currentPuuid] ?? null);
    }
  } else {
    await Promise.all(
      allies.map(async (p) => {
        const r = await fetchRankedForPuuid(p.puuid);
        rankMap.set(p.puuid, r);
      })
    );
    if (lcu.currentPuuid && !rankMap.has(lcu.currentPuuid)) {
      const myR = await fetchRankedForPuuid(lcu.currentPuuid);
      rankMap.set(lcu.currentPuuid, myR);
    }
  }

  const lpValues: number[] = [];
  for (const r of rankMap.values()) {
    if (r && r.soloLpTotal >= 0) {
      lpValues.push(r.soloLpTotal);
    }
  }

  const avgLpTotal =
    lpValues.length > 0
      ? Math.round(lpValues.reduce((a, b) => a + b, 0) / lpValues.length)
      : -1;

  const ownRank = lcu.currentPuuid ? rankMap.get(lcu.currentPuuid) : null;
  const ownRankStr = ownRank
    ? formatRank(ownRank.soloTier, ownRank.soloDivision, ownRank.soloLp)
    : "Brak danych";

  const flaggedPuuids = new Set(
    intMatches.map((m) => m.participant.puuid).filter(Boolean)
  );
  const hasDanger = intMatches.length > 0;

  // Budowa czytelnej listy graczy w lobby
  const rosterLines = allies.map((p) => {
    const r = rankMap.get(p.puuid);
    const rankLabel = r
      ? formatRank(r.soloTier, r.soloDivision, r.soloLp)
      : "Unranked";
    const wr = r ? winrate(r.soloWins, r.soloLosses) : null;
    const wrText = wr !== null ? ` · ${wr}% WR` : "";
    const pos = ROLE_LABELS[p.assignedPosition] || p.assignedPosition;
    const champ = getChampionName(p.championId);
    const roleChamp = [pos, champ].filter(Boolean).join(" ");
    const prefix = flaggedPuuids.has(p.puuid)
      ? "🚨"
      : p.isSelf
      ? "🔹"
      : "▫️";

    return `${prefix} **${p.gameName}#${p.tagLine}**${
      roleChamp ? ` (${roleChamp})` : ""
    } — ${rankLabel}${wrText}`;
  });

  const fields: Array<{ name: string; value: string; inline?: boolean }> = [
    {
      name: "Średnie LP lobby",
      value: `**${formatLpTotal(avgLpTotal)}**`,
      inline: true,
    },
    {
      name: "Konto w grze",
      value: `\`${summonerAccount}\`\n${ownRankStr}`,
      inline: true,
    },
    {
      name: "Int Lista",
      value: hasDanger
        ? `🚨 **Wykryto: ${intMatches.length}**`
        : "✅ **Czyste lobby**",
      inline: true,
    },
  ];

  if (hasDanger) {
    const alertLines = intMatches.map(({ participant, record, renameDetected }) => {
      const topNote = record.notes[0];
      const aliasInfo =
        renameDetected || record.previous_aliases.length > 0
          ? ` *(dawniej: ${
              renameDetected ||
              record.previous_aliases[record.previous_aliases.length - 1]
            })*`
          : "";
      return `• **\`${participant.gameName}#${participant.tagLine}\`** [${topNote.tag}]${aliasInfo} — dodał **${topNote.added_by}**\n  > „${topNote.reason}”`;
    });

    fields.push({
      name: "⚠️ Ostrzeżenia z Int Listy",
      value: alertLines.join("\n").slice(0, 1020),
      inline: false,
    });
  }

  fields.push({
    name: `Skład lobby (${allies.length})`,
    value: rosterLines.join("\n").slice(0, 1020) || "Ładowanie graczy...",
    inline: false,
  });

  const avatarIcon = getChampionIconUrl(activeMember?.avatar_champion_id ?? 157);

  await sendDiscordNotification(webhookUrl, {
    username: "squad · Lobby Radar",
    avatar_url: avatarIcon,
    embeds: [
      {
        author: {
          name: hasDanger
            ? "OSTRZEŻENIE W CHAMP SELECIE"
            : "WEJŚCIE DO CHAMP SELECTU",
          icon_url: avatarIcon,
        },
        title: hasDanger
          ? `${playerDisplay} wszedł do lobby — wykryto gracza z Int Listy!`
          : `${playerDisplay} wszedł do Champ Selectu`,
        color: hasDanger ? 0xef4444 : 0x10b981,
        fields,
        footer: {
          text: lcu.isMock
            ? "squad · Raport testowy"
            : `squad · ${lcu.region} · Skan PUUID aktywny`,
        },
        timestamp: new Date().toISOString(),
      },
    ],
  });
}
