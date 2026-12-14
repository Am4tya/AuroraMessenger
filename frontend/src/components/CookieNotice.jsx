import React, { useState } from "react";
import { FaCookieBite, FaShieldAlt } from "react-icons/fa";
import useThemeStore from "../store/themeStore";

const COOKIE_NAME = "aurora_cookie_consent";

const hasCookieConsent = () => {
  if (typeof document === "undefined") return true;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${COOKIE_NAME}=accepted`));
};

const CookieNotice = () => {
  const [visible, setVisible] = useState(() => !hasCookieConsent());
  const { theme } = useThemeStore();
  const isDark = theme === "dark";

  if (!visible) return null;

  const handleAccept = () => {
    const secureFlag =
      window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${COOKIE_NAME}=accepted; max-age=31536000; path=/; SameSite=Lax${secureFlag}`;
    setVisible(false);
  };

  return (
    <div className="fixed bottom-20 md:bottom-4 right-4 left-4 sm:left-auto z-40 sm:max-w-sm">
      <div
        className={`p-3.5 rounded-2xl border shadow-2xl backdrop-blur-md flex items-start gap-3 ${
          isDark
            ? "bg-slate-900/95 border-slate-700/80 text-slate-100"
            : "bg-white/95 border-slate-200 text-slate-800"
        }`}
      >
        <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center shrink-0">
          <FaCookieBite className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold flex items-center gap-1.5">
            <FaShieldAlt className="w-3 h-3 text-emerald-500" />
            Essential Cookies &amp; Secure Sessions
          </p>
          <p
            className={`text-[11px] leading-relaxed mt-0.5 ${
              isDark ? "text-slate-400" : "text-slate-500"
            }`}
          >
            Aurora uses HttpOnly session cookies strictly for authentication and
            device session security. Zero tracking or ad cookies.
          </p>
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={handleAccept}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-[11px] font-semibold shadow-sm transition"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CookieNotice;
