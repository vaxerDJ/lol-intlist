import React, { useState } from "react";
import {
  Bell,
  Check,
  ClipboardPaste,
  Copy,
  Database,
  KeyRound,
  Send,
  Share2,
  User,
  Volume2,
} from "lucide-react";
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
        text: "Nieprawidłowy Kod Ekipy. Upewnij się, że zaczyna się od INTLIST1:...",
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
      text: "Kod Ekipy wczytany! Połączono ze wspólną bazą znajomych.",
    });
  };

  const handleCopyInviteCode = () => {
    if (!isCloudConfigured(draft)) {
      setStatusMsg({
        type: "err",
        text: "Najpierw uzupełnij URL Supabase, Anon Key oraz Hasło Ekipy poniżej.",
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
      text: "Zapisano ustawienia i odświeżono połączenie.",
    });
  };

  const handleTestWebhook = async () => {
    if (!draft.discordWebhookUrl.trim()) return;
    setTestingWebhook(true);
    setStatusMsg(null);
    try {
      await sendDiscordNotification(draft.discordWebhookUrl, {
        username: "IntLista • Strażnik Lobby",
        embeds: [
          {
            title: "✅ Połączenie z Discordem działa!",
            description: `Konfiguracja przetestowana przez **${
              draft.authorName || "Członka Ekipy"
            }**. Nowe wpisy na Int Liście będą pojawiać się tutaj automatycznie.`,
            color: 0xc89b3c,
          },
        ],
      });
      setStatusMsg({
        type: "ok",
        text: "Wysłano testową wiadomość na kanał Discord!",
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
    <div className="space-y-5 max-w-3xl">
      {/* KARTA 1: Błyskawiczny start dla znajomych (Kod Ekipy) */}
      <div className="rounded-2xl p-5 bg-gradient-to-br from-amber-500/10 via-[#0E1526] to-[#0B101D] border border-amber-500/35 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">
              Szybka konfiguracja dla znajomych (1-klikowy Kod Ekipy)
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCopyInviteCode}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-xs font-bold text-amber-200 flex items-center gap-1.5 transition"
          >
            {copiedCode ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Skopiowano Kod dla znajomych!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Wygeneruj i skopiuj Kod Ekipy</span>
              </>
            )}
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Dostałeś kod <span className="font-mono-code text-amber-300">INTLIST1:...</span> od znajomego na Discordzie? Wklej go poniżej, aby od razu podpiąć się pod Waszą wspólną bazę bez ręcznego kopiowania kluczy:
        </p>

        <div className="flex gap-2">
          <input
            type="text"
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value)}
            placeholder="Wklej tutaj kod INTLIST1:eyJ..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-white font-mono-code"
          />
          <button
            type="button"
            onClick={() => void handleApplyInviteCode()}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition shrink-0"
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>Wczytaj Kod</span>
          </button>
        </div>
      </div>

      {/* KARTA 2: Szczegóły profilu, bazy Supabase i Discorda */}
      <form
        onSubmit={handleSaveForm}
        className="rounded-2xl p-5 bg-[#0E1526] border border-slate-800 space-y-5"
      >
        {/* Profil gracza */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <User className="w-4 h-4" />
            Twój podpis w ekipie
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Twoja ksywka (widoczna przy dodanych przez Ciebie notatkach)
              </label>
              <input
                type="text"
                value={draft.authorName}
                onChange={(e) =>
                  setDraft({ ...draft, authorName: e.target.value })
                }
                placeholder="np. Vaxer"
                className="w-full px-3.5 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white"
              />
            </div>

            <div className="space-y-2 pt-2 sm:pt-4">
              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.autoOverlayEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, autoOverlayEnabled: e.target.checked })
                  }
                  className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
                />
                <span>Automatycznie pokazuj wyskakujący Overlay w Champ Selecie</span>
              </label>

              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.soundEnabled}
                    onChange={(e) =>
                      setDraft({ ...draft, soundEnabled: e.target.checked })
                    }
                    className="rounded border-slate-600 bg-slate-900 text-amber-500 focus:ring-amber-500"
                  />
                  <span>Sygnał dźwiękowy ostrzeżenia</span>
                </label>

                <button
                  type="button"
                  onClick={() => playAlertTone(3)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-300 flex items-center gap-1"
                >
                  <Volume2 className="w-3 h-3" />
                  Test dźwięku
                </button>
              </div>
            </div>
          </div>
        </div>

        <hr className="border-slate-800" />

        {/* Baza danych Supabase */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
            <Database className="w-4 h-4" />
            Wspólna baza Supabase (wypełnia tylko założyciel projektu)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Supabase Project URL
              </label>
              <input
                type="url"
                value={draft.supabaseUrl}
                onChange={(e) =>
                  setDraft({ ...draft, supabaseUrl: e.target.value })
                }
                placeholder="https://xyzcompany.supabase.co"
                className="w-full px-3 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white font-mono-code"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                <KeyRound className="w-3 h-3 text-amber-400" />
                Hasło Ekipy (team_secret z pliku schema.sql)
              </label>
              <input
                type="password"
                value={draft.teamSecret}
                onChange={(e) =>
                  setDraft({ ...draft, teamSecret: e.target.value })
                }
                placeholder="twoje-tajne-haslo-ekipy"
                className="w-full px-3 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-white font-mono-code"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Supabase Anon / Publishable Key
            </label>
            <input
              type="password"
              value={draft.supabaseAnonKey}
              onChange={(e) =>
                setDraft({ ...draft, supabaseAnonKey: e.target.value })
              }
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="w-full px-3 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white font-mono-code"
            />
          </div>
        </div>

        <hr className="border-slate-800" />

        {/* Opcjonalny Discord Webhook */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
            <Bell className="w-4 h-4" />
            Powiadomienia na Discordzie (opcjonalny Webhook)
          </h3>
          <div className="flex gap-2">
            <input
              type="url"
              value={draft.discordWebhookUrl}
              onChange={(e) =>
                setDraft({ ...draft, discordWebhookUrl: e.target.value })
              }
              placeholder="https://discord.com/api/webhooks/..."
              className="flex-1 px-3 py-2 rounded-lg bg-[#070A12] border border-slate-700 focus:border-indigo-400 focus:outline-none text-xs text-white font-mono-code"
            />
            <button
              type="button"
              disabled={!draft.discordWebhookUrl.trim() || testingWebhook}
              onClick={() => void handleTestWebhook()}
              className="px-3 py-2 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-xs font-bold text-indigo-200 flex items-center gap-1.5 disabled:opacity-40 transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Test Discord</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
              statusMsg.type === "ok"
                ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-200"
                : "bg-rose-950/60 border-rose-500/40 text-rose-200"
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold text-xs shadow-hextech transition"
          >
            Zapisz ustawienia
          </button>
        </div>
      </form>
    </div>
  );
};
