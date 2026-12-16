import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FaArrowRight,
  FaCamera,
  FaCheck,
  FaFileAlt,
  FaHeadphones,
  FaImage,
  FaPoll,
  FaSearch,
  FaShare,
  FaStar,
  FaTimes,
  FaUsers,
  FaVideo,
} from "react-icons/fa";
import { toast } from "react-toastify";
import { LuCheck, LuSearch, LuUserPlus, LuX } from "react-icons/lu";
import { useChatStore } from "../../store/chatStore";
import { searchUsersApi } from "../../services/user.service";
import AvatarCropModal from "../../components/AvatarCropModal";
import formatTimestamp from "../../utils/formatTime";

const getMessagePreviewText = (msg) => {
  if (!msg) return "";
  if (msg.content) return msg.content;
  switch (msg.contentType) {
    case "image":
      return "Photo";
    case "video":
      return "Video";
    case "audio":
      return "Voice note";
    case "document":
      return msg.fileMeta?.name || "File attachment";
    case "poll":
      return msg.poll?.question || "Poll";
    case "event":
      return msg.event?.title || "Event";
    case "contact":
      return msg.sharedContact?.username || "Shared contact";
    case "sticker":
      return "Sticker";
    default:
      return "Message";
  }
};

export const CreateGroupModal = ({
  isDark,
  contacts = [],
  onClose,
  onGroupCreated,
}) => {
  const { createGroup } = useChatStore();
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [search, setSearch] = useState("");
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [pendingCropFile, setPendingCropFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef(null);

  const friends = useMemo(
    () =>
      contacts.filter(
        (c) =>
          !c.isGroup &&
          (c.username?.toLowerCase().includes(search.toLowerCase()) ||
            c.email?.toLowerCase().includes(search.toLowerCase())),
      ),
    [contacts, search],
  );

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  const toggleMember = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.warning("Please select an image file");
      e.target.value = "";
      return;
    }
    setPendingCropFile(file);
    e.target.value = "";
  };

  const handleApplyGroupCreateCrop = (croppedFile, croppedUrl) => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(croppedFile);
    setAvatarPreview(croppedUrl);
    setPendingCropFile(null);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) {
      toast.warning("Please enter a group name");
      return;
    }
    if (selectedIds.length === 0) {
      toast.warning("Select at least 1 friend to start a group");
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("groupName", groupName.trim());
      formData.append("groupDescription", groupDescription.trim());
      formData.append("memberIds", JSON.stringify(selectedIds));
      if (avatarFile) {
        formData.append("media", avatarFile);
      }

      const created = await createGroup(formData);
      toast.success(`Group "${groupName.trim()}" created`);
      if (created && onGroupCreated) {
        onGroupCreated({
          _id: created._id,
          isGroup: true,
          username: created.groupName,
          profilePicture: created.groupAvatar,
          about: created.groupDescription,
          participants: created.participants || [],
          admins: created.admins || [],
          conversation: created,
          isPinned: false,
          isMuted: false,
          isArchived: false,
        });
      }
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to create group");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[88vh] ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/25">
              <FaUsers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base">New Aurora Group</h3>
              <p
                className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}
              >
                Bring friends together in one chat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl transition ${
              isDark
                ? "hover:bg-slate-800 text-slate-400"
                : "hover:bg-slate-100 text-slate-500"
            }`}
          >
            <FaTimes className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-5 space-y-4 overflow-y-auto flex-1">
            {/* Avatar + Name */}
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className={`relative w-16 h-16 rounded-2xl shrink-0 overflow-hidden border-2 border-dashed flex items-center justify-center transition ${
                  isDark
                    ? "border-slate-700 bg-slate-800 hover:border-indigo-500"
                    : "border-slate-300 bg-slate-50 hover:border-indigo-500"
                }`}
                title="Choose group photo"
              >
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Group"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <FaCamera className="w-5 h-5 text-indigo-500" />
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <div className="flex-1 space-y-2">
                <input
                  type="text"
                  placeholder="Group name *"
                  maxLength={60}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? "bg-slate-800 border-slate-700 text-white placeholder-slate-400"
                      : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
                  }`}
                />
                <input
                  type="text"
                  placeholder="Short description (optional)"
                  maxLength={140}
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  className={`w-full px-3.5 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? "bg-slate-800 border-slate-700 text-white placeholder-slate-400"
                      : "bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400"
                  }`}
                />
              </div>
            </div>

            {/* Member Selector */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-500">
                  Add Members
                </span>
                <span
                  className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}
                >
                  {selectedIds.length} selected
                </span>
              </div>

              <div className="relative mb-2.5">
                <FaSearch className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search friends..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    isDark
                      ? "bg-slate-800 border-slate-700 text-white"
                      : "bg-slate-100 border-transparent text-slate-900"
                  }`}
                />
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {friends.length === 0 ? (
                  <p
                    className={`text-xs text-center py-6 ${
                      isDark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    No friends found. Add friends first to create a group.
                  </p>
                ) : (
                  friends.map((friend) => {
                    const checked = selectedIds.includes(friend._id);
                    return (
                      <button
                        type="button"
                        key={friend._id}
                        onClick={() => toggleMember(friend._id)}
                        className={`w-full flex items-center justify-between p-2.5 rounded-2xl border transition text-left ${
                          checked
                            ? isDark
                              ? "bg-indigo-600/20 border-indigo-500/50"
                              : "bg-indigo-50 border-indigo-300"
                            : isDark
                              ? "bg-slate-800/40 border-transparent hover:bg-slate-800"
                              : "bg-slate-50 border-transparent hover:bg-slate-100"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={friend.profilePicture}
                            alt={friend.username}
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">
                              {friend.username}
                            </p>
                            <p
                              className={`text-[11px] truncate ${
                                isDark ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              {friend.about || friend.email || "Aurora member"}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition ${
                            checked
                              ? "bg-indigo-600 text-white"
                              : isDark
                                ? "border border-slate-600"
                                : "border border-slate-300"
                          }`}
                        >
                          {checked && <FaCheck className="w-2.5 h-2.5" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <div
            className={`px-5 py-3.5 border-t flex justify-end gap-2 ${
              isDark ? "border-slate-800" : "border-slate-200"
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs font-semibold ${
                isDark
                  ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !groupName.trim() || selectedIds.length === 0}
              className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 shadow-sm"
            >
              {submitting ? "Creating..." : "Create Group"}
            </button>
          </div>
        </form>
      </div>

      {pendingCropFile && (
        <AvatarCropModal
          file={pendingCropFile}
          isDark={isDark}
          onCancel={() => setPendingCropFile(null)}
          onConfirm={handleApplyGroupCreateCrop}
        />
      )}
    </div>
  );
};

export const AddGroupMembersModal = ({
  isDark,
  groupId,
  groupName,
  existingMemberIds = [],
  contacts = [],
  onClose,
}) => {
  const { updateGroup } = useChatStore();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [directoryResults, setDirectoryResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const existingSet = useMemo(
    () => new Set(existingMemberIds.map((id) => String(id))),
    [existingMemberIds],
  );

  // Friends not yet in the group
  const availableFriends = useMemo(
    () =>
      contacts.filter((c) => {
        if (c.isGroup || existingSet.has(String(c._id))) return false;
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          c.username?.toLowerCase().includes(q) ||
          c.email?.toLowerCase().includes(q) ||
          c.phoneNumber?.includes(search.trim())
        );
      }),
    [contacts, existingSet, search],
  );

  // Also search all Aurora users so admin can add anyone even beyond current friends
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchUsersApi(search.trim());
        if (active && res?.status === "success") {
          const filtered = (res.data || []).filter(
            (u) => !existingSet.has(String(u._id)),
          );
          setDirectoryResults(filtered);
        }
      } catch {
        // ignore search errors
      } finally {
        if (active) setSearching(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, existingSet]);

  // Merge availableFriends + directoryResults without duplicates (friends listed first)
  const mergedCandidates = useMemo(() => {
    const map = new Map();
    availableFriends.forEach((f) => map.set(String(f._id), { ...f, isFriend: true }));
    directoryResults.forEach((u) => {
      if (!map.has(String(u._id))) {
        map.set(String(u._id), u);
      }
    });
    return Array.from(map.values());
  }, [availableFriends, directoryResults]);

  const toggleSelect = (id) => {
    const idStr = String(id);
    setSelectedIds((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr],
    );
  };

  const handleConfirmAdd = async () => {
    if (selectedIds.length === 0 || !groupId) return;
    setSubmitting(true);
    try {
      await updateGroup(groupId, {
        action: "add_members",
        memberIds: selectedIds,
      });
      toast.success(
        `Added ${selectedIds.length} ${
          selectedIds.length === 1 ? "member" : "members"
        } to ${groupName || "group"}`,
      );
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not add members");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[82vh] ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
              <LuUserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-tight">
                Add Members
              </h3>
              <p className="text-[11px] opacity-60 truncate max-w-[240px]">
                {groupName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <LuX className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-5 pt-4 pb-2">
          <div className="relative">
            <LuSearch className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search friends or any Aurora user..."
              autoFocus
              className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs border focus:outline-none transition ${
                isDark
                  ? "bg-slate-950/70 border-slate-800 focus:border-indigo-500/60 text-slate-100 placeholder-slate-500"
                  : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900 placeholder-slate-400"
              }`}
            />
          </div>
        </div>

        {/* Candidates List */}
        <div className="flex-1 overflow-y-auto px-5 py-2 space-y-1.5">
          {searching && mergedCandidates.length === 0 ? (
            <p className="text-center text-xs opacity-60 py-8">
              Searching Aurora users...
            </p>
          ) : mergedCandidates.length === 0 ? (
            <div className="text-center py-8 px-4">
              <p className="text-xs font-medium opacity-75">
                {search.trim()
                  ? "No matching users found"
                  : "All your contacts are already in this group"}
              </p>
              <p className="text-[11px] opacity-55 mt-1">
                Try searching by username, email, or phone number above.
              </p>
            </div>
          ) : (
            mergedCandidates.map((person) => {
              const idStr = String(person._id);
              const checked = selectedIds.includes(idStr);
              return (
                <button
                  key={idStr}
                  type="button"
                  onClick={() => toggleSelect(idStr)}
                  className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-left transition ${
                    checked
                      ? isDark
                        ? "bg-indigo-500/15 border-indigo-500/40"
                        : "bg-indigo-50 border-indigo-200"
                      : isDark
                        ? "bg-slate-800/50 border-transparent hover:bg-slate-800"
                        : "bg-slate-50 border-transparent hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={person.profilePicture}
                      alt={person.username}
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {person.username}
                      </p>
                      <p className="text-[11px] opacity-60 truncate">
                        {person.email ||
                          (person.phoneNumber
                            ? `${person.phoneSuffix || ""} ${person.phoneNumber}`
                            : person.about || "Aurora user")}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                      checked
                        ? "bg-indigo-600 border-indigo-600 text-white"
                        : isDark
                          ? "border-slate-600"
                          : "border-slate-300"
                    }`}
                  >
                    {checked && <LuCheck className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-2 ${
            isDark
              ? "border-slate-800 bg-slate-950/40"
              : "border-slate-200 bg-slate-50/70"
          }`}
        >
          <span className="text-[11px] opacity-65">
            {selectedIds.length} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium transition ${
                isDark
                  ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                  : "bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
              }`}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || submitting}
              onClick={handleConfirmAdd}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm disabled:opacity-45 transition"
            >
              {submitting
                ? "Adding..."
                : `Add ${selectedIds.length > 0 ? `(${selectedIds.length})` : ""}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ForwardMessageModal = ({
  isDark,
  message,
  contacts = [],
  onClose,
}) => {
  const { forwardMessage } = useChatStore();
  const [selectedTargets, setSelectedTargets] = useState([]);
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);

  const filtered = useMemo(
    () =>
      contacts.filter((c) =>
        c.username?.toLowerCase().includes(search.toLowerCase()),
      ),
    [contacts, search],
  );

  const toggleTarget = (contact) => {
    const exists = selectedTargets.some((t) => t.id === contact._id);
    if (exists) {
      setSelectedTargets((prev) => prev.filter((t) => t.id !== contact._id));
    } else {
      setSelectedTargets((prev) => [
        ...prev,
        { type: contact.isGroup ? "group" : "user", id: contact._id },
      ]);
    }
  };

  const handleForward = async () => {
    if (!message?._id || selectedTargets.length === 0) return;
    setSending(true);
    try {
      await forwardMessage(
        message._id,
        selectedTargets,
        message.isEncrypted ? message.content : undefined,
      );
      toast.success(
        `Forwarded to ${selectedTargets.length} ${
          selectedTargets.length === 1 ? "chat" : "chats"
        }`,
      );
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to forward message");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[85vh] ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center">
              <FaShare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base">Forward Message</h3>
              <p
                className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}
              >
                Choose one or more chats
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-xl ${
              isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
            }`}
          >
            <FaTimes className="w-4 h-4" />
          </button>
        </div>

        {/* Preview */}
        <div
          className={`mx-5 mt-4 p-3 rounded-2xl border-l-4 border-indigo-500 text-xs ${
            isDark
              ? "bg-slate-800/80 text-slate-300"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          <p className="font-semibold text-indigo-500 mb-0.5">Preview</p>
          <p className="line-clamp-2">{getMessagePreviewText(message)}</p>
        </div>

        {/* Search */}
        <div className="px-5 pt-3 pb-2">
          <div className="relative">
            <FaSearch className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search friends or groups..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isDark
                  ? "bg-slate-800 border-slate-700 text-white"
                  : "bg-slate-100 border-transparent text-slate-900"
              }`}
            />
          </div>
        </div>

        <div className="px-5 py-2 space-y-1.5 overflow-y-auto flex-1">
          {filtered.map((contact) => {
            const checked = selectedTargets.some((t) => t.id === contact._id);
            return (
              <button
                type="button"
                key={contact._id}
                onClick={() => toggleTarget(contact)}
                className={`w-full flex items-center justify-between p-2.5 rounded-2xl border transition text-left ${
                  checked
                    ? isDark
                      ? "bg-indigo-600/20 border-indigo-500/50"
                      : "bg-indigo-50 border-indigo-300"
                    : isDark
                      ? "bg-slate-800/40 border-transparent hover:bg-slate-800"
                      : "bg-slate-50 border-transparent hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={contact.profilePicture}
                    alt={contact.username}
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-semibold truncate">
                        {contact.username}
                      </p>
                      {contact.isGroup && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-500/15 text-indigo-400">
                          Group
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    checked
                      ? "bg-indigo-600 text-white"
                      : isDark
                        ? "border border-slate-600"
                        : "border border-slate-300"
                  }`}
                >
                  {checked && <FaCheck className="w-2.5 h-2.5" />}
                </span>
              </button>
            );
          })}
        </div>

        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <span
            className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}
          >
            {selectedTargets.length} selected
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs font-semibold ${
                isDark
                  ? "bg-slate-800 text-slate-200"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleForward}
              disabled={sending || selectedTargets.length === 0}
              className="px-5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
            >
              {sending ? "Forwarding..." : "Forward"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const StarredMessagesModal = ({
  isDark,
  contacts = [],
  onClose,
  onSelectContact,
}) => {
  const { fetchStarredMessages, toggleStarMessage } = useChatStore();
  const [starred, setStarred] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const list = await fetchStarredMessages();
      if (active) {
        setStarred(list);
        setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [fetchStarredMessages]);

  const handleUnstar = async (messageId) => {
    try {
      await toggleStarMessage(messageId);
      setStarred((prev) => prev.filter((m) => m._id !== messageId));
      toast.info("Removed from starred messages");
    } catch {
      toast.error("Could not update star");
    }
  };

  const handleJump = (msg) => {
    const convId = msg.conversation?._id || msg.conversation;
    const match = contacts.find(
      (c) =>
        c._id === convId ||
        c.conversation?._id === convId ||
        c._id === msg.sender?._id ||
        c._id === msg.receiver?._id,
    );
    if (match && onSelectContact) {
      onSelectContact(match);
      onClose();
    }
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return starred;
    const q = search.toLowerCase();
    return starred.filter(
      (m) =>
        m.content?.toLowerCase().includes(q) ||
        m.sender?.username?.toLowerCase().includes(q) ||
        m.conversation?.groupName?.toLowerCase().includes(q),
    );
  }, [starred, search]);

  const renderTypeIcon = (type) => {
    if (type === "image") return <FaImage className="w-3.5 h-3.5 text-indigo-400" />;
    if (type === "video") return <FaVideo className="w-3.5 h-3.5 text-violet-400" />;
    if (type === "audio") return <FaHeadphones className="w-3.5 h-3.5 text-emerald-400" />;
    if (type === "document") return <FaFileAlt className="w-3.5 h-3.5 text-sky-400" />;
    if (type === "poll") return <FaPoll className="w-3.5 h-3.5 text-amber-400" />;
    return null;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[85vh] ${
          isDark
            ? "bg-slate-900 border-slate-800 text-slate-100"
            : "bg-white border-slate-200 text-slate-900"
        }`}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between ${
            isDark ? "border-slate-800" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <FaStar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base">Starred Messages</h3>
              <p
                className={`text-xs ${isDark ? "text-slate-400" : "text-slate-500"}`}
              >
                Your bookmarked messages across Aurora
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-xl ${
              isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
            }`}
          >
            <FaTimes className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2">
          <div className="relative">
            <FaSearch className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search starred messages..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                isDark
                  ? "bg-slate-800 border-slate-700 text-white"
                  : "bg-slate-100 border-transparent text-slate-900"
              }`}
            />
          </div>
        </div>

        <div className="p-5 pt-2 space-y-2.5 overflow-y-auto flex-1">
          {loading ? (
            <p className="text-xs text-center py-10 text-slate-400">
              Loading starred messages...
            </p>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12">
              <FaStar className="w-8 h-8 text-amber-400/50 mx-auto mb-2" />
              <p className="text-sm font-semibold">No starred messages yet</p>
              <p
                className={`text-xs mt-1 ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                Tap the options menu on any message bubble to bookmark it here.
              </p>
            </div>
          ) : (
            filtered.map((msg) => (
              <div
                key={msg._id}
                className={`p-3.5 rounded-2xl border transition ${
                  isDark
                    ? "bg-slate-800/60 border-slate-700/70"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={msg.sender?.profilePicture}
                      alt={msg.sender?.username}
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                    <span className="text-xs font-semibold truncate">
                      {msg.sender?.username || "User"}
                    </span>
                    {msg.conversation?.isGroup && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 truncate">
                        in {msg.conversation.groupName}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {formatTimestamp(msg.createdAt)}
                  </span>
                </div>

                <div className="flex items-start gap-2 text-sm">
                  {renderTypeIcon(msg.contentType)}
                  <p className="flex-1 break-words line-clamp-3">
                    {getMessagePreviewText(msg)}
                  </p>
                </div>

                {msg.contentType === "image" && msg.imageOrVideoUrl && (
                  <img
                    src={msg.imageOrVideoUrl}
                    alt="Starred"
                    className="mt-2 rounded-xl max-h-36 object-cover"
                  />
                )}

                <div className="flex items-center justify-end gap-2 mt-2.5">
                  <button
                    type="button"
                    onClick={() => handleUnstar(msg._id)}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-lg text-amber-400 hover:bg-amber-500/10 transition"
                  >
                    Unstar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJump(msg)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-indigo-600/15 text-indigo-400 hover:bg-indigo-600/25 transition"
                  >
                    <span>Open Chat</span>
                    <FaArrowRight className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
