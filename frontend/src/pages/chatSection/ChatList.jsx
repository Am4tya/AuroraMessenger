import React, { useEffect, useRef, useState } from "react";
import useLayoutStore from "../../store/LayoutStore";
import useThemeStore from "../../store/themeStore";
import useUserStore from "../../store/useUserStore";
import { useChatStore } from "../../store/chatStore";
import useFriendStore from "../../store/useFriendStore";
import useStatusStore from "../../store/useStatusStore";
import {
  FaArchive,
  FaBell,
  FaBellSlash,
  FaCalendarAlt,
  FaFileAlt,
  FaHeadphones,
  FaImage,
  FaLock,
  FaPhoneAlt,
  FaPoll,
  FaThumbtack,
  FaTrash,
  FaUserCircle,
  FaUsers,
  FaVideo,
} from "react-icons/fa";
import {
  LuEllipsis,
  LuSearch,
  LuStar,
  LuUserPlus,
  LuUsers,
  LuX,
} from "react-icons/lu";
import { motion } from "framer-motion";
import { toast } from "react-toastify";
import formatTimestamp from "../../utils/formatTime";
import { isEncryptedCiphertext } from "../../utils/e2ee";
import { maskSpoilersForPreview } from "../../components/RichMessageText";
import { CreateGroupModal, StarredMessagesModal } from "./GroupAndForwardModals";

const ChatList = ({ contacts = [] }) => {
  const setSelectedContact = useLayoutStore(
    (state) => state.setSelectedContact,
  );
  const selectedContact = useLayoutStore((state) => state.selectedContact);
  const { theme } = useThemeStore();
  const { user } = useUserStore();
  const {
    isUserOnline,
    updateConversationPreferences,
    deleteConversation,
  } = useChatStore();
  const { openFriendsModal, incomingRequests, clearConversationUnread } =
    useFriendStore();
  const { statuses, getContactStoryMeta, openStoryViewer } = useStatusStore();
  void statuses;

  const [searchTerms, setSearchTerms] = useState("");
  const [filter, setFilter] = useState("all"); // all | groups | online | unread | archived
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showStarredModal, setShowStarredModal] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [confirmDeleteContact, setConfirmDeleteContact] = useState(null);
  const [deletingConv, setDeletingConv] = useState(false);
  const menuRef = useRef(null);
  const isDark = theme === "dark";

  useEffect(() => {
    const closeMenu = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", closeMenu);
    return () => document.removeEventListener("mousedown", closeMenu);
  }, []);

  const archivedCount = contacts.filter((c) => c.isArchived).length;
  const activeCount = contacts.filter((c) => !c.isArchived).length;

  const filteredContacts = contacts.filter((contact) => {
    const matchesSearch =
      contact?.username?.toLowerCase().includes(searchTerms.toLowerCase()) ||
      contact?.email?.toLowerCase().includes(searchTerms.toLowerCase()) ||
      contact?.phoneNumber?.includes(searchTerms);

    if (!matchesSearch) return false;

    if (filter === "archived") return Boolean(contact?.isArchived);
    if (contact?.isArchived) return false;

    if (filter === "groups") return Boolean(contact?.isGroup);
    if (filter === "online") return !contact?.isGroup && isUserOnline(contact?._id);
    if (filter === "unread") {
      const lastReceiver =
        contact?.conversation?.lastMessage?.receiver?._id ||
        contact?.conversation?.lastMessage?.receiver;
      return (
        contact?.conversation?.unreadCount > 0 &&
        String(lastReceiver || "") === String(user?._id || "")
      );
    }
    return true;
  });

  const handleTogglePreference = async (e, contact, key, nextVal) => {
    e.stopPropagation();
    setOpenMenuId(null);
    const convId = contact?.conversation?._id || (contact?.isGroup ? contact._id : null);
    if (!convId) {
      toast.info("Send a message first to customize this chat.");
      return;
    }
    try {
      await updateConversationPreferences(convId, { [key]: nextVal });
      const labelMap = {
        pin: nextVal ? "Chat pinned to top" : "Chat unpinned",
        mute: nextVal ? "Notifications muted" : "Notifications unmuted",
        archive: nextVal ? "Chat archived" : "Chat moved back to inbox",
      };
      toast.success(labelMap[key]);
    } catch {
      toast.error("Could not update chat preference");
    }
  };

  const handleConfirmDeleteConversation = async () => {
    if (!confirmDeleteContact) return;
    const convId =
      confirmDeleteContact?.conversation?._id ||
      (confirmDeleteContact?.isGroup ? confirmDeleteContact._id : null);
    if (!convId) {
      setConfirmDeleteContact(null);
      return;
    }
    setDeletingConv(true);
    try {
      await deleteConversation(convId);
      toast.success(
        confirmDeleteContact.isGroup
          ? `Deleted group "${confirmDeleteContact.username}"`
          : `Conversation with ${confirmDeleteContact.username} deleted`,
      );
      setConfirmDeleteContact(null);
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not delete conversation",
      );
    } finally {
      setDeletingConv(false);
    }
  };

  const renderLastMessagePreview = (contact) => {
    const lastMsg = contact?.conversation?.lastMessage;
    if (!lastMsg) {
      return contact?.isGroup
        ? `${contact.participants?.length || 1} members · Tap to chat`
        : "Tap to start chatting";
    }
    const senderPrefix =
      contact?.isGroup && lastMsg.sender?.username
        ? `${
            (lastMsg.sender?._id || lastMsg.sender) === user?._id
              ? "You"
              : lastMsg.sender.username.split(" ")[0]
          }: `
        : "";

    if (lastMsg.contentType === "system") {
      return <span className="italic opacity-80">{lastMsg.content}</span>;
    }

    if (lastMsg.isViewOnce) {
      const label = lastMsg.contentType === "video" ? "View once video" : "View once photo";
      return (
        <span className="inline-flex items-center gap-1.5">
          {senderPrefix}
          <span className="w-3.5 h-3.5 rounded-full border border-dashed border-current inline-flex items-center justify-center text-[8px] font-bold">
            1
          </span>
          {label}
        </span>
      );
    }

    if (lastMsg.contentType === "image" && !lastMsg.content) {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaImage className="w-3 h-3" /> Photo
        </span>
      );
    }
    if (lastMsg.contentType === "video" && !lastMsg.content) {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaVideo className="w-3 h-3" /> Video
        </span>
      );
    }
    if (lastMsg.contentType === "document") {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaFileAlt className="w-3 h-3" /> {lastMsg.content || "File"}
        </span>
      );
    }
    if (lastMsg.contentType === "audio") {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaHeadphones className="w-3 h-3" /> Voice Note
        </span>
      );
    }
    if (lastMsg.contentType === "poll") {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaPoll className="w-3 h-3" /> {lastMsg.content || "Poll"}
        </span>
      );
    }
    if (lastMsg.contentType === "event") {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaCalendarAlt className="w-3 h-3" /> {lastMsg.content || "Event"}
        </span>
      );
    }
    if (lastMsg.contentType === "contact") {
      return (
        <span className="inline-flex items-center gap-1">
          {senderPrefix}
          <FaUserCircle className="w-3 h-3" /> {lastMsg.content || "Contact"}
        </span>
      );
    }
    if (lastMsg.contentType === "call") {
      return (
        <span className="inline-flex items-center gap-1">
          <FaPhoneAlt className="w-2.5 h-2.5" /> {lastMsg.content || "Call"}
        </span>
      );
    }
    if (lastMsg.isEncrypted || isEncryptedCiphertext(lastMsg.content)) {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-500/90">
          {senderPrefix}
          <FaLock className="w-2.5 h-2.5 shrink-0" /> End-to-end encrypted message
        </span>
      );
    }
    return `${senderPrefix}${maskSpoilersForPreview(lastMsg.content) || "Tap to start chatting"}`;
  };

  return (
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
          <h2 className="text-[18px] font-semibold tracking-tight">Messages</h2>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums ${
              isDark
                ? "bg-slate-800 text-slate-400"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {activeCount}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowStarredModal(true)}
            className={`p-2 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title="Starred messages"
          >
            <LuStar className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            className={`p-2 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title="New group"
          >
            <LuUsers className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            onClick={() =>
              openFriendsModal(
                incomingRequests.length > 0 ? "requests" : "discover",
              )
            }
            className={`relative p-2 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title="Find & add friends"
          >
            <LuUserPlus className="w-[17px] h-[17px]" />
            {incomingRequests.length > 0 && (
              <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-3.5 pb-2.5">
        <div className="relative">
          <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Search chats..."
            className={`w-full pl-9 pr-8 py-2 rounded-xl text-[13px] border focus:outline-none transition ${
              isDark
                ? "bg-slate-950/60 text-slate-100 border-slate-800 focus:border-indigo-500/60 placeholder-slate-500"
                : "bg-slate-100/90 text-slate-900 border-transparent focus:border-slate-300 focus:bg-white placeholder-slate-400"
            }`}
            value={searchTerms}
            onChange={(e) => setSearchTerms(e.target.value)}
          />
          {searchTerms && (
            <button
              type="button"
              onClick={() => setSearchTerms("")}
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
          { id: "groups", label: "Groups" },
          { id: "online", label: "Online" },
          { id: "unread", label: "Unread" },
          {
            id: "archived",
            label: archivedCount > 0 ? `Archived (${archivedCount})` : "Archived",
          },
        ].map((pill) => (
          <button
            key={pill.id}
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

      {/* Contact List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
        {filteredContacts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${
                isDark
                  ? "bg-slate-800 text-indigo-400"
                  : "bg-indigo-50 text-indigo-600"
              }`}
            >
              {filter === "groups" ? (
                <FaUsers className="w-6 h-6" />
              ) : filter === "archived" ? (
                <FaArchive className="w-6 h-6" />
              ) : (
                <LuUserPlus className="w-6 h-6" />
              )}
            </div>
            <p className="text-sm font-semibold mb-1">
              {contacts.length === 0
                ? "No friends yet"
                : filter === "groups"
                  ? "No group chats yet"
                  : filter === "archived"
                    ? "No archived chats"
                    : "No conversations match"}
            </p>
            <p
              className={`text-xs mb-4 ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              {contacts.length === 0
                ? "Search by name, email, or phone number to add friends on Aurora."
                : filter === "groups"
                  ? "Create a group to chat with multiple friends at once."
                  : "Try another filter or search keyword."}
            </p>
            {contacts.length === 0 && (
              <button
                onClick={() => openFriendsModal("discover")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  isDark
                    ? "bg-slate-100 text-slate-950 hover:bg-white"
                    : "bg-slate-900 text-white hover:bg-slate-800"
                }`}
              >
                Find &amp; Add Friends
              </button>
            )}
            {filter === "groups" && contacts.length > 0 && (
              <button
                onClick={() => setShowCreateGroup(true)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  isDark
                    ? "bg-slate-100 text-slate-950 hover:bg-white"
                    : "bg-slate-900 text-white hover:bg-slate-800"
                }`}
              >
                Create New Group
              </button>
            )}
          </div>
        ) : (
          filteredContacts.map((contact) => {
            const isSelected = selectedContact?._id === contact?._id;
            const online = !contact?.isGroup && isUserOnline(contact?._id);
            const lastReceiver =
              contact?.conversation?.lastMessage?.receiver?._id ||
              contact?.conversation?.lastMessage?.receiver;
            const unread =
              !isSelected &&
              contact?.conversation &&
              contact?.conversation?.unreadCount > 0 &&
              String(lastReceiver || "") === String(user?._id || "");
            const hasConversation = Boolean(
              contact?.conversation?._id || contact?.isGroup,
            );
            const menuOpen = openMenuId === contact?._id;
            const storyMeta = !contact?.isGroup
              ? getContactStoryMeta(contact?._id, user?._id)
              : { hasStory: false, hasUnviewed: false };

            return (
              <motion.div
                key={contact?._id}
                whileTap={{ scale: 0.99 }}
                onClick={() => {
                  const convId =
                    contact?.conversation?._id ||
                    (contact?.isGroup ? contact._id : null);
                  if (convId) clearConversationUnread(convId);
                  setSelectedContact(contact);
                }}
                className={`group relative px-2.5 py-2.5 rounded-xl flex items-center cursor-pointer transition-colors ${
                  isSelected
                    ? isDark
                      ? "bg-slate-800/90 text-white"
                      : "bg-slate-100 text-slate-950"
                    : isDark
                      ? "hover:bg-slate-800/45"
                      : "hover:bg-slate-50"
                }`}
              >
                <div
                  className="relative shrink-0"
                  onClick={(e) => {
                    if (storyMeta.hasStory) {
                      e.stopPropagation();
                      openStoryViewer(contact._id, user?._id);
                    }
                  }}
                  title={
                    storyMeta.hasStory
                      ? `View ${contact?.username}'s story`
                      : undefined
                  }
                >
                  {storyMeta.hasStory ? (
                    <div
                      className={`p-[2.5px] rounded-full transition-transform hover:scale-105 cursor-pointer ${
                        storyMeta.hasUnviewed
                          ? "bg-gradient-to-tr from-indigo-500 via-violet-500 to-teal-400 shadow-sm shadow-indigo-500/30"
                          : isDark
                            ? "bg-slate-600"
                            : "bg-slate-300"
                      }`}
                    >
                      <div
                        className={`p-[2px] rounded-full ${
                          isDark ? "bg-slate-900" : "bg-white"
                        }`}
                      >
                        <img
                          src={contact?.profilePicture}
                          alt={contact?.username}
                          className="w-11 h-11 rounded-full object-cover"
                        />
                      </div>
                    </div>
                  ) : (
                    <img
                      src={contact?.profilePicture}
                      alt={contact?.username}
                      className={`w-12 h-12 object-cover ${
                        contact?.isGroup ? "rounded-2xl" : "rounded-full"
                      }`}
                    />
                  )}
                  {online && (
                    <span
                      className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 ${
                        isDark ? "border-slate-900" : "border-white"
                      }`}
                    />
                  )}
                  {contact?.isGroup && (
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center border-2 ${
                        isDark ? "border-slate-900" : "border-white"
                      }`}
                    >
                      <FaUsers className="w-2 h-2" />
                    </span>
                  )}
                </div>

                <div className="ml-3 flex-1 min-w-0">
                  <div className="flex justify-between items-baseline gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3
                        className={`font-semibold text-sm truncate ${
                          isDark ? "text-white" : "text-slate-900"
                        }`}
                      >
                        {contact?.username}
                      </h3>
                      {contact?.isPinned && (
                        <FaThumbtack
                          className="w-2.5 h-2.5 text-indigo-400 shrink-0 rotate-45"
                          title="Pinned"
                        />
                      )}
                      {contact?.isMuted && (
                        <FaBellSlash
                          className="w-2.5 h-2.5 text-slate-400 shrink-0"
                          title="Muted"
                        />
                      )}
                    </div>
                    {contact?.conversation?.lastMessage?.createdAt && (
                      <span
                        className={`text-[11px] shrink-0 ${
                          unread
                            ? "text-indigo-500 font-semibold"
                            : "text-slate-400"
                        }`}
                      >
                        {formatTimestamp(
                          contact.conversation.lastMessage.createdAt,
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex justify-between items-center gap-2 mt-0.5">
                    <p
                      className={`text-xs truncate ${
                        unread
                          ? isDark
                            ? "text-slate-200 font-medium"
                            : "text-slate-800 font-medium"
                          : isDark
                            ? "text-slate-400"
                            : "text-slate-500"
                      }`}
                    >
                      {renderLastMessagePreview(contact)}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {unread && (
                        <span className="min-w-[20px] h-5 px-1.5 flex items-center justify-center bg-indigo-600 text-white text-[11px] font-bold rounded-full">
                          {contact.conversation.unreadCount}
                        </span>
                      )}
                      {hasConversation && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(menuOpen ? null : contact._id);
                          }}
                          className={`p-1 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 transition ${
                            menuOpen ? "opacity-100" : ""
                          } ${
                            isDark
                              ? "hover:bg-slate-700 text-slate-300"
                              : "hover:bg-slate-200 text-slate-600"
                          }`}
                          title="Chat options"
                        >
                          <LuEllipsis className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Per-Chat Context Menu */}
                {menuOpen && (
                  <div
                    ref={menuRef}
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute right-3 top-12 z-30 w-44 rounded-2xl border shadow-xl py-1.5 text-xs ${
                      isDark
                        ? "bg-slate-900 border-slate-700 text-slate-100"
                        : "bg-white border-slate-200 text-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) =>
                        handleTogglePreference(e, contact, "pin", !contact.isPinned)
                      }
                      className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-left ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                    >
                      <FaThumbtack className="w-3 h-3 text-indigo-400" />
                      <span>{contact.isPinned ? "Unpin chat" : "Pin to top"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleTogglePreference(e, contact, "mute", !contact.isMuted)
                      }
                      className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-left ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                    >
                      {contact.isMuted ? (
                        <FaBell className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <FaBellSlash className="w-3 h-3 text-amber-400" />
                      )}
                      <span>
                        {contact.isMuted ? "Unmute alerts" : "Mute alerts"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleTogglePreference(
                          e,
                          contact,
                          "archive",
                          !contact.isArchived,
                        )
                      }
                      className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-left ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                    >
                      <FaArchive className="w-3 h-3 text-sky-400" />
                      <span>
                        {contact.isArchived ? "Unarchive chat" : "Archive chat"}
                      </span>
                    </button>
                    <div
                      className={`my-1 h-px ${
                        isDark ? "bg-slate-800" : "bg-slate-100"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuId(null);
                        setConfirmDeleteContact(contact);
                      }}
                      className={`w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-rose-500 ${
                        isDark ? "hover:bg-rose-500/10" : "hover:bg-rose-50"
                      }`}
                    >
                      <FaTrash className="w-3 h-3" />
                      <span>Delete conversation</span>
                    </button>
                  </div>
                )}
              </motion.div>
            );
          })
        )}
      </div>

      {showCreateGroup && (
        <CreateGroupModal
          isDark={isDark}
          contacts={contacts}
          onClose={() => setShowCreateGroup(false)}
          onGroupCreated={(group) => setSelectedContact(group)}
        />
      )}

      {showStarredModal && (
        <StarredMessagesModal
          isDark={isDark}
          contacts={contacts}
          onClose={() => setShowStarredModal(false)}
          onSelectContact={(contact) => setSelectedContact(contact)}
        />
      )}

      {/* Delete Conversation Confirmation Modal */}
      {confirmDeleteContact && (
        <div
          onClick={() => !deletingConv && setConfirmDeleteContact(null)}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-sm rounded-3xl border shadow-2xl p-6 ${
              isDark
                ? "bg-slate-900 border-slate-800 text-slate-100"
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center mb-4">
              <FaTrash className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold mb-1">Delete conversation?</h3>
            <p
              className={`text-xs leading-relaxed mb-5 ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              This will permanently remove all messages in your chat with{" "}
              <span className="font-semibold text-rose-500">
                {confirmDeleteContact.username}
              </span>
              . This action cannot be undone.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingConv}
                onClick={() => setConfirmDeleteContact(null)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-semibold transition ${
                  isDark
                    ? "bg-slate-800 hover:bg-slate-700 text-slate-200"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingConv}
                onClick={handleConfirmDeleteConversation}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-md shadow-rose-500/20 disabled:opacity-50 transition"
              >
                {deletingConv ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatList;
