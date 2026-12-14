import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import useThemeStore from "../store/themeStore";
import useUserStore from "../store/useUserStore";
import useLayoutStore from "../store/LayoutStore";
import useFriendStore from "../store/useFriendStore";
import {
  LuCircleDot,
  LuMessageSquare,
  LuMoon,
  LuPhone,
  LuSettings,
  LuSparkles,
  LuSun,
  LuUser,
  LuUserPlus,
} from "react-icons/lu";
import AuroraLogo from "./AuroraLogo";

const Sidebar = () => {
  const location = useLocation();
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const { theme, setTheme } = useThemeStore();
  const { user } = useUserStore();
  const { activeTab, setActiveTab, selectedContact } = useLayoutStore();
  const { incomingRequests, openFriendsModal } = useFriendStore();

  const isDark = theme === "dark";

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    if (location.pathname === "/") {
      setActiveTab("chats");
    } else if (location.pathname === "/ai") {
      setActiveTab("ai");
    } else if (location.pathname === "/calls") {
      setActiveTab("calls");
    } else if (location.pathname === "/status") {
      setActiveTab("status");
    } else if (location.pathname === "/user-profile") {
      setActiveTab("profile");
    } else if (location.pathname === "/setting") {
      setActiveTab("setting");
    }
  }, [location, setActiveTab]);

  if (isMobile && selectedContact) {
    return null;
  }

  const navItemClass = (isActive) =>
    `group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-150 focus:outline-none ${
      isActive
        ? isDark
          ? "bg-indigo-500/15 text-indigo-400 ring-1 ring-inset ring-indigo-500/30"
          : "bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-200/80"
        : isDark
          ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800/80"
          : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
    }`;

  const renderTooltip = (label) =>
    !isMobile && (
      <span
        className={`pointer-events-none absolute left-[calc(100%+10px)] top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap opacity-0 translate-x-[-4px] group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-lg border ${
          isDark
            ? "bg-slate-900 border-slate-700/90 text-slate-100"
            : "bg-slate-900 border-slate-800 text-white"
        }`}
      >
        {label}
      </span>
    );

  const renderActiveBar = (isActive) =>
    !isMobile &&
    isActive && (
      <span className="absolute -left-[13px] top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-indigo-500" />
    );

  const SidebarContent = (
    <>
      {!isMobile && (
        <Link
          to="/"
          className="mb-6 focus:outline-none transition-transform duration-150 hover:scale-105"
          title="Aurora Messenger"
        >
          <AuroraLogo size={38} />
        </Link>
      )}

      <div
        className={`flex ${
          isMobile
            ? "flex-row items-center justify-around w-full"
            : "flex-col items-center gap-2"
        }`}
      >
        <Link to="/" className={navItemClass(activeTab === "chats")}>
          {renderActiveBar(activeTab === "chats")}
          <LuMessageSquare className="h-[19px] w-[19px] stroke-[1.9]" />
          {renderTooltip("Messages")}
        </Link>

        <Link to="/ai" className={navItemClass(activeTab === "ai")}>
          {renderActiveBar(activeTab === "ai")}
          <LuSparkles className="h-[19px] w-[19px] stroke-[1.9]" />
          {renderTooltip("Aurora AI")}
        </Link>

        <Link to="/calls" className={navItemClass(activeTab === "calls")}>
          {renderActiveBar(activeTab === "calls")}
          <LuPhone className="h-[18px] w-[18px] stroke-[1.9]" />
          {renderTooltip("Calls")}
        </Link>

        <Link to="/status" className={navItemClass(activeTab === "status")}>
          {renderActiveBar(activeTab === "status")}
          <LuCircleDot className="h-[19px] w-[19px] stroke-[1.9]" />
          {renderTooltip("Stories")}
        </Link>

        <button
          type="button"
          onClick={() =>
            openFriendsModal(
              incomingRequests.length > 0 ? "requests" : "discover",
            )
          }
          className={navItemClass(false)}
        >
          <LuUserPlus className="h-[19px] w-[19px] stroke-[1.9]" />
          {incomingRequests.length > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-slate-950">
              {incomingRequests.length}
            </span>
          )}
          {renderTooltip("Friends")}
        </button>

        {isMobile && (
          <>
            <Link
              to="/user-profile"
              className={navItemClass(activeTab === "profile")}
              title="Profile"
            >
              {user?.profilePicture ? (
                <img
                  src={user.profilePicture}
                  alt={user?.username || "Profile"}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <LuUser className="h-5 w-5" />
              )}
            </Link>

            <Link
              to="/setting"
              className={navItemClass(activeTab === "setting")}
              title="Settings"
            >
              <LuSettings className="h-[19px] w-[19px]" />
            </Link>
          </>
        )}
      </div>

      {!isMobile && <div className="flex-grow" />}

      {!isMobile && (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className={navItemClass(false)}
          >
            {isDark ? (
              <LuSun className="h-[18px] w-[18px] text-amber-400 stroke-[1.9]" />
            ) : (
              <LuMoon className="h-[18px] w-[18px] stroke-[1.9]" />
            )}
            {renderTooltip(isDark ? "Light mode" : "Dark mode")}
          </button>

          <Link to="/setting" className={navItemClass(activeTab === "setting")}>
            {renderActiveBar(activeTab === "setting")}
            <LuSettings className="h-[19px] w-[19px] stroke-[1.9]" />
            {renderTooltip("Settings")}
          </Link>

          <div
            className={`w-6 h-px my-1 ${
              isDark ? "bg-slate-800" : "bg-slate-200"
            }`}
          />

          <Link
            to="/user-profile"
            className={`group relative rounded-full p-0.5 transition ${
              activeTab === "profile"
                ? "ring-2 ring-indigo-500"
                : "hover:ring-2 hover:ring-slate-500/40"
            }`}
          >
            {user?.profilePicture ? (
              <img
                src={user.profilePicture}
                alt={user?.username || "Profile"}
                className="h-8 w-8 rounded-full object-cover"
              />
            ) : (
              <div
                className={`h-8 w-8 rounded-full flex items-center justify-center ${
                  isDark
                    ? "bg-slate-800 text-slate-300"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                <LuUser className="h-4 w-4" />
              </div>
            )}
            <span
              className={`absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 rounded-full ${
                isDark ? "border-slate-950" : "border-white"
              }`}
            />
            {renderTooltip(user?.username || "Profile")}
          </Link>
        </div>
      )}
    </>
  );

  return (
    <aside
      className={`${
        isMobile
          ? "fixed bottom-0 left-0 right-0 h-16 border-t z-40 px-2"
          : "w-[68px] h-[100dvh] border-r py-4 shrink-0"
      } ${
        isDark
          ? "bg-slate-950 border-slate-800/90"
          : "bg-white border-slate-200/90"
      } flex items-center ${
        isMobile ? "flex-row justify-around" : "flex-col justify-between"
      }`}
    >
      {SidebarContent}
    </aside>
  );
};

export default Sidebar;
