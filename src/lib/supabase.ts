import { createClient, RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  AppSettings,
  LobbyParticipant,
  NoteTag,
  PlayerNote,
  QueueSignalPayload,
  SeverityLevel,
  TrackedPlayer,
} from "../types";
import { sendDiscordNotification } from "./tauriBridge";

const SETTINGS_STORAGE_KEY = "intlista_settings_v1";
const DEMO_PLAYERS_STORAGE_KEY = "intlista_demo_players_v1";

export const DEFAULT_SETTINGS: AppSettings = {
  authorName: "",
  supabaseUrl: "",
  supabaseAnonKey: "",
  teamSecret: "",
  discordWebhookUrl: "",
  soundEnabled: true,
  autoOverlayEnabled: true,
  activeMemberId: "",
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(next: AppSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
}

export function isCloudConfigured(settings: AppSettings): boolean {
  return Boolean(
    settings.supabaseUrl.trim() &&
      settings.supabaseAnonKey.trim() &&
      settings.teamSecret.trim()
  );
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = "";

export function getSupabaseClient(settings: AppSettings): SupabaseClient | null {
  if (!isCloudConfigured(settings)) return null;

  const sig = `${settings.supabaseUrl}|${settings.supabaseAnonKey}|${settings.teamSecret}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }

  cachedSignature = sig;
  cachedClient = createClient(settings.supabaseUrl.trim(), settings.supabaseAnonKey.trim(), {
    auth: { persistSession: false },
    global: {
      headers: {
        "x-team-secret": settings.teamSecret.trim(),
      },
    },
  });

  return cachedClient;
}

// ============================================================================
// Demo / Offline Fallback (działa od razu przed podpięciem Supabase!)
// ============================================================================

const INITIAL_DEMO_PLAYERS: TrackedPlayer[] = [
  {
    id: "demo-1",
    puuid: "mock-puuid-inter-001",
    game_name: "xXxYasuo0_12",
    tag_line: "EUNE",
    region: "EUNE",
    previous_aliases: ["MidOrSprint#EUNE"],
    encounters_count: 3,
    last_seen_at: new Date(Date.now() - 86400000 * 4).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 19).toISOString(),
    notes: [
      {
        id: "demo-note-1",
        player_id: "demo-1",
        tag: "DODGE",
        severity: 3,
        reason: "Zrobił 0/14 na Yasuo przed 15 minutą bo jungler nie oddał mu drugiego blue. Gwarantowane -25 LP, uciekać z lobby!",
        champion_played: "Yasuo",
        added_by: "Marek",
        created_at: new Date(Date.now() - 86400000 * 19).toISOString(),
      },
      {
        id: "demo-note-2",
        player_id: "demo-1",
        tag: "INT",
        severity: 3,
        reason: "Spotkany drugi raz — sprzedał itemy pod AP Rabadona w wygranej grze.",
        champion_played: "Yone",
        added_by: "Kuba",
        created_at: new Date(Date.now() - 86400000 * 4).toISOString(),
      },
    ],
  },
  {
    id: "demo-2",
    puuid: "mock-puuid-disco-002",
    game_name: "SnowballTaxi",
    tag_line: "EUNE",
    region: "EUNE",
    previous_aliases: [],
    encounters_count: 1,
    last_seen_at: new Date(Date.now() - 86400000 * 7).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 7).toISOString(),
    notes: [
      {
        id: "demo-note-3",
        player_id: "demo-2",
        tag: "TROLL",
        severity: 2,
        reason: "Bierze Ghost/Cleanse w lobby jeśli ktoś zbanuje mu Shaco, wymusza dodge'a.",
        champion_played: "Nunu & Willump",
        added_by: "Tomek",
        created_at: new Date(Date.now() - 86400000 * 7).toISOString(),
      },
    ],
  },
  {
    id: "demo-3",
    puuid: "mock-puuid-enemy-01",
    game_name: "TiltedRivenOTP",
    tag_line: "EUNE",
    region: "EUNE",
    previous_aliases: [],
    encounters_count: 2,
    last_seen_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 10).toISOString(),
    notes: [
      {
        id: "demo-note-4",
        player_id: "demo-3",
        tag: "INFO",
        severity: 1,
        reason: "Jak jest w enemy: zróbcie mu 1 ganka przed 4 min — od razu pisze 'open top' i idzie AFK pod wieżą.",
        champion_played: "Riven",
        added_by: "Marek",
        created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
      },
    ],
  },
];

function loadDemoPlayers(): TrackedPlayer[] {
  try {
    const raw = localStorage.getItem(DEMO_PLAYERS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(DEMO_PLAYERS_STORAGE_KEY, JSON.stringify(INITIAL_DEMO_PLAYERS));
      return INITIAL_DEMO_PLAYERS;
    }
    return JSON.parse(raw) as TrackedPlayer[];
  } catch {
    return INITIAL_DEMO_PLAYERS;
  }
}

function saveDemoPlayers(list: TrackedPlayer[]): void {
  localStorage.setItem(DEMO_PLAYERS_STORAGE_KEY, JSON.stringify(list));
}

// ============================================================================
// Operacje CRUD + Skanowanie Lobby
// ============================================================================

export async function fetchTrackedPlayers(settings: AppSettings): Promise<TrackedPlayer[]> {
  const client = getSupabaseClient(settings);
  if (!client) {
    return loadDemoPlayers();
  }

  const { data, error } = await client
    .from("players")
    .select("*, notes:player_notes(*)")
    .order("last_seen_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as TrackedPlayer[]).map((p) => ({
    ...p,
    previous_aliases: Array.isArray(p.previous_aliases) ? p.previous_aliases : [],
    notes: Array.isArray(p.notes)
      ? [...p.notes].sort(
          (a, b) =>
            b.severity - a.severity ||
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
      : [],
  }));
}

export interface AddNoteInput {
  puuid?: string | null;
  gameName: string;
  tagLine: string;
  region?: string;
  tag: NoteTag;
  severity: SeverityLevel;
  reason: string;
  championPlayed?: string;
  addedBy: string;
  skipDiscord?: boolean;
}

export async function addPlayerAndNote(
  settings: AppSettings,
  input: AddNoteInput
): Promise<void> {
  const cleanName = input.gameName.trim();
  const cleanTag = input.tagLine.trim().replace(/^#/, "").toUpperCase();
  const cleanPuuid = input.puuid?.trim() || null;
  const author = input.addedBy.trim() || "Anonim";

  const client = getSupabaseClient(settings);

  if (client) {
    const { error } = await client.rpc("upsert_player_and_note", {
      p_puuid: cleanPuuid,
      p_game_name: cleanName,
      p_tag_line: cleanTag,
      p_region: input.region || "EUNE",
      p_tag: input.tag,
      p_severity: input.severity,
      p_reason: input.reason.trim(),
      p_champion_played: input.championPlayed?.trim() || null,
      p_added_by: author,
    });
    if (error) {
      throw new Error(error.message);
    }
    notifyTeamBroadcast();
  } else {
    // Tryb Demo (localStorage)
    const demo = loadDemoPlayers();
    let target = demo.find(
      (p) =>
        (cleanPuuid && p.puuid === cleanPuuid) ||
        (p.game_name.toLowerCase() === cleanName.toLowerCase() &&
          p.tag_line.toLowerCase() === cleanTag.toLowerCase())
    );

    const nowIso = new Date().toISOString();
    const newNote: PlayerNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      player_id: target?.id ?? `player-${Date.now()}`,
      tag: input.tag,
      severity: input.severity,
      reason: input.reason.trim(),
      champion_played: input.championPlayed?.trim() || null,
      added_by: author,
      created_at: nowIso,
    };

    if (!target) {
      target = {
        id: newNote.player_id,
        puuid: cleanPuuid,
        game_name: cleanName,
        tag_line: cleanTag,
        region: input.region || "EUNE",
        previous_aliases: [],
        encounters_count: 1,
        last_seen_at: nowIso,
        created_at: nowIso,
        notes: [newNote],
      };
      demo.unshift(target);
    } else {
      const oldAlias = `${target.game_name}#${target.tag_line}`;
      if (
        target.game_name.toLowerCase() !== cleanName.toLowerCase() ||
        target.tag_line.toLowerCase() !== cleanTag.toLowerCase()
      ) {
        if (!target.previous_aliases.includes(oldAlias)) {
          target.previous_aliases.push(oldAlias);
        }
      }
      target.puuid = target.puuid || cleanPuuid;
      target.game_name = cleanName;
      target.tag_line = cleanTag;
      target.last_seen_at = nowIso;
      target.notes.unshift(newNote);
    }
    saveDemoPlayers(demo);
  }

  // Opcjonalne powiadomienie na Discorda ekipy przez Webhook
  if (!input.skipDiscord && settings.discordWebhookUrl.trim()) {
    const colorMap: Record<SeverityLevel, number> = {
      3: 0xf43f5e,
      2: 0xf59e0b,
      1: 0x0ac8b9,
    };
    try {
      await sendDiscordNotification(settings.discordWebhookUrl, {
        username: "IntLista • Strażnik Lobby",
        embeds: [
          {
            title: `🚨 Nowy wpis na Int Liście: ${cleanName}#${cleanTag}`,
            color: colorMap[input.severity],
            fields: [
              { name: "Kategoria", value: `\`${input.tag}\` (Poziom ${input.severity}/3)`, inline: true },
              { name: "Dodał", value: author, inline: true },
              ...(input.championPlayed
                ? [{ name: "Postać", value: input.championPlayed, inline: true }]
                : []),
              { name: "Powód / Notatka", value: input.reason.trim() },
            ],
            footer: {
              text: cleanPuuid
                ? `Śledzony po stałym PUUID (${cleanPuuid.slice(0, 12)}…)`
                : "Zapisany po RiotID#TAG (PUUID dopnie się automatycznie przy spotkaniu)",
            },
            timestamp: new Date().toISOString(),
          },
        ],
      });
    } catch {
      // Nie blokuj zapisu w bazie, jeśli Discord Webhook chwilowo nie odpowiedział
    }
  }
}

export async function deleteNoteById(
  settings: AppSettings,
  noteId: string,
  playerId: string
): Promise<void> {
  const client = getSupabaseClient(settings);
  if (client) {
    const { error } = await client.from("player_notes").delete().eq("id", noteId);
    if (error) throw new Error(error.message);

    // Jeśli gracz nie ma już żadnych notatek, wyczyść pustą kartotekę
    const { data: remaining } = await client
      .from("player_notes")
      .select("id")
      .eq("player_id", playerId);
    if (!remaining || remaining.length === 0) {
      await client.from("players").delete().eq("id", playerId);
    }
    notifyTeamBroadcast();
    return;
  }

  const demo = loadDemoPlayers()
    .map((p) =>
      p.id === playerId ? { ...p, notes: p.notes.filter((n) => n.id !== noteId) } : p
    )
    .filter((p) => p.notes.length > 0);
  saveDemoPlayers(demo);
}

export async function checkLobbyAgainstDatabase(
  settings: AppSettings,
  participants: LobbyParticipant[]
): Promise<
  Array<{
    participant: LobbyParticipant;
    record: TrackedPlayer;
    renameDetected: string | null;
  }>
> {
  const candidates = participants.filter((p) => !p.isSelf);
  if (candidates.length === 0) return [];

  const client = getSupabaseClient(settings);

  if (client) {
    // Pobierz najpierw lokalną migawkę do wykrycia świeżej zmiany nicku w UI alertu
    const beforeList = await fetchTrackedPlayers(settings).catch(() => [] as TrackedPlayer[]);
    const beforeByPuuid = new Map(
      beforeList.filter((b) => b.puuid).map((b) => [b.puuid as string, `${b.game_name}#${b.tag_line}`])
    );

    const { data, error } = await client.rpc("check_and_sync_lobby", {
      p_candidates: candidates.map((c) => ({
        puuid: c.puuid,
        gameName: c.gameName,
        tagLine: c.tagLine,
      })),
    });

    if (error) throw new Error(error.message);

    const matchedRecords = (data ?? []) as TrackedPlayer[];
    return candidates.flatMap((part) => {
      const rec = matchedRecords.find(
        (r) =>
          (part.puuid && r.puuid === part.puuid) ||
          (r.game_name.toLowerCase() === part.gameName.toLowerCase() &&
            r.tag_line.toLowerCase() === part.tagLine.toLowerCase())
      );
      if (!rec || rec.notes.length === 0) return [];

      const oldName = part.puuid ? beforeByPuuid.get(part.puuid) : undefined;
      const currentFull = `${part.gameName}#${part.tagLine}`;
      const renameDetected =
        oldName && oldName.toLowerCase() !== currentFull.toLowerCase() ? oldName : null;

      return [{ participant: part, record: rec, renameDetected }];
    });
  }

  // Tryb Demo (localStorage) — również prezentuje wykrywanie zmiany nicku po PUUID!
  const demo = loadDemoPlayers();
  let mutated = false;
  const results: Array<{
    participant: LobbyParticipant;
    record: TrackedPlayer;
    renameDetected: string | null;
  }> = [];

  for (const part of candidates) {
    const rec = demo.find(
      (r) =>
        (part.puuid && r.puuid === part.puuid) ||
        (r.game_name.toLowerCase() === part.gameName.toLowerCase() &&
          r.tag_line.toLowerCase() === part.tagLine.toLowerCase())
    );
    if (!rec || rec.notes.length === 0) continue;

    let renameDetected: string | null = null;
    const oldFull = `${rec.game_name}#${rec.tag_line}`;
    const newFull = `${part.gameName}#${part.tagLine}`;

    if (oldFull.toLowerCase() !== newFull.toLowerCase()) {
      renameDetected = oldFull;
      if (!rec.previous_aliases.includes(oldFull)) {
        rec.previous_aliases.push(oldFull);
      }
      rec.game_name = part.gameName;
      rec.tag_line = part.tagLine;
      mutated = true;
    }

    if (!rec.puuid && part.puuid) {
      rec.puuid = part.puuid;
      mutated = true;
    }

    results.push({ participant: part, record: { ...rec }, renameDetected });
  }

  if (mutated) {
    saveDemoPlayers(demo);
  }

  return results;
}

let activeChannel: RealtimeChannel | null = null;

export function notifyTeamBroadcast(): void {
  if (!activeChannel) return;
  void activeChannel.send({
    type: "broadcast",
    event: "intlist-sync",
    payload: { ts: Date.now() },
  });
}

export function sendQueueSignal(payload: QueueSignalPayload): void {
  if (!activeChannel) return;
  void activeChannel.send({
    type: "broadcast",
    event: "queue-signal",
    payload,
  });
}

export function subscribeRealtimeChanges(
  settings: AppSettings,
  onChanged: () => void,
  onQueueSignal?: (signal: QueueSignalPayload) => void
): () => void {
  const client = getSupabaseClient(settings);
  if (!client) return () => {};

  const roomKey = `intlista-room-${btoa(settings.teamSecret.trim()).replace(/[^a-zA-Z0-9]/g, "").slice(0, 16)}`;

  const channel: RealtimeChannel = client
    .channel(roomKey, { config: { broadcast: { self: false } } })
    .on("broadcast", { event: "intlist-sync" }, () => onChanged())
    .on("broadcast", { event: "queue-signal" }, (msg: { payload?: unknown }) => {
      if (onQueueSignal && msg?.payload) {
        onQueueSignal(msg.payload as QueueSignalPayload);
      }
    })
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "players" },
      () => onChanged()
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "player_notes" },
      () => onChanged()
    )
    .subscribe();

  activeChannel = channel;

  // Dodatkowy lekki heartbeat odświeżający co 30s na wypadek uśpienia sieci
  const timer = window.setInterval(() => {
    onChanged();
  }, 30000);

  return () => {
    window.clearInterval(timer);
    if (activeChannel === channel) {
      activeChannel = null;
    }
    void client.removeChannel(channel);
  };
}
