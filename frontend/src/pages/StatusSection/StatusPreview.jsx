import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaEye,
  FaHeart,
  FaPaperPlane,
  FaTimes,
  FaTrash,
} from "react-icons/fa";
import { toast } from "react-toastify";
import formatTimestamp from "../../utils/formatTime";
import useStatusStore from "../../store/useStatusStore";
import { useChatStore } from "../../store/chatStore";
import useFriendStore from "../../store/useFriendStore";

const STORY_REACTIONS = [
  { emoji: "👍", label: "Like" },
  { emoji: "❤️", label: "Love" },
  { emoji: "😂", label: "Haha" },
  { emoji: "😮", label: "Wow" },
  { emoji: "😢", label: "Sad" },
  { emoji: "🔥", label: "Fire" },
  { emoji: "👏", label: "Clap" },
];

const StatusPreview = ({
  contact,
  currentIndex,
  onClose,
  onPrev,
  onNext,
  onDelete,
  theme,
  currentUser,
  loading,
}) => {
  const [progress, setProgress] = useState(0);
  const [showViewers, setShowViewers] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [floatingBursts, setFloatingBursts] = useState([]);

  const { reactToStatus } = useStatusStore();
  const { sendMessage, isUserOnline } = useChatStore();
  const { fetchContacts } = useFriendStore();

  const currentStatus = contact?.statuses?.[currentIndex];
  const isOwnerStatus = contact?.id === currentUser?._id;

  const myReaction = (currentStatus?.reactions || []).find(
    (r) => String(r.user?._id || r.user) === String(currentUser?._id),
  )?.emoji;

  const isPaused = showViewers || isInputFocused || Boolean(replyText.trim());

  useEffect(() => {
    setProgress(0);
    setReplyText("");
  }, [currentIndex, contact?.id]);

  useEffect(() => {
    if (isPaused) return;

    const interval = setInterval(() => {
      setProgress((prev) => {
        const next = prev + 2;
        if (next >= 100) {
          clearInterval(interval);
          onNext();
          return 100;
        }
        return next;
      });
    }, 100);

    return () => clearInterval(interval);
  }, [currentIndex, isPaused, onNext]);

  const spawnEmojiBurst = (emoji) => {
    const burstId = `${Date.now()}-${Math.random()}`;
    setFloatingBursts((prev) => [...prev, { id: burstId, emoji }]);
    setTimeout(() => {
      setFloatingBursts((prev) => prev.filter((b) => b.id !== burstId));
    }, 1000);
  };

  const sendStoryChatMessage = async (text) => {
    if (!contact?.id || !currentUser?._id || !text.trim()) return;
    const formData = new FormData();
    formData.append("senderId", currentUser._id);
    formData.append("receiverId", contact.id);
    formData.append("content", text.trim());
    formData.append(
      "messageStatus",
      isUserOnline(contact.id) ? "delivered" : "send",
    );
    await sendMessage(formData);
    fetchContacts();
  };

  const handleReact = async (reaction) => {
    if (!currentStatus?.id || isOwnerStatus) return;
    spawnEmojiBurst(reaction.emoji);
    try {
      await reactToStatus(currentStatus.id, reaction.emoji, currentUser);
      await sendStoryChatMessage(
        `Reacted ${reaction.emoji} (${reaction.label}) to your story`,
      );
      toast.success(`Reacted ${reaction.emoji} to ${contact?.name}'s story`, {
        autoClose: 1800,
      });
    } catch {
      toast.error("Could not send story reaction");
    }
  };

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    const cleaned = replyText.trim();
    if (!cleaned || sendingReply || isOwnerStatus) return;

    setSendingReply(true);
    try {
      const storyHint =
        currentStatus?.contentType === "text" && currentStatus?.media
          ? ` ("${currentStatus.media.slice(0, 40)}${
              currentStatus.media.length > 40 ? "..." : ""
            }")`
          : "";
      await sendStoryChatMessage(`Replied to your story${storyHint}: ${cleaned}`);
      setReplyText("");
      setIsInputFocused(false);
      toast.success(`Reply sent to ${contact?.name}`);
    } catch {
      toast.error("Failed to send story reply");
    } finally {
      setSendingReply(false);
    }
  };

  const handleViewersToggle = () => {
    setShowViewers((prev) => !prev);
  };

  const handleDeleteStatus = () => {
    if (onDelete && currentStatus?.id) {
      onDelete(currentStatus.id);
    }
    if (contact?.statuses?.length <= 1) {
      onClose();
    } else {
      onPrev();
    }
  };

  if (!currentStatus) return null;

  const reactionMapByUser = new Map(
    (currentStatus?.reactions || []).map((r) => [
      String(r.user?._id || r.user),
      r.emoji,
    ]),
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 w-full h-[100dvh] bg-black/90 z-50 flex items-center justify-center"
      style={{ backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="relative w-full h-full max-w-4xl mx-auto flex justify-center items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`w-full h-full ${
            theme === "dark" ? "bg-slate-950" : "bg-slate-900"
          } relative flex flex-col`}
        >
          {/* Progress bars */}
          <div className="absolute top-0 left-0 right-0 flex justify-between p-4 z-20 gap-1.5">
            {contact?.statuses?.map((_, index) => (
              <div
                key={index}
                className="h-1 bg-white/30 flex-1 rounded-full overflow-hidden"
              >
                <div
                  className="h-full bg-white transition-all duration-100 ease-linear rounded-full"
                  style={{
                    width:
                      index < currentIndex
                        ? "100%"
                        : index === currentIndex
                          ? `${progress}%`
                          : "0%",
                  }}
                />
              </div>
            ))}
          </div>

          {/* Header */}
          <div className="absolute top-8 left-4 right-16 z-20 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <img
                src={contact?.avatar}
                alt={contact?.name}
                className="w-10 h-10 rounded-full object-cover ring-2 ring-white/80"
              />
              <div>
                <p className="text-white font-semibold text-sm">
                  {contact?.name}
                </p>
                <p className="text-slate-300 text-xs">
                  {formatTimestamp(currentStatus.timestamp)}
                  {isPaused && !isOwnerStatus && " · Paused"}
                </p>
              </div>
            </div>

            {isOwnerStatus && (
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleDeleteStatus}
                  className="text-white bg-rose-500/80 hover:bg-rose-500 rounded-full p-2.5 transition"
                  title="Delete story"
                >
                  <FaTrash className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Floating Reaction Burst Overlay */}
          <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center overflow-hidden">
            <AnimatePresence>
              {floatingBursts.map((burst) => (
                <motion.div
                  key={burst.id}
                  initial={{ opacity: 0, scale: 0.5, y: 80 }}
                  animate={{ opacity: 1, scale: 1.5, y: -120 }}
                  exit={{ opacity: 0, scale: 1.8, y: -180 }}
                  transition={{ duration: 0.85, ease: "easeOut" }}
                  className="absolute text-5xl drop-shadow-2xl"
                >
                  {burst.emoji}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* Story Content */}
          <div className="w-full h-full flex items-center justify-center pt-20 pb-32 px-4">
            {currentStatus.contentType === "text" ? (
              <div className="text-white text-center p-8 max-w-xl">
                <p className="text-2xl sm:text-3xl font-semibold leading-relaxed">
                  {currentStatus.media}
                </p>
              </div>
            ) : currentStatus.contentType === "image" ? (
              <img
                src={currentStatus.media}
                alt="Story"
                className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl"
              />
            ) : currentStatus.contentType === "video" ? (
              <video
                src={currentStatus.media}
                controls
                muted
                autoPlay
                className="max-w-full max-h-full rounded-2xl object-contain"
              />
            ) : null}
          </div>

          {/* Close button */}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-6 right-4 z-30 text-white bg-black/50 hover:bg-black/75 rounded-full p-2.5 transition"
            title="Close"
          >
            <FaTimes className="h-4 w-4" />
          </button>

          {/* Prev button */}
          {currentIndex > 0 && (
            <button
              type="button"
              onClick={onPrev}
              className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-20 text-white bg-black/50 hover:bg-black/75 rounded-full p-3 transition"
            >
              <FaChevronLeft className="h-4 w-4" />
            </button>
          )}

          {/* Next button */}
          {currentIndex < contact.statuses.length - 1 && (
            <button
              type="button"
              onClick={onNext}
              className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-20 text-white bg-black/50 hover:bg-black/75 rounded-full p-3 transition"
            >
              <FaChevronRight className="h-4 w-4" />
            </button>
          )}

          {/* Viewer Bottom Interaction Bar: Quick Reactions + Reply to Story */}
          {!isOwnerStatus && (
            <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/90 via-black/70 to-transparent pt-8 pb-4 px-4">
              <div className="max-w-xl mx-auto space-y-2.5">
                {/* Quick Reactions Row */}
                <div className="flex items-center justify-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5">
                  {STORY_REACTIONS.map((item) => {
                    const active = myReaction === item.emoji;
                    return (
                      <motion.button
                        key={item.label}
                        type="button"
                        whileHover={{ scale: 1.18 }}
                        whileTap={{ scale: 0.92 }}
                        onClick={() => handleReact(item)}
                        title={item.label}
                        className={`px-2.5 py-1.5 rounded-full flex items-center gap-1 text-xs font-medium backdrop-blur-md border transition shrink-0 ${
                          active
                            ? "bg-indigo-500/40 border-indigo-400 text-white shadow-md shadow-indigo-500/30"
                            : "bg-white/10 hover:bg-white/20 border-white/15 text-white/90"
                        }`}
                      >
                        <span className="text-base leading-none">
                          {item.emoji}
                        </span>
                        <span className="hidden sm:inline text-[11px]">
                          {item.label}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Reply Input Bar */}
                <form
                  onSubmit={handleReplySubmit}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onFocus={() => setIsInputFocused(true)}
                    onBlur={() => setIsInputFocused(false)}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to ${contact?.name?.split(" ")[0] || "story"}'s story...`}
                    className="flex-1 min-w-0 px-4 py-2.5 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-white placeholder-white/60 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || sendingReply}
                    className="w-10 h-10 rounded-full bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/30 disabled:opacity-40 transition shrink-0"
                    title="Send reply"
                  >
                    <FaPaperPlane className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Owner Viewers & Reactions Drawer */}
          {isOwnerStatus && (
            <div className="absolute bottom-4 left-4 right-4 z-20 max-w-xl mx-auto">
              <button
                type="button"
                onClick={handleViewersToggle}
                className="flex items-center justify-between w-full text-white bg-black/60 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-2.5 hover:bg-black/75 transition"
              >
                <div className="flex items-center gap-4 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <FaEye className="w-4 h-4 text-indigo-400" />
                    {currentStatus?.viewers?.length || 0} views
                  </span>
                  {(currentStatus?.reactions?.length || 0) > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-rose-400">
                      <FaHeart className="w-3.5 h-3.5" />
                      {currentStatus.reactions.length}{" "}
                      {currentStatus.reactions.length === 1
                        ? "reaction"
                        : "reactions"}
                    </span>
                  )}
                </div>
                <FaChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    showViewers ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence>
                {showViewers && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-2 bg-slate-950/90 backdrop-blur-md border border-white/15 rounded-2xl p-4 max-h-48 overflow-y-auto"
                  >
                    {loading ? (
                      <p className="text-white/70 text-xs text-center">
                        Loading viewers...
                      </p>
                    ) : currentStatus?.viewers?.length > 0 ? (
                      <div className="space-y-2.5">
                        {currentStatus.viewers.map((viewer) => {
                          const viewerId = String(viewer._id || viewer);
                          const emoji = reactionMapByUser.get(viewerId);
                          return (
                            <div
                              key={viewerId}
                              className="flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center space-x-3 min-w-0">
                                <img
                                  src={viewer.profilePicture}
                                  alt={viewer.username}
                                  className="w-8 h-8 rounded-full object-cover"
                                />
                                <span className="text-white text-sm truncate">
                                  {viewer.username}
                                </span>
                              </div>
                              {emoji && (
                                <span className="text-lg shrink-0" title="Reacted">
                                  {emoji}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-white/60 text-xs text-center">
                        No viewers yet
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default StatusPreview;
