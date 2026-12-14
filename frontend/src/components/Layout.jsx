import React, { useEffect, useState } from "react";
import useLayoutStore from "../store/LayoutStore";
import useThemeStore from "../store/themeStore";
import { motion, AnimatePresence } from "framer-motion";
import ChatWindow from "../pages/chatSection/ChatWindow";
import Sidebar from "./Sidebar";
import FindFriendsModal from "./FindFriendsModal";

const Layout = ({
  children,
  isThemeDialogOpen,
  toggleThemeDialog,
  isStatusPreviewOpen,
  statusPreviewContent,
}) => {
  const selectedContact = useLayoutStore((state) => state.selectedContact);
  const setSelectedContact = useLayoutStore(
    (state) => state.setSelectedContact,
  );
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const { theme, setTheme } = useThemeStore();
  const isDark = theme === "dark";

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <div
      className={`h-[100dvh] max-h-[100dvh] overflow-hidden ${
        isDark ? "bg-[#0b1120] text-slate-100" : "bg-slate-50 text-slate-900"
      } flex relative`}
    >
      {!isMobile && <Sidebar />}
      <div
        className={`flex-1 flex overflow-hidden min-w-0 ${isMobile ? "flex-col" : ""}`}
      >
        <AnimatePresence initial={false}>
          {(!selectedContact || !isMobile) && (
            <motion.div
              key="ChatList"
              initial={{ x: isMobile ? "-100%" : 0 }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "tween", duration: 0.2 }}
              className={`w-full md:w-[320px] lg:w-[365px] xl:w-[390px] shrink-0 h-full overflow-hidden ${
                isMobile ? "pb-16" : ""
              }`}
            >
              {children}
            </motion.div>
          )}

          {(selectedContact || !isMobile) && (
            <motion.div
              key="ChatWindow"
              initial={{ x: isMobile ? "100%" : 0 }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween", duration: 0.2 }}
              className="flex-1 min-w-0 h-full"
            >
              <ChatWindow
                selectedContact={selectedContact}
                setSelectedContact={setSelectedContact}
                isMobile={isMobile}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {isMobile && <Sidebar />}

      {/* Global Find & Add Friends Modal */}
      <FindFriendsModal />

      {isThemeDialogOpen && (
        <div
          onClick={toggleThemeDialog}
          className="fixed inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm z-50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${
              isDark
                ? "bg-slate-900 border-slate-800 text-white"
                : "bg-white border-slate-200 text-slate-900"
            } p-6 rounded-3xl shadow-2xl border max-w-sm w-full`}
          >
            <h2 className="text-xl font-bold mb-1">Appearance</h2>
            <p className="text-xs opacity-60 mb-5">
              Choose how Aurora looks on your device
            </p>
            <div className="space-y-2.5">
              <label
                className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer transition ${
                  theme === "light"
                    ? "border-indigo-500 bg-indigo-500/10"
                    : isDark
                      ? "border-slate-800 hover:border-slate-700"
                      : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-3">
                  <input
                    type="radio"
                    value="light"
                    checked={theme === "light"}
                    onChange={() => setTheme("light")}
                    className="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-sm">Light Mode</span>
                </div>
                <span className="w-5 h-5 rounded-full bg-slate-100 border border-slate-300" />
              </label>

              <label
                className={`flex items-center justify-between p-3.5 rounded-2xl border cursor-pointer transition ${
                  theme === "dark"
                    ? "border-indigo-500 bg-indigo-500/10"
                    : isDark
                      ? "border-slate-800 hover:border-slate-700"
                      : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center space-x-3">
                  <input
                    type="radio"
                    value="dark"
                    checked={theme === "dark"}
                    onChange={() => setTheme("dark")}
                    className="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="font-medium text-sm">Dark Mode</span>
                </div>
                <span className="w-5 h-5 rounded-full bg-slate-900 border border-slate-700" />
              </label>
            </div>
            <button
              onClick={toggleThemeDialog}
              className="mt-6 w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold py-2.5 rounded-xl transition"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Status preview */}
      {isStatusPreviewOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/70 z-50">
          {statusPreviewContent}
        </div>
      )}
    </div>
  );
};

export default Layout;
