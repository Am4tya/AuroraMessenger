import useSettingsStore from "../store/useSettingsStore";

let activeAudioCtx = null;
let activeInterval = null;
let activeToneType = null; // "incoming" | "outgoing" | null

const getOrCreateAudioContext = () => {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!activeAudioCtx || activeAudioCtx.state === "closed") {
    activeAudioCtx = new AudioCtx();
  }
  if (activeAudioCtx.state === "suspended") {
    activeAudioCtx.resume().catch(() => {});
  }
  return activeAudioCtx;
};

export const stopCallTones = () => {
  if (activeInterval) {
    clearInterval(activeInterval);
    activeInterval = null;
  }
  activeToneType = null;
  if (activeAudioCtx && activeAudioCtx.state !== "closed") {
    activeAudioCtx.close().catch(() => {});
    activeAudioCtx = null;
  }
};

// Gentle modern Aurora harmonic arpeggio for incoming calls
const playIncomingPulse = () => {
  try {
    if (!useSettingsStore.getState().soundEnabled) {
      stopCallTones();
      return;
    }
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77]; // C5 - E5 - G5 - B5

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.48);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  } catch {
    // Ignore autoplay restrictions before user gesture
  }
};

// Subtle soft dual-tone ringback for outgoing calls
const playOutgoingPulse = () => {
  try {
    if (!useSettingsStore.getState().soundEnabled) {
      stopCallTones();
      return;
    }
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [440, 480];
    freqs.forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.028, now + 0.05);
      gain.gain.setValueAtTime(0.028, now + 0.85);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.0);
    });
  } catch {
    // Ignore audio context errors
  }
};

export const startIncomingRingtone = () => {
  if (!useSettingsStore.getState().soundEnabled) return;
  if (activeToneType === "incoming") return;
  stopCallTones();
  activeToneType = "incoming";
  playIncomingPulse();
  activeInterval = setInterval(playIncomingPulse, 2300);
};

export const startOutgoingDialTone = () => {
  if (!useSettingsStore.getState().soundEnabled) return;
  if (activeToneType === "outgoing") return;
  stopCallTones();
  activeToneType = "outgoing";
  playOutgoingPulse();
  activeInterval = setInterval(playOutgoingPulse, 3000);
};
