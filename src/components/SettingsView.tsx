import React, { useState } from "react";
import { Check, Copy, Volume2 } from "lucide-react";
import { AppSettings } from "../types";
import { decodeTeamInviteCode, encodeTeamInviteCode } from "../lib/teamCode";
import { isCloudConfigured } from "../lib/supabase";
import { playAlertTone } from "../lib/sound";
import { sendDiscordNotification } from "../lib/tauriBridge";

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [inviteInput, setInviteInput] = useState("");
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);

  const handleApplyInviteCode = async () => {
    const parsed = decodeTeamInviteCode(inviteInput);
    if (!parsed) {
      setStatusMsg({
        type: "err",
        text: "Nieprawidłowy Kod Ekipy (powinien zaczynać się od INTLIST1:...).",
      });
      return;
    }
    const updated: AppSettings = {
      ...draft,
      supabaseUrl: parsed.u,
      supabaseAnonKey: parsed.k,
      teamSecret: parsed.s,
      discordWebhookUrl: parsed.w || draft.discordWebhookUrl,
    };
    setDraft(updated);
    setInviteInput("");
    await onSaveSettings(updated);
    setStatusMsg({
      type: "ok",
      text: "Połączono ze wspólną bazą ekipy.",
    });
  };

  const handleCopyInviteCode = () => {
    if (!isCloudConfigured(draft)) {
      setStatusMsg({
        type: "err",
        text: "Najpierw uzupełnij dane połączenia Supabase poniżej.",
      });
      return;
    }
    const code = encodeTeamInviteCode({
      u: draft.supabaseUrl,
      k: draft.supabaseAnonKey,
      s: draft.teamSecret,
      w: draft.discordWebhookUrl,
    });
    void navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(draft);
    setStatusMsg({
      type: "ok",
      text: "Zapisano ustawienia.",
    });
  };

  const handleTestWebhook = async () => {
    if (!draft.discordWebhookUrl.trim()) return;
    setTestingWebhook(true);
    setStatusMsg(null);
    try {
      await sendDiscordNotification(draft.discordWebhookUrl, {
        username: "squad · Lobby Radar",
        embeds: [
          {
            author: { name: "PODGLĄD RAPORTU CHAMP SELECTU" },
            title: `${draft.authorName || "Vaxer"} wszedł do Champ Selectu`,
            color: 0x10b981,
            fields: [
              { name: "Średnie LP lobby", value: "**Master+ • 92 LP**", inline: true },
              { name: "Konto w grze", value: "`Vaxer#EUNE`\nMaster • 148 LP", inline: true },
              { name: "Int Lista", value: "✅ **Czyste lobby**", inline: true },
              {
                name: "Skład lobby (5)",
                value:
                  "🔹 **Vaxer#EUNE** (MID Yasuo) — Master • 148 LP · 57% WR\n▫️ **LeeSinEnjoyer#EUNE** (JNG Lee Sin) — Diamond I • 76 LP · 53% WR\n▫️ **OrnnForge#PL1** (TOP Ornn) — Master • 42 LP · 55% WR\n▫️ **Kaisadiff#EUNE** (ADC Kai'Sa) — Master • 91 LP · 59% WR\n▫️ **HookCity#EUNE** (SUP Nautilus) — Diamond I • 68 LP · 51% WR",
              },
            ],
            footer: { text: "squad · Automatyczne powiadomienia lobby aktywne" },
            timestamp: new Date().toISOString(),
          },
        ],
      });
      setStatusMsg({
        type: "ok",
        text: "Wysłano przykładowy raport Lobby na Discorda!",
      });
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd wysyłania Webhooka.",
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-white">
          Ustawienia
        </h1>
        <p className="text-xs text-zinc-500 mt-0.5">
          Połączenie ze wspólną bazą danych, powiadomienia i Discord Webhook.
        </p>
      </div>

      {/* Szybki Kod Ekipy */}
      <div className="surface-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Kod ekipy</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Wklej kod otrzymany od znajomego na Discordzie, aby połączyć się jednym kliknięciem.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyInviteCode}
            className="btn-secondary-sleek px-3 py-1.5 text-xs font-medium flex items-center gap-1.5"
          >
            {copiedCode ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.5} />
                <span>Skopiowano</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Kopiuj kod dla znajomych</span>
              </>
            )}
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="INTLIST1:..."
            className="flex-1 px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-white font-num"
          />
          <button
            type="button"
            onClick={() => void handleApplyInviteCode()}
            className="btn-primary-sleek px-4 py-2 font-medium text-xs shrink-0"
          >
            Połącz
          </button>
        </div>
      </div>

      {/* Formularz szczegółowy */}
      <form
        onSubmit={handleSaveForm}
        className="surface-card p-5 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Twój domyślny podpis
            </label>
            <input
              type="text"
              value={draft.authorName}
              onChange={(e) =>
                setDraft({ ...draft, authorName: e.target.value })
              }
              placeholder="np. Vaxer"
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 focus:outline-none text-xs text-white"
            />
          </div>

          <div className="space-y-2 pt-2 sm:pt-4">
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoOverlayEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, autoOverlayEnabled: e.target.checked })
                }
                className="rounded border-white/20 bg-[#09090B] accent-indigo-500"
              />
              <span>Wyskakujący Overlay w Champ Selecie</span>
            </label>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.soundEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, soundEnabled: e.target.checked })
                  }
                  className="rounded border-white/20 bg-[#09090B] accent-indigo-500"
                />
                <span>Dźwięk ostrzeżenia</span>
              </label>

              <button
                type="button"
                onClick={() => playAlertTone(3)}
                className="btn-secondary-sleek px-2 py-1 text-[11px] flex items-center gap-1"
              >
                <Volume2 className="w-3 h-3" strokeWidth={1.5} />
                Test
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-white/[0.06] pt-4 space-y-3">
          <div className="text-xs font-medium text-zinc-300">
            Połączenie Supabase (zaawansowane)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                Project URL
              </label>
              <input
                type="url"
                value={draft.supabaseUrl}
                onChange={(e) =>
                  setDraft({ ...draft, supabaseUrl: e.target.value })
                }
                placeholder="https://...supabase.co"
                className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-white font-num focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-zinc-500 mb-1">
                Hasło ekipy (team_secret)
              </label>
              <input
                type="password"
                value={draft.teamSecret}
                onChange={(e) =>
                  setDraft({ ...draft, teamSecret: e.target.value })
                }
                placeholder="••••••••"
                className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-white font-num focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-500 mb-1">
              Publishable / Anon Key
            </label>
            <input
              type="password"
              value={draft.supabaseAnonKey}
              onChange={(e) =>
                setDraft({ ...draft, supabaseAnonKey: e.target.value })
              }
              placeholder="sb_publishable_..."
              className="w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-white font-num focus:outline-none"
            />
          </div>
        </div>

        <div className="border-t border-white/[0.06] pt-4 space-y-2">
          <label className="block text-xs font-medium text-zinc-300">
            Discord Webhook (opcjonalnie)
          </label>
          <div className="flex gap-2">
            <input
              type="url"
              value={draft.discordWebhookUrl}
              onChange={(e) =>
                setDraft({ ...draft, discordWebhookUrl: e.target.value })
              }
              placeholder="https://discord.com/api/webhooks/..."
              className="flex-1 px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] focus:border-indigo-400/40 text-xs text-white font-num focus:outline-none"
            />
            <button
              type="button"
              disabled={!draft.discordWebhookUrl.trim() || testingWebhook}
              onClick={() => void handleTestWebhook()}
              className="btn-secondary-sleek px-3 py-2 text-xs font-medium disabled:opacity-40"
            >
              Wyślij test
            </button>
          </div>
        </div>

        {statusMsg && (
          <p
            className={`text-xs ${
              statusMsg.type === "ok" ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {statusMsg.text}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="btn-primary-sleek px-5 py-2 font-medium text-xs"
          >
            Zapisz
          </button>
        </div>
      </form>
    </div>
  );
};
