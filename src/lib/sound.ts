import { SeverityLevel } from "../types";

export function playAlertTone(severity: SeverityLevel): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      severity >= 3
        ? [
            { freq: 587.33, start: 0, dur: 0.11, type: "sawtooth" as OscillatorType },
            { freq: 880.0, start: 0.12, dur: 0.11, type: "sawtooth" as OscillatorType },
            { freq: 587.33, start: 0.25, dur: 0.11, type: "sawtooth" as OscillatorType },
            { freq: 1046.5, start: 0.38, dur: 0.26, type: "triangle" as OscillatorType },
          ]
        : [
            { freq: 523.25, start: 0, dur: 0.12, type: "triangle" as OscillatorType },
            { freq: 659.25, start: 0.14, dur: 0.22, type: "triangle" as OscillatorType },
          ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type;
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }

    setTimeout(() => {
      void ctx.close();
    }, 900);
  } catch {
    // Ignoruj błędy polityki autoplay przeglądarki
  }
}

export function playSnipeTone(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, start: 0, dur: 0.09 },
      { freq: 880.0, start: 0.1, dur: 0.09 },
      { freq: 1318.51, start: 0.2, dur: 0.22 },
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.16, now + n.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }

    setTimeout(() => {
      void ctx.close();
    }, 700);
  } catch {
    // Ignoruj błędy polityki autoplay przeglądarki
  }
}
