import React from "react";
import { motion } from "framer-motion";
import AuroraLogo from "../components/AuroraLogo";

export default function Loader({ progress = 0 }) {
  return (
    <div className="fixed inset-0 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 flex flex-col items-center justify-center z-50">
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, type: "spring", stiffness: 240, damping: 20 }}
        className="p-5 rounded-3xl bg-white/10 backdrop-blur-xl border border-white/15 shadow-2xl mb-6"
      >
        <AuroraLogo size={68} />
      </motion.div>

      <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-indigo-300 via-violet-300 to-teal-300 bg-clip-text text-transparent mb-4">
        Aurora
      </h1>

      <div className="w-56 bg-white/15 rounded-full h-1.5 overflow-hidden mb-3">
        <motion.div
          className="bg-gradient-to-r from-indigo-500 via-violet-500 to-teal-400 h-full rounded-full"
          initial={{ width: "20%" }}
          animate={{ width: progress > 0 ? `${progress}%` : "85%" }}
          transition={{ duration: 0.8, ease: "easeInOut" }}
        />
      </div>

      <p className="text-slate-400 text-xs tracking-wide uppercase">
        {progress > 0 ? `Loading ${progress}%` : "Connecting securely..."}
      </p>
    </div>
  );
}
