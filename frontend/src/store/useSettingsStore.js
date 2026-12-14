import { create } from "zustand";
import { persist } from "zustand/middleware";

export const BUBBLE_THEMES = {
  aurora: {
    id: "aurora",
    name: "Aurora",
    bubbleClass:
      "bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/15",
    swatch: "from-indigo-600 to-violet-600",
  },
  ocean: {
    id: "ocean",
    name: "Ocean",
    bubbleClass:
      "bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/15",
    swatch: "from-sky-500 to-blue-600",
  },
  emerald: {
    id: "emerald",
    name: "Emerald",
    bubbleClass:
      "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/15",
    swatch: "from-emerald-500 to-teal-600",
  },
  sunset: {
    id: "sunset",
    name: "Sunset",
    bubbleClass:
      "bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-md shadow-rose-500/15",
    swatch: "from-rose-500 to-orange-500",
  },
  midnight: {
    id: "midnight",
    name: "Midnight",
    bubbleClass:
      "bg-gradient-to-br from-slate-700 to-indigo-800 text-white shadow-md shadow-slate-700/20",
    swatch: "from-slate-700 to-indigo-800",
  },
};

export const FONT_SIZE_CLASSES = {
  small: "text-xs",
  medium: "text-sm",
  large: "text-base",
};

// Zero-dependency crisp Aurora Web Audio chime
export const playAuroraChime = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 gentle chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);

      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });
  } catch {
    // Ignore audio context autoplay errors
  }
};

export const triggerDesktopNotification = (title, body, icon) => {
  try {
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "granted" &&
      document.hidden
    ) {
      new Notification(title, { body, icon });
    }
  } catch {
    // Ignore notification errors
  }
};

const useSettingsStore = create(
  persist(
    (set) => ({
      // Appearance
      bubbleTheme: "aurora", // aurora | ocean | emerald | sunset | midnight
      chatWallpaper: "dots", // dots | minimal | glow
      fontSize: "medium", // small | medium | large
      compactMode: false,

      // Notifications
      soundEnabled: true,
      desktopNotifications: false,
      friendAlerts: true,

      // Chat behavior
      enterToSend: true,

      // Setters
      setBubbleTheme: (bubbleTheme) => set({ bubbleTheme }),
      setChatWallpaper: (chatWallpaper) => set({ chatWallpaper }),
      setFontSize: (fontSize) => set({ fontSize }),
      setCompactMode: (compactMode) => set({ compactMode }),
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
      setDesktopNotifications: (desktopNotifications) =>
        set({ desktopNotifications }),
      setFriendAlerts: (friendAlerts) => set({ friendAlerts }),
      setEnterToSend: (enterToSend) => set({ enterToSend }),

      resetDefaults: () =>
        set({
          bubbleTheme: "aurora",
          chatWallpaper: "dots",
          fontSize: "medium",
          compactMode: false,
          soundEnabled: true,
          desktopNotifications: false,
          friendAlerts: true,
          enterToSend: true,
        }),
    }),
    {
      name: "aurora-settings-storage",
    },
  ),
);

export default useSettingsStore;
