import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { LcuSnapshot, OverlayAlertPayload } from "../types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const EMPTY_SNAPSHOT: LcuSnapshot = {
  connected: false,
  phase: "Disconnected",
  queueId: null,
  currentSummoner: null,
  currentPuuid: null,
  region: "EUNE",
  lobbyPlayers: [],
  recentPlayers: [],
};

export async function getLcuSnapshot(): Promise<LcuSnapshot> {
  if (isTauriRuntime()) {
    return invoke<LcuSnapshot>("get_lcu_snapshot");
  }
  return EMPTY_SNAPSHOT;
}

export async function subscribeLcuUpdates(
  cb: (snap: LcuSnapshot) => void
): Promise<UnlistenFn> {
  if (isTauriRuntime()) {
    return listen<LcuSnapshot>("lcu-update", (ev) => cb(ev.payload));
  }
  return () => {};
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
  throw new Error("Wymagana aplikacja desktopowa z uruchomionym LoL.");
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
