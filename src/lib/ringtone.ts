"use client";

/**
 * Incoming-call ringtone generated with Web Audio (no audio asset needed).
 * Browsers only allow sound after a user gesture, so unlockAudio() is called when the creator
 * taps "受付開始". Background tabs / locked phones may not play sound at all (OS restriction).
 */
let ctx: AudioContext | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

export function unlockAudio(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    // ignore
  }
}

function beep(at: number, freq: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.4);
}

export function startRinging(): void {
  if (timer) return;
  const ring = () => {
    if (ctx && ctx.state === "running") {
      const t = ctx.currentTime;
      beep(t, 880);
      beep(t + 0.45, 660);
    }
    if ("vibrate" in navigator) navigator.vibrate?.([300, 150, 300]);
  };
  ring();
  timer = setInterval(ring, 2000);
}

export function stopRinging(): void {
  if (timer) clearInterval(timer);
  timer = null;
  if ("vibrate" in navigator) navigator.vibrate?.(0);
}
