import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  FaCheck,
  FaCommentDots,
  FaSearch,
  FaTimes,
  FaUserCheck,
  FaUserFriends,
  FaUserMinus,
  FaUserPlus,
} from "react-icons/fa";
import useFriendStore from "../store/useFriendStore";
import useThemeStore from "../store/themeStore";
import useLayoutStore from "../store/LayoutStore";

const FindFriendsModal = () => {
  const navigate = useNavigate();
  const { theme } = useThemeStore();
  const setSelectedContact = useLayoutStore(
    (state) => state.setSelectedContact,
  );

  const {
    isFriendsModalOpen,
    closeFriendsModal,
    activeModalTab,
    setActiveModalTab,
    friends,
    incomingRequests,
    sentRequests,
    searchResults,
    searching,
    contacts,
    searchUsers,
    fetchFriendsOverview,
    sendFriendRequest,
    acceptFriendRequest,
    declineFriendRequest,
    removeFriend,
  } = useFriendStore();

  const [query, setQuery] = useState("");
  const isDark = theme === "dark";

  useEffect(() => {
    if (!isFriendsModalOpen) return;
    fetchFriendsOverview();
  }, [isFriendsModalOpen, fetchFriendsOverview]);

  useEffect(() => {
    if (!isFriendsModalOpen) return;
    const timer = setTimeout(() => {
      searchUsers(query);
    }, 220);
    return () => clearTimeout(timer);
  }, [query, isFriendsModalOpen, searchUsers]);

  const handleStartChat = (person) => {
    const existing = contacts.find((c) => c._id === person._id);
    setSelectedContact(existing || { ...person, conversation: null });
    closeFriendsModal();
    navigate("/");
  };

  return (
    <AnimatePresence>
      {isFriendsModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={closeFriendsModal}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-3xl shadow-2xl border overflow-hidden flex flex-col max-h-[82vh] ${
              isDark
                ? "bg-slate-900 border-slate-800 text-white"
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            {/* Header */}
            <div
              className={`px-6 py-4 flex items-center justify-between border-b ${
                isDark ? "border-slate-800" : "border-slate-100"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
                  <FaUserFriends className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold leading-tight">
                    People &amp; Friends
                  </h2>
                  <p
                    className={`text-xs ${
                      isDark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    Search by name, email, or phone number
                  </p>
                </div>
              </div>
              <button
                onClick={closeFriendsModal}
                className={`p-2 rounded-xl transition ${
                  isDark
                    ? "hover:bg-slate-800 text-slate-400"
                    : "hover:bg-slate-100 text-slate-500"
                }`}
              >
                <FaTimes className="w-4 h-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-6 pt-4">
              <div
                className={`grid grid-cols-3 p-1 rounded-2xl ${
                  isDark ? "bg-slate-800" : "bg-slate-100"
                }`}
              >
                <button
                  onClick={() => setActiveModalTab("discover")}
                  className={`py-2 text-xs font-semibold rounded-xl transition ${
                    activeModalTab === "discover"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm"
                      : isDark
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Find People
                </button>
                <button
                  onClick={() => setActiveModalTab("requests")}
                  className={`py-2 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 ${
                    activeModalTab === "requests"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm"
                      : isDark
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Requests
                  {incomingRequests.length > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white font-bold">
                      {incomingRequests.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveModalTab("friends")}
                  className={`py-2 text-xs font-semibold rounded-xl transition ${
                    activeModalTab === "friends"
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm"
                      : isDark
                        ? "text-slate-400 hover:text-white"
                        : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Friends ({friends.length})
                </button>
              </div>
            </div>

            {/* Discover Search Bar */}
            {activeModalTab === "discover" && (
              <div className="px-6 pt-3">
                <div className="relative">
                  <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search username, email, or phone number..."
                    className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      isDark
                        ? "bg-slate-800 border-slate-700 text-white placeholder-slate-400"
                        : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Tab Content */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2.5">
              {/* DISCOVER TAB */}
              {activeModalTab === "discover" && (
                <>
                  {searching ? (
                    <div className="py-10 text-center text-sm opacity-60">
                      Searching people...
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="py-10 text-center text-sm opacity-60">
                      No matching users found. Try searching another name,
                      email, or phone number.
                    </div>
                  ) : (
                    searchResults.map((person) => (
                      <div
                        key={person._id}
                        className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition ${
                          isDark
                            ? "bg-slate-800/50 border-slate-800 hover:border-slate-700"
                            : "bg-slate-50/70 border-slate-100 hover:border-slate-200"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={person.profilePicture}
                            alt={person.username}
                            className="w-11 h-11 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">
                              {person.username}
                            </p>
                            <p
                              className={`text-xs truncate ${
                                isDark ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              {person.email ||
                                (person.phoneNumber
                                  ? `${person.phoneSuffix || ""} ${person.phoneNumber}`
                                  : person.about || "Aurora User")}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-1.5">
                          {person.relationship === "friend" && (
                            <button
                              onClick={() => handleStartChat(person)}
                              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                            >
                              <FaCommentDots className="w-3.5 h-3.5" /> Chat
                            </button>
                          )}

                          {person.relationship === "none" && (
                            <button
                              onClick={() => sendFriendRequest(person._id)}
                              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                            >
                              <FaUserPlus className="w-3.5 h-3.5" /> Add
                            </button>
                          )}

                          {person.relationship === "request_sent" && (
                            <button
                              onClick={() => declineFriendRequest(person._id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                                isDark
                                  ? "bg-slate-700 text-slate-300 hover:bg-slate-600"
                                  : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                              }`}
                            >
                              Pending ×
                            </button>
                          )}

                          {person.relationship === "request_received" && (
                            <>
                              <button
                                onClick={() => acceptFriendRequest(person._id)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <FaCheck className="w-3 h-3" /> Accept
                              </button>
                              <button
                                onClick={() => declineFriendRequest(person._id)}
                                className="p-1.5 rounded-xl bg-rose-500/15 text-rose-500 hover:bg-rose-500/25"
                                title="Decline"
                              >
                                <FaTimes className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}

              {/* REQUESTS TAB */}
              {activeModalTab === "requests" && (
                <div className="space-y-4">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60 mb-2">
                      Incoming Requests ({incomingRequests.length})
                    </h3>
                    {incomingRequests.length === 0 ? (
                      <p className="text-xs opacity-60 py-4 text-center">
                        No pending friend requests right now.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {incomingRequests.map((reqUser) => (
                          <div
                            key={reqUser._id}
                            className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                              isDark
                                ? "bg-slate-800/60 border-slate-800"
                                : "bg-slate-50 border-slate-100"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={reqUser.profilePicture}
                                alt={reqUser.username}
                                className="w-10 h-10 rounded-full object-cover"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate">
                                  {reqUser.username}
                                </p>
                                <p className="text-xs opacity-60 truncate">
                                  {reqUser.email || reqUser.phoneNumber || "Wants to connect"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => acceptFriendRequest(reqUser._id)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
                              >
                                <FaCheck className="w-3 h-3" /> Accept
                              </button>
                              <button
                                onClick={() => declineFriendRequest(reqUser._id)}
                                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold ${
                                  isDark
                                    ? "bg-slate-700 text-slate-300 hover:bg-slate-600"
                                    : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                                }`}
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {sentRequests.length > 0 && (
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider opacity-60 mb-2">
                        Sent Requests ({sentRequests.length})
                      </h3>
                      <div className="space-y-2">
                        {sentRequests.map((sentUser) => (
                          <div
                            key={sentUser._id}
                            className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                              isDark
                                ? "bg-slate-800/40 border-slate-800"
                                : "bg-slate-50 border-slate-100"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={sentUser.profilePicture}
                                alt={sentUser.username}
                                className="w-10 h-10 rounded-full object-cover"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold truncate">
                                  {sentUser.username}
                                </p>
                                <p className="text-xs opacity-60">
                                  Waiting for acceptance
                                </p>
                              </div>
                            </div>
                            <button
                              onClick={() => declineFriendRequest(sentUser._id)}
                              className="px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-xs font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* FRIENDS TAB */}
              {activeModalTab === "friends" && (
                <>
                  {friends.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <FaUserCheck className="w-8 h-8 mx-auto opacity-30" />
                      <p className="text-sm opacity-60">
                        You haven&apos;t added any friends yet.
                      </p>
                      <button
                        onClick={() => setActiveModalTab("discover")}
                        className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
                      >
                        Find People
                      </button>
                    </div>
                  ) : (
                    friends.map((friend) => (
                      <div
                        key={friend._id}
                        className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                          isDark
                            ? "bg-slate-800/50 border-slate-800"
                            : "bg-slate-50/70 border-slate-100"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={friend.profilePicture}
                            alt={friend.username}
                            className="w-11 h-11 rounded-full object-cover"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">
                              {friend.username}
                            </p>
                            <p className="text-xs opacity-60 truncate">
                              {friend.about || friend.email || friend.phoneNumber}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => handleStartChat(friend)}
                            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <FaCommentDots className="w-3.5 h-3.5" /> Message
                          </button>
                          <button
                            onClick={() => removeFriend(friend._id)}
                            className="p-2 rounded-xl bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 transition"
                            title="Remove friend"
                          >
                            <FaUserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default FindFriendsModal;
