import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  FaArrowDown,
  FaArrowUp,
  FaPhoneAlt,
  FaPhoneSlash,
  FaVideo,
} from "react-icons/fa";
import { LuRefreshCw, LuSearch, LuX } from "react-icons/lu";
import { toast } from "react-toastify";
import Layout from "../../components/Layout";
import axiosInstance from "../../services/url.service";
import useThemeStore from "../../store/themeStore";
import useLayoutStore from "../../store/LayoutStore";
import useFriendStore from "../../store/useFriendStore";
import { useChatStore } from "../../store/chatStore";
import useVideoCallStore from "../../store/videoCallStore";
import formatTimestamp from "../../utils/formatTime";

const formatDurationShort = (seconds) => {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
};

const Calls = () => {
  const { theme } = useThemeStore();
  const isDark = theme === "dark";
  const { setSelectedContact } = useLayoutStore();
  const { contacts } = useFriendStore();
  const { isUserOnline } = useChatStore();
  const { callStatus } = useVideoCallStore();

  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all"); // all | missed | incoming | outgoing

  const fetchCallHistory = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const { data } = await axiosInstance.get("/chats/calls");
      if (data?.status === "success") {
        setCalls(data.data || []);
      }
    } catch (error) {
      console.error("Failed to fetch call history", error);
      if (!silent) toast.error("Could not load call history");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCallHistory(false);
  }, [fetchCallHistory]);

  // Refresh call history right after any call concludes
  useEffect(() => {
    if (callStatus === "idle") {
      fetchCallHistory(true);
    }
  }, [callStatus, fetchCallHistory]);

  const counts = useMemo(() => {
    const missed = calls.filter(
      (c) => c.status === "missed" || c.status === "rejected",
    ).length;
    const completed = calls.filter((c) => c.status === "completed").length;
    return { total: calls.length, missed, completed };
  }, [calls]);

  const filteredCalls = useMemo(() => {
    return calls.filter((entry) => {
      if (
        search.trim() &&
        !entry.peer?.username?.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (filter === "missed") {
        return entry.status === "missed" || entry.status === "rejected";
      }
      if (filter === "incoming") return entry.direction === "incoming";
      if (filter === "outgoing") return entry.direction === "outgoing";
      return true;
    });
  }, [calls, search, filter]);

  const handleRedial = (e, peer, type) => {
    e.stopPropagation();
    if (!peer?._id) return;
    const { initiateCall } = useVideoCallStore.getState();
    if (initiateCall) {
      initiateCall(peer._id, peer.username, peer.profilePicture, type);
    }
  };

  const handleOpenChat = (peer) => {
    if (!peer?._id) return;
    const existing = contacts.find((c) => !c.isGroup && c._id === peer._id);
    setSelectedContact(
      existing || {
        ...peer,
        conversation: null,
      },
    );
  };

  return (
    <Layout>
      <div
        className={`w-full border-r h-full flex flex-col ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[18px] font-semibold tracking-tight">Calls</h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums ${
                isDark
                  ? "bg-slate-800 text-slate-400"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {counts.total}
            </span>
          </div>

          <button
            type="button"
            onClick={() => fetchCallHistory(true)}
            disabled={refreshing}
            className={`p-2 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title="Refresh call history"
          >
            <LuRefreshCw
              className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        {/* Mini Summary Strip */}
        <div className="px-3.5 pb-2.5 grid grid-cols-3 gap-2">
          <div
            className={`px-3 py-2 rounded-xl border ${
              isDark
                ? "bg-slate-950/50 border-slate-800/90"
                : "bg-slate-50 border-slate-200/80"
            }`}
          >
            <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Total
            </p>
            <p className="text-base font-semibold tabular-nums mt-0.5">
              {counts.total}
            </p>
          </div>
          <div
            className={`px-3 py-2 rounded-xl border ${
              isDark
                ? "bg-slate-950/50 border-slate-800/90"
                : "bg-slate-50 border-slate-200/80"
            }`}
          >
            <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Connected
            </p>
            <p className="text-base font-semibold tabular-nums text-emerald-500 mt-0.5">
              {counts.completed}
            </p>
          </div>
          <div
            className={`px-3 py-2 rounded-xl border ${
              isDark
                ? "bg-slate-950/50 border-slate-800/90"
                : "bg-slate-50 border-slate-200/80"
            }`}
          >
            <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
              Missed
            </p>
            <p className="text-base font-semibold tabular-nums text-rose-500 mt-0.5">
              {counts.missed}
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="px-3.5 pb-2.5">
          <div className="relative">
            <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search call logs..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`w-full pl-9 pr-8 py-2 rounded-xl text-[13px] border focus:outline-none transition ${
                isDark
                  ? "bg-slate-950/60 text-slate-100 border-slate-800 focus:border-indigo-500/60 placeholder-slate-500"
                  : "bg-slate-100/90 text-slate-900 border-transparent focus:border-slate-300 focus:bg-white placeholder-slate-400"
              }`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-slate-400 hover:text-slate-200 transition"
                title="Clear search"
              >
                <LuX className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="px-3.5 pb-2.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {[
            { id: "all", label: "All" },
            { id: "missed", label: "Missed" },
            { id: "incoming", label: "Incoming" },
            { id: "outgoing", label: "Outgoing" },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition shrink-0 ${
                filter === pill.id
                  ? isDark
                    ? "bg-slate-800 text-slate-100"
                    : "bg-slate-900 text-white"
                  : isDark
                    ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Calls List */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
          {loading ? (
            <div className="py-12 text-center text-xs opacity-60">
              Loading call history...
            </div>
          ) : filteredCalls.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${
                  isDark
                    ? "bg-slate-800 text-indigo-400"
                    : "bg-indigo-50 text-indigo-600"
                }`}
              >
                <FaPhoneAlt className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold mb-1">
                {calls.length === 0 ? "No calls yet" : "No matching calls"}
              </p>
              <p
                className={`text-xs ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {calls.length === 0
                  ? "Voice and video calls you place or receive on Aurora will show up here with 1-click redial."
                  : "Try switching filters or clearing your search."}
              </p>
            </div>
          ) : (
            filteredCalls.map((entry) => {
              const peer = entry.peer;
              const online = peer?._id && isUserOnline(peer._id);
              const isMissedOrDeclined =
                entry.status === "missed" || entry.status === "rejected";
              const isOutgoing = entry.direction === "outgoing";
              const durationText = formatDurationShort(entry.duration);

              const statusText =
                entry.status === "completed"
                  ? `${entry.callType === "audio" ? "Voice" : "Video"}${
                      durationText ? ` · ${durationText}` : ""
                    }`
                  : entry.status === "rejected"
                    ? "Declined"
                    : isOutgoing
                      ? "No answer"
                      : "Missed";

              return (
                <motion.div
                  key={entry._id}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => handleOpenChat(peer)}
                  className={`p-3 rounded-2xl flex items-center justify-between gap-2.5 cursor-pointer transition ${
                    isDark
                      ? "hover:bg-slate-800/70 border border-transparent"
                      : "hover:bg-slate-50 border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative shrink-0">
                      <img
                        src={peer?.profilePicture}
                        alt={peer?.username || "User"}
                        className="w-11 h-11 rounded-full object-cover"
                      />
                      {online && (
                        <span
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 ${
                            isDark ? "border-slate-900" : "border-white"
                          }`}
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isMissedOrDeclined && !isOutgoing
                            ? "text-rose-500"
                            : isDark
                              ? "text-white"
                              : "text-slate-900"
                        }`}
                      >
                        {peer?.username || "Aurora User"}
                      </p>

                      <div className="flex items-center gap-1.5 mt-0.5 text-xs">
                        {isMissedOrDeclined ? (
                          <FaPhoneSlash className="w-3 h-3 text-rose-500 shrink-0" />
                        ) : isOutgoing ? (
                          <FaArrowUp className="w-2.5 h-2.5 text-indigo-400 rotate-45 shrink-0" />
                        ) : (
                          <FaArrowDown className="w-2.5 h-2.5 text-emerald-500 rotate-45 shrink-0" />
                        )}
                        <span
                          className={`truncate ${
                            isMissedOrDeclined
                              ? "text-rose-400"
                              : isDark
                                ? "text-slate-400"
                                : "text-slate-500"
                          }`}
                        >
                          {statusText}
                        </span>
                        <span className="opacity-40">·</span>
                        <span className="text-[11px] opacity-60 shrink-0">
                          {formatTimestamp(entry.createdAt)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 1-Click Redial Controls */}
                  {peer?._id && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleRedial(e, peer, "audio")}
                        className={`p-2 rounded-xl transition ${
                          isDark
                            ? "bg-teal-500/10 hover:bg-teal-500/20 text-teal-400"
                            : "bg-teal-50 hover:bg-teal-100 text-teal-600"
                        }`}
                        title={`Voice call ${peer.username}`}
                      >
                        <FaPhoneAlt className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleRedial(e, peer, "video")}
                        className={`p-2 rounded-xl transition ${
                          isDark
                            ? "bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400"
                            : "bg-indigo-50 hover:bg-indigo-100 text-indigo-600"
                        }`}
                        title={`Video call ${peer.username}`}
                      >
                        <FaVideo className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </motion.div>
              );
            })
          )}
        </div>
      </div>
    </Layout>
  );
};

export default Calls;
