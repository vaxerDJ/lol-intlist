export type NoteTag = "DODGE" | "INT" | "AFK" | "TOXIC" | "TROLL" | "INFO";

export type SeverityLevel = 1 | 2 | 3;

export interface PlayerNote {
  id: string;
  player_id: string;
  tag: NoteTag;
  severity: SeverityLevel;
  reason: string;
  champion_played?: string | null;
  added_by: string;
  created_at: string;
}

export interface TrackedPlayer {
  id: string;
  puuid: string | null;
  game_name: string;
  tag_line: string;
  region: string;
  previous_aliases: string[];
  encounters_count: number;
  last_seen_at: string;
  created_at: string;
  notes: PlayerNote[];
}

export interface LobbyParticipant {
  puuid: string;
  gameName: string;
  tagLine: string;
  championId: number;
  team: "ALLY" | "ENEMY";
  assignedPosition: string;
  isSelf: boolean;
}

export interface LcuSnapshot {
  connected: boolean;
  isMock: boolean;
  phase: string;
  queueId: number | null;
  currentSummoner: string | null;
  currentPuuid: string | null;
  region: string;
  lobbyPlayers: LobbyParticipant[];
  recentPlayers: LobbyParticipant[];
}

export interface AppSettings {
  authorName: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  teamSecret: string;
  discordWebhookUrl: string;
  soundEnabled: boolean;
  autoOverlayEnabled: boolean;
  activeMemberId: string;
}

// ============================================================================
// SQUAD HUB
// ============================================================================

export type AccountKind = "MAIN" | "SMURF" | "ALT";
export type LiveStatus =
  | "OFFLINE"
  | "ONLINE"
  | "LOBBY"
  | "IN_QUEUE"
  | "CHAMP_SELECT"
  | "IN_GAME";

export interface QueueSignalPayload {
  memberId: string | null;
  memberNickname: string;
  accountId: string | null;
  puuid: string | null;
  riotId: string;
  queueId: number | null;
  status: "IN_QUEUE" | "LOBBY" | "CANCELLED" | "IN_GAME";
  ts: number;
}

export interface QueueSnipeConfig {
  targetMemberId: string;
  targetNickname: string;
  delayMs: number;
  matchQueueMode: boolean;
  autoRearmOnDodge: boolean;
  armedAt: string;
}

export interface QueueSnipeStatus {
  state: "IDLE" | "ARMED" | "FIRING" | "TRIGGERED" | "ERROR";
  message: string;
  latencyMs?: number | null;
  triggeredAt?: string | null;
}

export interface SquadMember {
  id: string;
  nickname: string;
  role_main: string;
  /** ID championa (< 1000) lub pełne ID skina (>= 1000, np. 157009) jako awatar */
  avatar_champion_id: number;
  /** Opcjonalne ID ikony przywoływacza z LoL-a (> 0 ma priorytet nad avatar_champion_id) */
  avatar_icon_id?: number | null;
  /** Opcjonalny własny URL awatara (np. Discord / Imgur, ma najwyższy priorytet) */
  avatar_custom_url?: string | null;
  /** ID postaci ustawionej na banerze profilu (np. 157 = Yasuo) */
  banner_champion_id?: number | null;
  /** Pełne ID skina na banerze profilu (np. 157009 = Nightbringer Yasuo) */
  banner_skin_id?: number | null;
  /** Nazwa wybranego skina na banerze */
  banner_skin_name?: string | null;
  /** Dokładny URL splash artu banera (CDragon / Data Dragon) */
  banner_splash_url?: string | null;
  /** Dokładny URL kafelka awatara dla wybranego skina */
  avatar_tile_url?: string | null;
  pin_hash: string | null;
  created_at: string;
}

export interface LivePlayer {
  puuid: string;
  gameName: string;
  tagLine: string;
  championId: number;
  position: string;
  team: "ALLY" | "ENEMY";
  tier: string;
  division: string;
  lp: number;
  lpTotal: number;
  isSquad: boolean;
}

export interface LiveMatchPayload {
  startedAt: string;
  queueLabel: string;
  myPuuid: string;
  players: LivePlayer[];
  allyAvg: number;
  enemyAvg: number;
}

export interface RiotAccount {
  id: string;
  member_id: string;
  puuid: string | null;
  game_name: string;
  tag_line: string;
  region: string;
  account_kind: AccountKind;
  profile_icon_id: number;
  summoner_level: number;
  solo_tier: string;
  solo_division: string;
  solo_lp: number;
  solo_wins: number;
  solo_losses: number;
  solo_lp_total: number;
  peak_lp_total: number;
  flex_tier: string;
  flex_division: string;
  flex_lp: number;
  live_status: LiveStatus;
  live_match: LiveMatchPayload | null;
  live_updated_at: string;
  last_synced_at: string | null;
  created_at: string;
}

export interface LpSnapshot {
  id: string;
  account_id: string;
  tier: string;
  division: string;
  lp: number;
  lp_total: number;
  delta_lp: number;
  games_delta: number;
  wins: number;
  losses: number;
  recorded_at: string;
}

export interface MatchEntry {
  game_id: number;
  puuid: string;
  queue_id: number;
  played_at: string;
  duration_sec: number;
  team_id: number;
  champion_id: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
}

export interface SquadData {
  members: SquadMember[];
  accounts: RiotAccount[];
  snapshots: LpSnapshot[];
  entries: MatchEntry[];
}

export interface OverlayAlertPayload {
  detectedAt: string;
  phase: string;
  matches: Array<{
    participant: LobbyParticipant;
    record: TrackedPlayer;
    renameDetected?: string | null;
  }>;
}
