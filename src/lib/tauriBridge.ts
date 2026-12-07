import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { LcuSnapshot, OverlayAlertPayload } from "../types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const BROWSER_MOCK_SNAPSHOT: LcuSnapshot = {
  connected: true,
  isMock: true,
  phase: "ChampSelect",
  queueId: 420,
  currentSummoner: "TwojeKonto#EUNE",
  currentPuuid: "mock-self-puuid",
  region: "EUNE",
  lobbyPlayers: [
    {
      puuid: "mock-puuid-inter-001",
      gameName: "ReformedMid99",
      tagLine: "EUNE",
      championId: 157,
      team: "ALLY",
      assignedPosition: "MIDDLE",
      isSelf: false,
    },
    {
      puuid: "mock-puuid-disco-002",
      gameName: "SnowballTaxi",
      tagLine: "EUNE",
      championId: 20,
      team: "ALLY",
      assignedPosition: "JUNGLE",
      isSelf: false,
    },
    {
      puuid: "mock-puuid-clean-003",
      gameName: "KrakowskiSupport",
      tagLine: "PL1",
      championId: 412,
      team: "ALLY",
      assignedPosition: "UTILITY",
      isSelf: false,
    },
    {
      puuid: "mock-puuid-clean-004",
      gameName: "TopIslandEnjoyer",
      tagLine: "EUNE",
      championId: 266,
      team: "ALLY",
      assignedPosition: "TOP",
      isSelf: false,
    },
  ],
  recentPlayers: [
    {
      puuid: "mock-puuid-lastgame-01",
      gameName: "Draven1v9God",
      tagLine: "EUNE",
      championId: 119,
      team: "ALLY",
      assignedPosition: "BOTTOM",
      isSelf: false,
    },
    {
      puuid: "mock-puuid-lastgame-02",
      gameName: "AFK Fountain",
      tagLine: "EUW",
      championId: 350,
      team: "ALLY",
      assignedPosition: "UTILITY",
      isSelf: false,
    },
    {
      puuid: "mock-puuid-enemy-01",
      gameName: "TiltedRivenOTP",
      tagLine: "EUNE",
      championId: 92,
      team: "ENEMY",
      assignedPosition: "TOP",
      isSelf: false,
    },
    {
      puuid: "mock-puuid-enemy-02",
      gameName: "ShacoMindset",
      tagLine: "EUNE",
      championId: 35,
      team: "ENEMY",
      assignedPosition: "JUNGLE",
      isSelf: false,
    },
  ],
};

const EMPTY_SNAPSHOT: LcuSnapshot = {
  connected: false,
  isMock: false,
  phase: "Disconnected",
  queueId: null,
  currentSummoner: null,
  currentPuuid: null,
  region: "EUNE",
  lobbyPlayers: [],
  recentPlayers: BROWSER_MOCK_SNAPSHOT.recentPlayers,
};

let browserMockActive = false;
const browserListeners = new Set<(snap: LcuSnapshot) => void>();

export async function getLcuSnapshot(): Promise<LcuSnapshot> {
  if (isTauriRuntime()) {
    return invoke<LcuSnapshot>("get_lcu_snapshot");
  }
  return browserMockActive ? BROWSER_MOCK_SNAPSHOT : EMPTY_SNAPSHOT;
}

export async function subscribeLcuUpdates(
  cb: (snap: LcuSnapshot) => void
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<LcuSnapshot>("lcu-update", (ev) => cb(ev.payload));
  }
  browserListeners.add(cb);
  return () => {
    browserListeners.delete(cb);
  };
}

export async function toggleMockLobby(enable: boolean): Promise<LcuSnapshot> {
  if (isTauriRuntime()) {
    return invoke<LcuSnapshot>("toggle_mock_lobby", { enable });
  }
  browserMockActive = enable;
  const next = enable ? BROWSER_MOCK_SNAPSHOT : EMPTY_SNAPSHOT;
  browserListeners.forEach((fn) => fn(next));
  return next;
}

export async function lookupRiotId(
  gameName: string,
  tagLine: string
): Promise<{ puuid: string; gameName: string; tagLine: string } | null> {
  if (isTauriRuntime()) {
    try {
      return await invoke<{ puuid: string; gameName: string; tagLine: string }>(
        "lookup_riot_id",
        { gameName, tagLine }
      );
    } catch {
      return null;
    }
  }
  return null;
}

export async function lcuGet(path: string): Promise<unknown | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<unknown>("lcu_get", { path });
  } catch {
    return null;
  }
}

export async function startLcuMatchmaking(
  queueId?: number | null
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>("start_lcu_matchmaking", {
      queueId: queueId ?? null,
    });
  }
  return `Tryb podglądu (przeglądarka): uruchomiono szukanie meczu (queueId: ${queueId ?? 420}). W aplikacji .exe automatycznie klika „Znajdź mecz” w LoL.`;
}

export async function showAlertOverlay(payload: OverlayAlertPayload): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("show_alert_overlay", { payload });
  }
}

export async function hideAlertOverlay(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("hide_alert_overlay");
  }
}

export async function getOverlayPayload(): Promise<OverlayAlertPayload | null> {
  if (isTauriRuntime()) {
    return invoke<OverlayAlertPayload | null>("get_overlay_payload");
  }
  return null;
}

export async function subscribeOverlayAlert(
  cb: (payload: OverlayAlertPayload) => void
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<OverlayAlertPayload>("overlay-alert", (ev) => {
      if (ev.payload) cb(ev.payload);
    });
  }
  return () => {};
}

export async function openMainWindow(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("open_main_window");
  }
}

export async function minimizeMainWindow(): Promise<void> {
  if (isTauriRuntime()) {
    await getCurrentWindow().minimize();
  }
}

export async function hideWindowToTray(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke("hide_to_tray");
  }
}

export async function sendDiscordNotification(
  webhookUrl: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!webhookUrl.trim()) return;
  if (isTauriRuntime()) {
    await invoke("send_discord_webhook", { webhookUrl, payload });
  } else {
    const resp = await fetch(webhookUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      throw new Error(`Discord HTTP ${resp.status}`);
    }
  }
}
