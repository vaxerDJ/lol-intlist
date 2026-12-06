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
