import React from "react";
import { motion } from "framer-motion";
import {
  FaCalendarAlt,
  FaCamera,
  FaFileAlt,
  FaHeadphones,
  FaImages,
  FaPoll,
  FaSmileBeam,
  FaUserCircle,
} from "react-icons/fa";

const ATTACH_ITEMS = [
  {
    id: "media",
    label: "Media",
    sub: "Photos & video",
    icon: FaImages,
    gradient: "from-indigo-500 to-violet-600",
    shadow: "shadow-indigo-500/25",
  },
  {
    id: "document",
    label: "Files",
    sub: "PDF, docs, zip",
    icon: FaFileAlt,
    gradient: "from-sky-500 to-blue-600",
    shadow: "shadow-sky-500/25",
  },
  {
    id: "camera",
    label: "Camera",
    sub: "Live snap",
    icon: FaCamera,
    gradient: "from-rose-500 to-pink-600",
    shadow: "shadow-rose-500/25",
  },
  {
    id: "audio",
    label: "Audio",
    sub: "Voice & music",
    icon: FaHeadphones,
    gradient: "from-amber-500 to-orange-500",
    shadow: "shadow-amber-500/25",
  },
  {
    id: "poll",
    label: "Poll",
    sub: "Live vote",
    icon: FaPoll,
    gradient: "from-emerald-500 to-teal-600",
    shadow: "shadow-emerald-500/25",
  },
  {
    id: "event",
    label: "Event",
    sub: "Schedule",
    icon: FaCalendarAlt,
    gradient: "from-fuchsia-500 to-purple-600",
    shadow: "shadow-fuchsia-500/25",
  },
  {
    id: "contact",
    label: "Contact",
    sub: "Share friend",
    icon: FaUserCircle,
    gradient: "from-cyan-500 to-indigo-500",
    shadow: "shadow-cyan-500/25",
  },
  {
    id: "sticker",
    label: "Stickers",
    sub: "Aurora pack",
    icon: FaSmileBeam,
    gradient: "from-teal-400 to-emerald-500",
    shadow: "shadow-teal-500/25",
  },
];

const AuroraAttachTray = ({ theme, onSelect }) => {
  const isDark = theme === "dark";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.96 }}
      transition={{ duration: 0.18 }}
      className={`absolute bottom-full left-0 mb-3 w-[308px] sm:w-[344px] rounded-3xl p-3.5 shadow-2xl border backdrop-blur-xl z-50 ${
        isDark
          ? "bg-slate-900/95 border-slate-700/80 text-white"
          : "bg-white/95 border-slate-200/90 text-slate-900"
      }`}
    >
      <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-slate-500/15">
        <span className="text-[11px] font-bold uppercase tracking-wider bg-gradient-to-r from-indigo-500 via-violet-500 to-teal-400 bg-clip-text text-transparent">
          Aurora Share Hub
        </span>
        <span className="text-[10px] opacity-50">Choose an action</span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {ATTACH_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => onSelect(item.id)}
              className={`flex flex-col items-center justify-center p-2.5 rounded-2xl transition text-center ${
                isDark
                  ? "hover:bg-slate-800/90 bg-slate-800/40"
                  : "hover:bg-slate-100/90 bg-slate-50/70"
              }`}
            >
              <div
                className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${item.gradient} text-white flex items-center justify-center shadow-md ${item.shadow} mb-1.5`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-semibold leading-tight">
                {item.label}
              </span>
              <span className="text-[9px] opacity-50 leading-tight mt-0.5 hidden sm:block">
                {item.sub}
              </span>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
};

export default AuroraAttachTray;
