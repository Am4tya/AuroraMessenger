import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { FaCamera, FaEllipsisH, FaPlus } from "react-icons/fa";
import { LuPlus } from "react-icons/lu";
import { RxCross2 } from "react-icons/rx";
import Layout from "../../components/Layout";
import useThemeStore from "../../store/themeStore";
import useUserStore from "../../store/useUserStore";
import useStatusStore from "../../store/useStatusStore";
import formatTimestamp from "../../utils/formatTime";
import StatusList from "./StatusList";
import StatusPreview from "./StatusPreview";

const Status = () => {
  const [previewContactId, setPreviewContactId] = useState(null);
  const [currentStatusIndex, setCurrentStatusIndex] = useState(0);
  const [showOption, setShowOption] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newStatus, setNewStatus] = useState("");
  const [filePreview, setFilePreview] = useState(null);

  const { theme } = useThemeStore();
  const { user } = useUserStore();
  const isDark = theme === "dark";

  const {
    statuses,
    loading,
    error,
    fetchStatuses,
    createStatus,
    viewStatus,
    deleteStatus,
    getUserStatuses,
    getOtherStatuses,
    clearError,
    initializeSocket,
  } = useStatusStore();

  const userStatuses = getUserStatuses(user?._id);
  const otherStatuses = getOtherStatuses(user?._id);

  const previewContact = previewContactId
    ? previewContactId === user?._id
      ? userStatuses
      : otherStatuses.find((c) => c.id === previewContactId) || null
    : null;

  useEffect(() => {
    fetchStatuses();
    initializeSocket();
  }, [user?._id, fetchStatuses, initializeSocket]);

  useEffect(() => {
    return () => clearError();
  }, [clearError]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      if (file.type.startsWith("image/") || file.type.startsWith("video/")) {
        setFilePreview(URL.createObjectURL(file));
      }
    }
  };

  const handleCreateStatus = async () => {
    if (!newStatus.trim() && !selectedFile) return;

    try {
      await createStatus({
        content: newStatus,
        file: selectedFile,
      });

      setNewStatus("");
      setSelectedFile(null);
      setFilePreview(null);
      setShowCreateModal(false);
    } catch (err) {
      console.error("Error creating status", err);
    }
  };

  const handleViewStatus = async (statusId) => {
    try {
      await viewStatus(statusId);
    } catch (err) {
      console.error("Error to view status", err);
    }
  };

  const handleDeleteStatus = async (statusId) => {
    try {
      await deleteStatus(statusId);
      setShowOption(false);
      handlePreviewClose();
    } catch (err) {
      console.error("Error to delete status", err);
    }
  };

  const handlePreviewClose = () => {
    setPreviewContactId(null);
    setCurrentStatusIndex(0);
  };

  const handlePreviewNext = () => {
    if (
      previewContact &&
      currentStatusIndex < previewContact.statuses.length - 1
    ) {
      const nextIndex = currentStatusIndex + 1;
      setCurrentStatusIndex(nextIndex);
      if (previewContact.statuses[nextIndex]) {
        handleViewStatus(previewContact.statuses[nextIndex].id);
      }
    } else {
      handlePreviewClose();
    }
  };

  const handlePreviewPrev = () => {
    setCurrentStatusIndex((prev) => Math.max(prev - 1, 0));
  };

  const handleStatusPreview = (contact, statusIndex = 0) => {
    setPreviewContactId(contact?.id || null);
    setCurrentStatusIndex(statusIndex);

    if (contact?.statuses?.[statusIndex]) {
      handleViewStatus(contact.statuses[statusIndex].id);
    }
  };

  return (
    <Layout
      isStatusPreviewOpen={!!previewContact}
      statusPreviewContent={
        previewContact && (
          <StatusPreview
            contact={previewContact}
            currentIndex={currentStatusIndex}
            onClose={handlePreviewClose}
            onNext={handlePreviewNext}
            onPrev={handlePreviewPrev}
            onDelete={handleDeleteStatus}
            theme={theme}
            currentUser={user}
            loading={loading}
          />
        )
      }
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className={`flex-1 h-full border-r flex flex-col ${
          isDark
            ? "bg-slate-900 text-slate-100 border-slate-800"
            : "bg-white text-slate-900 border-slate-200"
        }`}
      >
        {/* Header */}
        <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight">Stories</h2>
            <p
              className={`text-[11.5px] ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              24-hour updates from you &amp; friends
            </p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
              isDark
                ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700/80"
                : "bg-slate-900 hover:bg-slate-800 text-white"
            }`}
          >
            <LuPlus className="w-3.5 h-3.5" /> Add story
          </button>
        </div>

        {error && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-500 px-4 py-2.5 rounded-2xl mx-4 mt-1 flex items-center justify-between text-xs">
            <span>{error}</span>
            <button onClick={clearError}>
              <RxCross2 className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* My Status Card */}
          <div
            className={`p-3.5 rounded-xl border flex items-center gap-3.5 ${
              isDark
                ? "bg-slate-950/50 border-slate-800/90"
                : "bg-slate-50 border-slate-200/80"
            }`}
          >
            <div
              className="relative cursor-pointer shrink-0"
              onClick={() =>
                userStatuses
                  ? handleStatusPreview(userStatuses)
                  : setShowCreateModal(true)
              }
            >
              <img
                src={user?.profilePicture}
                alt={user?.username}
                className="w-12 h-12 rounded-full object-cover"
              />
              {userStatuses && (
                <svg
                  className="absolute -inset-0.5 w-[52px] h-[52px]"
                  viewBox="0 0 100 100"
                >
                  {userStatuses.statuses.map((_, index) => {
                    const circumference = 2 * Math.PI * 46;
                    const segmentLength =
                      circumference / userStatuses.statuses.length;
                    const offset = index * segmentLength;
                    return (
                      <circle
                        key={index}
                        cx="50"
                        cy="50"
                        r="46"
                        fill="none"
                        stroke="#6366F1"
                        strokeWidth="4.5"
                        strokeDasharray={
                          userStatuses.statuses.length > 1
                            ? `${segmentLength - 6} 6`
                            : `${circumference}`
                        }
                        strokeDashoffset={-offset}
                        transform="rotate(-90 50 50)"
                      />
                    );
                  })}
                </svg>
              )}

              <button
                className="absolute -bottom-0.5 -right-0.5 bg-indigo-600 text-white p-1 rounded-full border-2 border-white dark:border-slate-900"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowCreateModal(true);
                }}
              >
                <FaPlus className="h-2 w-2" />
              </button>
            </div>

            <div
              onClick={() =>
                userStatuses
                  ? handleStatusPreview(userStatuses)
                  : setShowCreateModal(true)
              }
              className="flex-1 min-w-0 cursor-pointer"
            >
              <p className="font-semibold text-sm">My Status</p>
              <p
                className={`text-xs truncate ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {userStatuses
                  ? `${userStatuses.statuses.length} update${
                      userStatuses.statuses.length > 1 ? "s" : ""
                    } · ${formatTimestamp(
                      userStatuses.statuses[userStatuses.statuses.length - 1]
                        .timestamp,
                    )}`
                  : "Tap to share a story update"}
              </p>
            </div>

            {userStatuses && (
              <button
                className={`p-2 rounded-xl transition ${
                  isDark ? "hover:bg-slate-700" : "hover:bg-slate-200/70"
                }`}
                onClick={() => setShowOption(!showOption)}
              >
                <FaEllipsisH className="h-4 w-4 opacity-60" />
              </button>
            )}
          </div>

          {showOption && userStatuses && (
            <div
              className={`rounded-2xl border p-2 space-y-1 ${
                isDark
                  ? "bg-slate-800 border-slate-700"
                  : "bg-white border-slate-200 shadow-sm"
              }`}
            >
              <button
                className={`w-full text-left text-xs font-semibold text-indigo-500 py-2 px-3 rounded-xl flex items-center gap-2 ${
                  isDark ? "hover:bg-slate-700" : "hover:bg-slate-100"
                }`}
                onClick={() => {
                  setShowCreateModal(true);
                  setShowOption(false);
                }}
              >
                <FaCamera /> Add New Story
              </button>

              <button
                className={`w-full text-left text-xs font-semibold py-2 px-3 rounded-xl ${
                  isDark
                    ? "text-slate-200 hover:bg-slate-700"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
                onClick={() => {
                  handleStatusPreview(userStatuses);
                  setShowOption(false);
                }}
              >
                View My Stories
              </button>
            </div>
          )}

          {loading && (
            <div className="flex justify-center items-center p-8">
              <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-indigo-500" />
            </div>
          )}

          {!loading && otherStatuses.length > 0 && (
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider opacity-50 px-2 mb-2">
                Recent Updates
              </h3>
              <div className="space-y-1">
                {otherStatuses.map((contact) => (
                  <StatusList
                    key={contact?.id}
                    contact={contact}
                    onPreview={() => handleStatusPreview(contact)}
                    theme={theme}
                  />
                ))}
              </div>
            </div>
          )}

          {!loading && statuses.length === 0 && (
            <div className="flex flex-col items-center justify-center p-8 text-center">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${
                  isDark
                    ? "bg-slate-800 text-indigo-400"
                    : "bg-indigo-50 text-indigo-600"
                }`}
              >
                <FaCamera className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-semibold mb-1">No stories yet</h3>
              <p
                className={`text-xs mb-4 ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                Be the first to share a photo, video, or thought for 24 hours.
              </p>
              <button
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
              >
                Share First Story
              </button>
            </div>
          )}
        </div>

        {/* Create Status Modal */}
        {showCreateModal && (
          <div
            onClick={() => setShowCreateModal(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`p-6 rounded-3xl max-w-md w-full border shadow-2xl ${
                isDark
                  ? "bg-slate-900 border-slate-800 text-white"
                  : "bg-white border-slate-200 text-slate-900"
              }`}
            >
              <h3 className="text-lg font-bold mb-1">Share a Story</h3>
              <p className="text-xs opacity-60 mb-4">
                Visible to your Aurora community for 24 hours
              </p>

              {filePreview && (
                <div className="mb-4 relative">
                  {selectedFile?.type.startsWith("video/") ? (
                    <video
                      src={filePreview}
                      controls
                      className="w-full h-40 object-cover rounded-2xl"
                    />
                  ) : (
                    <img
                      src={filePreview}
                      alt="Story preview"
                      className="w-full h-40 object-cover rounded-2xl"
                    />
                  )}
                </div>
              )}

              <textarea
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                placeholder="What's on your mind?"
                className={`w-full p-3.5 border rounded-2xl mb-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  isDark
                    ? "bg-slate-800 text-white border-slate-700"
                    : "bg-slate-50 text-slate-900 border-slate-200"
                }`}
                rows={3}
              />

              <label
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl border border-dashed text-xs font-medium cursor-pointer mb-5 transition ${
                  isDark
                    ? "border-slate-700 hover:border-indigo-500 text-slate-300"
                    : "border-slate-300 hover:border-indigo-500 text-slate-600"
                }`}
              >
                <FaCamera className="text-indigo-500" />
                <span>
                  {selectedFile ? selectedFile.name : "Attach photo or video"}
                </span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    setNewStatus("");
                    setSelectedFile(null);
                    setFilePreview(null);
                  }}
                  disabled={loading}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold ${
                    isDark
                      ? "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Cancel
                </button>

                <button
                  onClick={handleCreateStatus}
                  disabled={loading || (!newStatus.trim() && !selectedFile)}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-semibold disabled:opacity-50 transition"
                >
                  {loading ? "Sharing..." : "Share Story"}
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </Layout>
  );
};

export default Status;
