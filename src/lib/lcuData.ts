// Parsery odpowiedzi lokalnego API klienta LoL (LCU) + budowanie "Live Match".
import { LcuSnapshot, LiveMatchPayload, LivePlayer, MatchEntry } from "../types";
import { computeLpTotal, normalizeDivision, normalizeTier } from "./ranks";
import { lcuGet } from "./tauriBridge";

type Obj = Record<string, unknown>;

export const asObj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
export const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const asStr = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
export const asNum = (v: unknown, d = 0): number => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const parsed = Number(v.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return d;
};
export const asBool = (v: unknown): boolean => v === true;

export interface ParsedRanked {
  soloTier: string;
  soloDivision: string;
  soloLp: number;
  soloWins: number;
  soloLosses: number;
  soloLpTotal: number;
  flexTier: string;
  flexDivision: string;
  flexLp: number;
}

export function parseRankedStats(raw: unknown): ParsedRanked {
  const root = asObj(raw);
  const queueMap = asObj(root.queueMap);
  let solo = asObj(queueMap["RANKED_SOLO_5x5"]);
  let flex = asObj(queueMap["RANKED_FLEX_SR"]);

  const rawQueues = Array.isArray(raw) ? raw : asArr(root.queues);
  for (const q of rawQueues) {
    const o = asObj(q);
    if (
      o.queueType === "RANKED_SOLO_5x5" &&
      (Object.keys(solo).length === 0 || normalizeTier(asStr(solo.tier)) === "UNRANKED")
    ) {
      solo = o;
    }
    if (
      o.queueType === "RANKED_FLEX_SR" &&
      (Object.keys(flex).length === 0 || normalizeTier(asStr(flex.tier)) === "UNRANKED")
    ) {
      flex = o;
    }
  }

  const soloTier = normalizeTier(asStr(solo.tier));
  const soloDivision = normalizeDivision(asStr(solo.division));
  const soloLp = asNum(solo.leaguePoints);
  const flexTier = normalizeTier(asStr(flex.tier));

  return {
    soloTier,
    soloDivision,
    soloLp,
    soloWins: asNum(solo.wins),
    soloLosses: asNum(solo.losses),
    soloLpTotal: computeLpTotal(soloTier, soloDivision, soloLp),
    flexTier,
    flexDivision: normalizeDivision(asStr(flex.division)),
    flexLp: asNum(flex.leaguePoints),
  };
}

/** /lol-match-history/v1/products/lol/{puuid}/matches -> wpisy tylko dla danego gracza. */
export function parseMatchHistory(raw: unknown, puuid: string): MatchEntry[] {
  const root = asObj(raw);
  const games = asArr(asObj(root.games).games);
  const out: MatchEntry[] = [];

  for (const g of games) {
    const game = asObj(g);
    const gameId = asNum(game.gameId);
    if (!gameId) continue;

    const identities = asArr(game.participantIdentities).map(asObj);
    const participants = asArr(game.participants).map(asObj);

    const ident = identities.find((i) => asStr(asObj(i.player).puuid) === puuid);
    const pid = ident ? asNum(ident.participantId) : asNum(participants[0]?.participantId);
    const me = participants.find((p) => asNum(p.participantId) === pid) ?? participants[0];
    if (!me) continue;

    const stats = asObj(me.stats);
    const creation = asNum(game.gameCreation);

    out.push({
      game_id: gameId,
      puuid,
      queue_id: asNum(game.queueId),
      played_at: new Date(creation || Date.now()).toISOString(),
      duration_sec: asNum(game.gameDuration),
      team_id: asNum(me.teamId, 100),
      champion_id: asNum(me.championId),
      win: asBool(stats.win),
      kills: asNum(stats.kills),
      deaths: asNum(stats.deaths),
      assists: asNum(stats.assists),
      cs: asNum(stats.totalMinionsKilled) + asNum(stats.neutralMinionsKilled),
    });
  }
  return out;
}

export async function fetchRankedForPuuid(
  puuid: string,
  isSelf = false
): Promise<ParsedRanked | null> {
  if (!puuid) return null;
  const enc = encodeURIComponent(puuid);
  const paths = isSelf
    ? [
        "/lol-ranked/v1/current-ranked-stats",
        `/lol-ranked/v1/ranked-stats/${enc}`,
        `/lol-ranked/v1/cached-ranked-stats/${enc}`,
      ]
    : [
        `/lol-ranked/v1/ranked-stats/${enc}`,
        `/lol-ranked/v1/cached-ranked-stats/${enc}`,
      ];

  let fallbackUnranked: ParsedRanked | null = null;
  for (const path of paths) {
    const raw = await lcuGet(path);
    if (!raw) continue;
    const parsed = parseRankedStats(raw);
    if (parsed.soloLpTotal >= 0 || parsed.flexTier !== "UNRANKED") {
      return parsed;
    }
    if (!fallbackUnranked) fallbackUnranked = parsed;
  }
  return fallbackUnranked;
}

const liveRankCache = new Map<string, { at: number; ranked: ParsedRanked | null }>();

/** Buduje payload meczu na żywo (10 graczy + rangi + średnie LP obu drużyn). */
export async function buildLiveMatchPayload(
  snapshot: LcuSnapshot,
  squadPuuids: Set<string>,
  startedAt: string
): Promise<LiveMatchPayload | null> {
  const myPuuid = snapshot.currentPuuid ?? "";
  if (!myPuuid || snapshot.lobbyPlayers.length === 0) return null;

  const players: LivePlayer[] = await Promise.all(
    snapshot.lobbyPlayers.map(async (p) => {
      let ranked: ParsedRanked | null = null;
      const cached = liveRankCache.get(p.puuid);
      if (cached && Date.now() - cached.at < 20 * 60 * 1000) {
        ranked = cached.ranked;
      } else {
        ranked = await fetchRankedForPuuid(p.puuid, p.isSelf);
        liveRankCache.set(p.puuid, { at: Date.now(), ranked });
      }
      return {
        puuid: p.puuid,
        gameName: p.gameName,
        tagLine: p.tagLine,
        championId: p.championId,
        position: p.assignedPosition,
        team: p.team,
        tier: ranked?.soloTier ?? "UNRANKED",
        division: ranked?.soloDivision ?? "",
        lp: ranked?.soloLp ?? 0,
        lpTotal: ranked?.soloLpTotal ?? -1,
        isSquad: p.isSelf || squadPuuids.has(p.puuid),
      };
    })
  );

  // Dołóż siebie jeśli Rust nie zwrócił własnego wpisu
  const avg = (team: "ALLY" | "ENEMY") => {
    const vals = players.filter((x) => x.team === team && x.lpTotal >= 0).map((x) => x.lpTotal);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : -1;
  };

  return {
    startedAt,
    queueLabel: snapshot.phase === "InProgress" ? "Mecz w toku" : snapshot.phase,
    myPuuid,
    players,
    allyAvg: avg("ALLY"),
    enemyAvg: avg("ENEMY"),
  };
}
