export interface SharedTeamPayload {
  u: string; // supabaseUrl
  k: string; // supabaseAnonKey
  s: string; // teamSecret
  w?: string; // discordWebhookUrl (opcjonalny)
}

const PREFIX = "INTLIST1:";

export function encodeTeamInviteCode(payload: SharedTeamPayload): string {
  const json = JSON.stringify(payload);
  const utf8Bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const b of utf8Bytes) {
    binary += String.fromCharCode(b);
  }
  const b64 = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${PREFIX}${b64}`;
}

export function decodeTeamInviteCode(code: string): SharedTeamPayload | null {
  try {
    const trimmed = code.trim();
    if (!trimmed.startsWith(PREFIX)) return null;
    let b64 = trimmed.slice(PREFIX.length).replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) {
      b64 += "=";
    }
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SharedTeamPayload>;
    if (!decoded.u || !decoded.k || !decoded.s) return null;
    return {
      u: decoded.u.trim(),
      k: decoded.k.trim(),
      s: decoded.s.trim(),
      w: decoded.w?.trim() ?? "",
    };
  } catch {
    return null;
  }
}
