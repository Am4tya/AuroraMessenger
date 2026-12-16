import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import useThemeStore from "../../store/themeStore";
import useUserStore from "../../store/useUserStore";
import { useChatStore } from "../../store/chatStore";
import useFriendStore from "../../store/useFriendStore";
import useStatusStore from "../../store/useStatusStore";
import useSettingsStore from "../../store/useSettingsStore";
import { blockUserApi, unblockUserApi } from "../../services/user.service";
import { assistChatDraftApi } from "../../services/ai.service";
import useOutsideclick from "../../hooks/useOutsideclick";
import { isToday, isYesterday, format } from "date-fns";
import { toast } from "react-toastify";
import {
  FaArrowLeft,
  FaBan,
  FaClock,
  FaCrown,
  FaDownload,
  FaEnvelope,
  FaFileAlt,
  FaLock,
  FaMagic,
  FaPen,
  FaPhoneAlt,
  FaReply,
  FaShieldAlt,
  FaSignOutAlt,
  FaThumbtack,
  FaTimes,
  FaUpload,
  FaUserMinus,
  FaUserPlus,
  FaUsers,
  FaVideo,
} from "react-icons/fa";
import {
  LuArrowUp,
  LuCamera,
  LuCode,
  LuEyeOff,
  LuFlame,
  LuMic,
  LuPanelRight,
  LuPencil,
  LuPhone,
  LuPlus,
  LuSearch,
  LuSmile,
  LuSparkles,
  LuType,
  LuUserPlus,
  LuVideo,
} from "react-icons/lu";
import MessageBubble from "./MessageBubble";
import {
  AddGroupMembersModal,
  ForwardMessageModal,
} from "./GroupAndForwardModals";
import AvatarCropModal from "../../components/AvatarCropModal";
import AuroraAttachTray from "./AuroraAttachTray";
import {
  AudioRecorderModal,
  CameraCaptureModal,
  CreateEventModal,
  CreatePollModal,
  ShareContactModal,
  StickerPickerModal,
} from "./AttachmentModals";
import EmojiPicker from "emoji-picker-react";
import AuroraLogo from "../../components/AuroraLogo";
import E2eeVisualizerModal from "../../components/E2eeVisualizerModal";
import useVideoCallStore from "../../store/videoCallStore";
import useGroupCallStore from "../../store/groupCallStore";
import { getSocket } from "../../services/chat.service";
import { computeSafetyNumber } from "../../utils/e2ee";
import {
  generateSmartReplies,
  summarizeConversationLocally,
} from "../../utils/auroraAI";

const isValidate = (date) => {
  return date instanceof Date && !isNaN(date);
};

const ChatWindow = ({ selectedContact, setSelectedContact }) => {
  const [message, setMessage] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showAttachTray, setShowAttachTray] = useState(false);
  const [activeAttachModal, setActiveAttachModal] = useState(null); // "camera" | "audio" | "poll" | "event" | "contact" | "sticker"
  const [filePreview, setFilePreview] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [isViewOnce, setIsViewOnce] = useState(false);
  const [viewOnceLightbox, setViewOnceLightbox] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [chatSearch, setChatSearch] = useState("");
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [forwardingMessage, setForwardingMessage] = useState(null);
  const [pinnedIndex, setPinnedIndex] = useState(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showAddMembersModal, setShowAddMembersModal] = useState(false);
  const [pendingGroupPhotoFile, setPendingGroupPhotoFile] = useState(null);
  const [uploadingGroupPhoto, setUploadingGroupPhoto] = useState(false);
  const [editingGroupDetails, setEditingGroupDetails] = useState(false);
  const [editGroupName, setEditGroupName] = useState("");
  const [editGroupDesc, setEditGroupDesc] = useState("");
  const [groupActionLoading, setGroupActionLoading] = useState(false);
  const [showE2EEModal, setShowE2EEModal] = useState(false);
  const [showE2eeVisualizer, setShowE2eeVisualizer] = useState(false);
  const [safetyNumber, setSafetyNumber] = useState(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [dismissedSmartReplyId, setDismissedSmartReplyId] = useState(null);
  const [showAiRewriteMenu, setShowAiRewriteMenu] = useState(false);
  const [rewritingDraft, setRewritingDraft] = useState(false);
  const [showFormatBar, setShowFormatBar] = useState(false);

  const typingTimeoutRef = useRef(null);
  const messageEndRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const attachContainerRef = useRef(null);
  const mediaInputRef = useRef(null);
  const docInputRef = useRef(null);
  const groupPhotoInputRef = useRef(null);
  const inputRef = useRef(null);

  const { theme } = useThemeStore();
  const { user, setUser } = useUserStore();
  const { chatWallpaper, enterToSend } = useSettingsStore();
  const { contacts, openFriendsModal, fetchContacts } = useFriendStore();
  const { statuses, getContactStoryMeta, openStoryViewer } = useStatusStore();
  const {
    activeGroupCall,
    ongoingGroupCalls,
    setOngoingGroupCall,
    joinGroupCall,
  } = useGroupCallStore();
  void statuses;

  const isDark = theme === "dark";

  const wallpaperClass =
    chatWallpaper === "minimal"
      ? isDark
        ? "bg-[#0b1120]"
        : "bg-slate-100"
      : chatWallpaper === "glow"
        ? isDark
          ? "aurora-chat-glow-dark"
          : "aurora-chat-glow-light"
        : isDark
          ? "aurora-chat-bg-dark"
          : "aurora-chat-bg-light";

  const isContactBlocked = useMemo(() => {
    if (!selectedContact?._id || !user?.blockedUsers) return false;
    return user.blockedUsers.some(
      (b) => (b?._id || b) === selectedContact._id,
    );
  }, [selectedContact?._id, user?.blockedUsers]);

  const handleToggleBlockContact = async () => {
    if (!selectedContact?._id) return;
    try {
      const res = isContactBlocked
        ? await unblockUserApi(selectedContact._id)
        : await blockUserApi(selectedContact._id);
      if (res.status === "success") {
        setUser({ ...user, blockedUsers: res.data || [] });
        toast.info(
          isContactBlocked
            ? `Unblocked ${selectedContact.username}`
            : `Blocked ${selectedContact.username}`,
        );
      }
    } catch (error) {
      toast.error(error?.message || "Failed to update block status");
    }
  };

  const {
    messages,
    currentConversation,
    typingUsers,
    recordingUsers,
    myPublicKey,
    myKeyFingerprint,
    sendMessage,
    editMessage,
    votePoll,
    rsvpEvent,
    togglePinMessage,
    toggleStarMessage,
    markViewOnceOpened,
    updateGroup,
    updateDisappearingTimer,
    fetchMassages,
    fetchConversations,
    clearActiveMessages,
    conversations,
    isUserTyping,
    isUserRecording,
    startTyping,
    stopTyping,
    startRecording,
    stopRecording,
    getUserLastSeen,
    isUserOnline,
    checkUserStatus,
    deleteMessage,
    addReaction,
  } = useChatStore();

  useOutsideclick(attachContainerRef, () => {
    if (showAttachTray) setShowAttachTray(false);
  });

  useOutsideclick(emojiPickerRef, () => {
    if (showEmojiPicker) setShowEmojiPicker(false);
  });

  const liveContact = useMemo(() => {
    if (!selectedContact?._id) return null;
    return (
      contacts.find((c) => c._id === selectedContact._id) || selectedContact
    );
  }, [contacts, selectedContact]);

  const isGroup = Boolean(liveContact?.isGroup);
  const online = !isGroup && isUserOnline(liveContact?._id);
  const lastSeen = !isGroup ? getUserLastSeen(liveContact?._id) : null;

  // Resolve active conversation for selected contact or group
  const activeConversation = useMemo(() => {
    if (!liveContact?._id) return null;
    if (liveContact.isGroup) {
      return (
        conversations?.data?.find((conv) => conv._id === liveContact._id) ||
        liveContact.conversation ||
        null
      );
    }
    return (
      conversations?.data?.find(
        (conv) =>
          !conv.isGroup &&
          conv.participants.some(
            (participant) => (participant._id || participant) === liveContact._id,
          ),
      ) ||
      liveContact.conversation ||
      null
    );
  }, [liveContact, conversations]);

  const activeConvId =
    activeConversation?._id ||
    (isGroup ? liveContact?._id : null) ||
    currentConversation;

  const groupTypingLabel = useMemo(() => {
    if (!isGroup || !activeConvId || !typingUsers?.has(activeConvId)) {
      return null;
    }
    const ids = Array.from(typingUsers.get(activeConvId)).filter(
      (id) => id !== user?._id,
    );
    if (ids.length === 0) return null;
    const first = liveContact?.participants?.find(
      (p) => (p._id || p) === ids[0],
    );
    return ids.length === 1 && first?.username
      ? `${first.username.split(" ")[0]} is typing`
      : "Someone is typing";
  }, [isGroup, activeConvId, typingUsers, user?._id, liveContact?.participants]);

  const groupRecordingLabel = useMemo(() => {
    if (!isGroup || !activeConvId || !recordingUsers?.has(activeConvId)) {
      return null;
    }
    const ids = Array.from(recordingUsers.get(activeConvId)).filter(
      (id) => id !== user?._id,
    );
    if (ids.length === 0) return null;
    const first = liveContact?.participants?.find(
      (p) => (p._id || p) === ids[0],
    );
    return ids.length === 1 && first?.username
      ? `${first.username.split(" ")[0]} is recording audio`
      : "Someone is recording audio";
  }, [isGroup, activeConvId, recordingUsers, user?._id, liveContact?.participants]);

  const isRecording = isGroup
    ? Boolean(groupRecordingLabel)
    : isUserRecording(liveContact?._id);

  const isTyping = isGroup
    ? Boolean(groupTypingLabel)
    : isUserTyping(liveContact?._id);

  // Broadcast live "recording audio..." activity while AudioRecorderModal is open
  useEffect(() => {
    if (activeAttachModal !== "audio" || !activeConvId) return undefined;
    const targetReceiver = isGroup ? null : liveContact?._id;
    startRecording(targetReceiver);
    const keepAlive = setInterval(() => {
      startRecording(targetReceiver);
    }, 10000);
    return () => {
      clearInterval(keepAlive);
      stopRecording(targetReceiver);
    };
  }, [activeAttachModal, activeConvId, isGroup, liveContact?._id, startRecording, stopRecording]);

  const disappearingDuration =
    activeConversation?.disappearingDuration ??
    liveContact?.conversation?.disappearingDuration ??
    0;

  const isGroupAdmin = useMemo(() => {
    if (!isGroup || !user?._id) return false;
    const admins =
      activeConversation?.admins || liveContact?.admins || [];
    return admins.some((a) => (a?._id || a) === user._id);
  }, [isGroup, user?._id, activeConversation?.admins, liveContact?.admins]);

  const groupParticipants = useMemo(() => {
    if (!isGroup) return [];
    return activeConversation?.participants || liveContact?.participants || [];
  }, [isGroup, activeConversation?.participants, liveContact?.participants]);

  useEffect(() => {
    if (!liveContact?._id) return;
    if (!isGroup) {
      checkUserStatus(liveContact._id);
    }
    const targetConvId =
      activeConversation?._id || (isGroup ? liveContact._id : null);
    if (targetConvId) {
      fetchMassages(targetConvId);
    } else {
      clearActiveMessages();
    }
    setReplyingTo(null);
    setEditingMessage(null);
    setShowSearchBar(false);
    setChatSearch("");
    setPinnedIndex(0);
  }, [
    liveContact?._id,
    isGroup,
    activeConversation?._id,
    fetchMassages,
    clearActiveMessages,
    checkUserStatus,
  ]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (message && liveContact && !editingMessage) {
      const targetId = isGroup ? null : liveContact?._id;
      startTyping(targetId);

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }

      typingTimeoutRef.current = setTimeout(() => {
        stopTyping(targetId);
      }, 2000);
    }
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [message, liveContact, isGroup, editingMessage, startTyping, stopTyping]);

  // Revoke temporary blob preview URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      if (filePreview && filePreview.startsWith("blob:")) {
        URL.revokeObjectURL(filePreview);
      }
    };
  }, [filePreview]);

  const attachFile = (file) => {
    if (!file) return;
    setSelectedFile(file);
    setShowAttachTray(false);
    if (file.type.startsWith("image/") || file.type.startsWith("video/")) {
      setFilePreview(URL.createObjectURL(file));
    } else {
      setFilePreview("document");
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      attachFile(file);
    }
    e.target.value = "";
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      attachFile(file);
      toast.info(`Attached "${file.name}"`);
    }
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].type.startsWith("image/")) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          const pastedFile = new File(
            [blob],
            `aurora-paste-${Date.now()}.png`,
            { type: blob.type || "image/png" },
          );
          attachFile(pastedFile);
          toast.info("Screenshot pasted from clipboard");
          break;
        }
      }
    }
  };

  const handleAttachSelect = (id) => {
    setShowAttachTray(false);
    if (id === "media") {
      mediaInputRef.current?.click();
    } else if (id === "document") {
      docInputRef.current?.click();
    } else {
      setActiveAttachModal(id);
    }
  };

  // Send a rich structured message (Poll, Event, Contact, Sticker, or Audio)
  const sendRichAttachment = async ({
    contentType,
    file = null,
    payloadKey = null,
    payloadValue = null,
    extraMeta = {},
    caption = "",
  }) => {
    if (!liveContact) return;
    try {
      const formData = new FormData();
      formData.append("senderId", user?._id);
      if (isGroup) {
        formData.append("conversationId", liveContact._id);
      } else {
        formData.append("receiverId", liveContact._id);
      }
      formData.append("messageStatus", isGroup || online ? "delivered" : "send");
      if (contentType) formData.append("contentType", contentType);
      if (caption) formData.append("content", caption);
      if (file) formData.append("media", file, file.name);
      if (payloadKey && payloadValue) {
        formData.append(payloadKey, JSON.stringify(payloadValue));
      }

      await sendMessage(formData, null, extraMeta);
      fetchContacts();
    } catch (error) {
      console.error("Failed to send attachment", error);
      toast.error("Failed to send attachment");
    }
  };

  const handleStartReply = (msg) => {
    setEditingMessage(null);
    setReplyingTo(msg);
    inputRef.current?.focus();
  };

  const handleStartEdit = (msg) => {
    setReplyingTo(null);
    setEditingMessage(msg);
    setMessage(msg.content || "");
    inputRef.current?.focus();
  };

  const handleSendMessage = async () => {
    if (!liveContact) return;

    // Handle message edit mode
    if (editingMessage) {
      if (!message.trim()) return;
      const ok = await editMessage(editingMessage._id, message.trim());
      if (ok) {
        setEditingMessage(null);
        setMessage("");
      }
      return;
    }

    if (!message.trim() && !selectedFile) return;

    setFilePreview(null);
    try {
      const formData = new FormData();
      formData.append("senderId", user?._id);
      if (isGroup) {
        formData.append("conversationId", liveContact._id);
      } else {
        formData.append("receiverId", liveContact._id);
      }

      const status = isGroup || online ? "delivered" : "send";
      formData.append("messageStatus", status);
      if (message.trim()) {
        formData.append("content", message.trim());
      }
      if (replyingTo?._id) {
        formData.append("replyTo", replyingTo._id);
      }
      if (selectedFile) {
        formData.append("media", selectedFile, selectedFile.name);
        if (
          isViewOnce &&
          (selectedFile.type.startsWith("image/") ||
            selectedFile.type.startsWith("video/"))
        ) {
          formData.append("isViewOnce", "true");
        }
      }

      const replyPreview = replyingTo
        ? {
            _id: replyingTo._id,
            content: replyingTo.content,
            contentType: replyingTo.contentType,
            sender: {
              username:
                replyingTo.sender?.username ||
                ((replyingTo.sender?._id || replyingTo.sender) === user?._id
                  ? user?.username
                  : liveContact?.username),
            },
          }
        : null;

      await sendMessage(formData, replyPreview);
      fetchContacts();

      // Clear state
      setMessage("");
      setFilePreview(null);
      setSelectedFile(null);
      setIsViewOnce(false);
      setShowAttachTray(false);
      setReplyingTo(null);
    } catch (error) {
      console.error("Failed to send message", error);
      toast.error(error?.response?.data?.message || "Failed to send message");
    }
  };

  const handlePinMessage = async (msg) => {
    try {
      const res = await togglePinMessage(msg._id);
      toast.success(res?.message || (msg.isPinned ? "Unpinned" : "Pinned"));
    } catch {
      toast.error("Failed to update pin");
    }
  };

  const handleStarMessage = async (msg) => {
    try {
      const res = await toggleStarMessage(msg._id);
      toast.success(res?.message || "Updated starred message");
    } catch {
      toast.error("Failed to update star");
    }
  };

  const handleSetDisappearing = async (duration) => {
    if (!activeConvId) {
      toast.info("Send a message first to set a disappearing timer.");
      return;
    }
    try {
      await updateDisappearingTimer(activeConvId, duration);
      await Promise.all([fetchConversations(), fetchContacts()]);
      const label =
        duration === 86400
          ? "Disappearing messages set to 24 hours"
          : duration === 604800
            ? "Disappearing messages set to 7 days"
            : "Disappearing messages turned off";
      toast.success(label);
    } catch {
      toast.error("Failed to update disappearing timer");
    }
  };

  const handleSelectGroupPhoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.warning("Please select an image file (JPG, PNG, WebP)");
      e.target.value = "";
      return;
    }
    setPendingGroupPhotoFile(file);
    e.target.value = "";
  };

  const handleUploadCroppedGroupPhoto = async (croppedFile, croppedUrl) => {
    if (croppedUrl && croppedUrl.startsWith("blob:")) {
      URL.revokeObjectURL(croppedUrl);
    }
    setPendingGroupPhotoFile(null);
    if (!isGroup || !liveContact?._id || !croppedFile) return;

    setUploadingGroupPhoto(true);
    try {
      const formData = new FormData();
      formData.append("media", croppedFile, croppedFile.name);
      await updateGroup(liveContact._id, formData);
      toast.success("Group photo updated!");
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not update group photo",
      );
    } finally {
      setUploadingGroupPhoto(false);
    }
  };

  const handleStartEditGroupDetails = () => {
    setEditGroupName(liveContact?.username || "");
    setEditGroupDesc(liveContact?.about || "");
    setEditingGroupDetails(true);
  };

  const handleSaveGroupDetails = async (e) => {
    e.preventDefault();
    if (!isGroup || !liveContact?._id || !editGroupName.trim()) {
      toast.warning("Group name cannot be empty");
      return;
    }
    setGroupActionLoading(true);
    try {
      await updateGroup(liveContact._id, {
        groupName: editGroupName.trim(),
        groupDescription: editGroupDesc.trim(),
      });
      setEditingGroupDetails(false);
      toast.success("Group details updated");
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Could not update group details",
      );
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleRemoveGroupMember = async (memberId, memberName) => {
    if (!isGroup || !memberId) return;
    setGroupActionLoading(true);
    try {
      await updateGroup(liveContact._id, {
        action: "remove_member",
        memberId,
      });
      toast.info(`Removed ${memberName || "member"} from group`);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not remove member");
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleLeaveGroup = async () => {
    if (!isGroup) return;
    setGroupActionLoading(true);
    try {
      await updateGroup(liveContact._id, { action: "leave" });
      toast.info(`Left "${liveContact.username}"`);
      setShowContactInfo(false);
      setSelectedContact(null);
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not leave group");
    } finally {
      setGroupActionLoading(false);
    }
  };

  const handleOpenSharedContact = (shared) => {
    if (!shared) return;
    const match = contacts.find(
      (c) => c._id === (shared.userId || shared._id),
    );
    if (match) {
      setSelectedContact(match);
    } else if (shared.userId && shared.userId !== user?._id) {
      setSelectedContact({
        _id: shared.userId,
        username: shared.username,
        profilePicture: shared.profilePicture,
        email: shared.email,
        phoneNumber: shared.phoneNumber,
        phoneSuffix: shared.phoneSuffix,
        about: shared.about,
        conversation: null,
      });
    } else {
      toast.info("That's your own contact card!");
    }
  };

  const renderDateSeparator = (date) => {
    if (!isValidate(date)) return null;

    let dateString;
    if (isToday(date)) {
      dateString = "Today";
    } else if (isYesterday(date)) {
      dateString = "Yesterday";
    } else {
      dateString = format(date, "EEEE, MMMM d");
    }

    return (
      <div className="flex justify-center my-4">
        <span
          className={`px-3.5 py-1 rounded-full text-xs font-medium shadow-sm ${
            isDark
              ? "bg-slate-800/90 text-slate-300 border border-slate-700/60"
              : "bg-white/90 text-slate-600 border border-slate-200/80"
          }`}
        >
          {dateString}
        </span>
      </div>
    );
  };

  const visibleMessages = useMemo(() => {
    if (!Array.isArray(messages) || !liveContact?._id) return [];
    return messages.filter((msg) => {
      const matchesConv = activeConvId
        ? msg.conversation === activeConvId || !msg.conversation
        : (msg.sender?._id || msg.sender) === liveContact._id ||
          (msg.receiver?._id || msg.receiver) === liveContact._id;

      if (!matchesConv) return false;
      if (!chatSearch.trim()) return true;
      return (
        msg.content?.toLowerCase().includes(chatSearch.toLowerCase()) ||
        msg.fileName?.toLowerCase().includes(chatSearch.toLowerCase()) ||
        msg.poll?.question?.toLowerCase().includes(chatSearch.toLowerCase()) ||
        msg.event?.title?.toLowerCase().includes(chatSearch.toLowerCase())
      );
    });
  }, [messages, liveContact?._id, activeConvId, chatSearch]);

  const pinnedMessages = useMemo(
    () => visibleMessages.filter((m) => m.isPinned),
    [visibleMessages],
  );

  const safePinnedIndex =
    pinnedMessages.length > 0 ? pinnedIndex % pinnedMessages.length : 0;
  const activePinnedMessage = pinnedMessages[safePinnedIndex] || null;

  const isE2EEActive = Boolean(
    isGroup
      ? myPublicKey &&
          ((activeConversation?.encryptedGroupKeys?.length || 0) > 0 ||
            (liveContact?.conversation?.encryptedGroupKeys?.length || 0) > 0)
      : myPublicKey && liveContact?.publicKey,
  );

  // Compute deterministic Signal/WhatsApp-style Safety Number for 1-on-1 E2EE verification
  useEffect(() => {
    let active = true;
    const compute = async () => {
      if (!isGroup && isE2EEActive && myPublicKey && liveContact?.publicKey) {
        const code = await computeSafetyNumber(
          myPublicKey,
          liveContact.publicKey,
        );
        if (active) setSafetyNumber(code);
      } else if (active) {
        setSafetyNumber(null);
      }
    };
    compute();
    return () => {
      active = false;
    };
  }, [isGroup, isE2EEActive, myPublicKey, liveContact?.publicKey]);

  // Contextual Aurora Smart Replies when last message is from another person
  const latestOtherMessage = useMemo(() => {
    if (!visibleMessages.length) return null;
    const last = visibleMessages[visibleMessages.length - 1];
    if (
      last?.contentType === "text" &&
      last?.content &&
      last?.decryptedOk !== false &&
      String(last.sender?._id || last.sender) !== String(user?._id)
    ) {
      return last;
    }
    return null;
  }, [visibleMessages, user?._id]);

  const smartReplies = useMemo(() => {
    if (
      !latestOtherMessage ||
      latestOtherMessage._id === dismissedSmartReplyId ||
      message.trim() ||
      editingMessage
    ) {
      return [];
    }
    return generateSmartReplies(latestOtherMessage.content);
  }, [latestOtherMessage, dismissedSmartReplyId, message, editingMessage]);

  const chatSummary = useMemo(() => {
    if (!showSummaryModal) return null;
    return summarizeConversationLocally(visibleMessages, user?._id);
  }, [showSummaryModal, visibleMessages, user?._id]);

  const sharedMedia = useMemo(() => {
    if (!Array.isArray(messages)) return [];
    return messages.filter(
      (m) =>
        (m.contentType === "image" || m.contentType === "video") &&
        m.imageOrVideoUrl,
    );
  }, [messages]);

  const groupedMessages = useMemo(() => {
    return visibleMessages.reduce((acc, msg) => {
      if (!msg.createdAt) return acc;
      const date = new Date(msg.createdAt);
      if (isValidate(date)) {
        const dateString = format(date, "yyyy-MM-dd");
        if (!acc[dateString]) acc[dateString] = [];
        acc[dateString].push(msg);
      }
      return acc;
    }, {});
  }, [visibleMessages]);

  const handleReaction = (messageId, emoji) => {
    addReaction(messageId, emoji);
  };

  // On-device decrypted chat export (.txt or .json) — zero server round-trip
  const handleExportChat = (exportFormat = "txt") => {
    if (!liveContact || visibleMessages.length === 0) {
      toast.info("No messages in this conversation to export yet.");
      return;
    }

    const safeName = (liveContact.username || "chat")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 32);
    const dateStamp = format(new Date(), "yyyy-MM-dd");

    let fileContent = "";
    let mimeType = "text/plain;charset=utf-8";

    if (exportFormat === "json") {
      mimeType = "application/json;charset=utf-8";
      fileContent = JSON.stringify(
        {
          exportedBy: user?.username || "Aurora User",
          exportedAt: new Date().toISOString(),
          chatName: liveContact.username,
          isGroup,
          totalMessages: visibleMessages.length,
          messages: visibleMessages.map((m) => ({
            id: m._id,
            sender:
              String(m.sender?._id || m.sender) === String(user?._id)
                ? user?.username || "You"
                : m.sender?.username || liveContact.username,
            timestamp: m.createdAt,
            type: m.contentType,
            encrypted: Boolean(m.isEncrypted),
            content: m.content || m.fileName || `[${m.contentType}]`,
          })),
        },
        null,
        2,
      );
    } else {
      const header = [
        `Aurora Messenger — Local Decrypted Chat Export`,
        `Chat: ${liveContact.username}${isGroup ? " (Group)" : ""}`,
        `Exported: ${new Date().toLocaleString()}`,
        `Messages: ${visibleMessages.length}`,
        "=".repeat(56),
        "",
      ].join("\n");

      const lines = visibleMessages.map((m) => {
        const sender =
          String(m.sender?._id || m.sender) === String(user?._id)
            ? user?.username || "You"
            : m.sender?.username || liveContact.username;
        const ts = m.createdAt
          ? format(new Date(m.createdAt), "yyyy-MM-dd HH:mm")
          : "";
        const lockTag = m.isEncrypted ? " [E2EE]" : "";
        const body =
          m.content ||
          (m.fileName ? `[File: ${m.fileName}]` : `[${m.contentType || "Message"}]`);
        return `[${ts}] ${sender}${lockTag}: ${body}`;
      });
      fileContent = `${header}${lines.join("\n")}\n`;
    }

    const blob = new Blob([fileContent], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aurora-${safeName}-${dateStamp}.${exportFormat}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`Exported chat as .${exportFormat.toUpperCase()}`);
  };

  const handleAiRewriteDraft = async (action) => {
    if (!message.trim() || rewritingDraft) return;
    setRewritingDraft(true);
    setShowAiRewriteMenu(false);
    try {
      const res = await assistChatDraftApi({ text: message.trim(), action });
      if (res?.status === "success" && res.data?.text) {
        setMessage(res.data.text);
        inputRef.current?.focus();
        toast.success(`Draft updated (${action})`, { autoClose: 1600 });
      }
    } catch {
      toast.error("Could not refine message right now");
    } finally {
      setRewritingDraft(false);
    }
  };

  const applyTextFormat = (prefix, suffix, placeholder) => {
    const input = inputRef.current;
    const current = message || "";
    const start = input?.selectionStart ?? current.length;
    const end = input?.selectionEnd ?? current.length;
    const selected = current.slice(start, end);
    const inner = selected || placeholder;
    const next =
      current.slice(0, start) + prefix + inner + suffix + current.slice(end);
    setMessage(next);
    setShowFormatBar(false);
    setTimeout(() => {
      if (input) {
        input.focus();
        const innerStart = start + prefix.length;
        const innerEnd = innerStart + inner.length;
        input.setSelectionRange(innerStart, innerEnd);
      }
    }, 20);
  };

  // Query backend if an ongoing group call is active whenever opening a group chat
  useEffect(() => {
    if (!isGroup || !liveContact?._id) return;
    const sock = getSocket();
    if (!sock) return;
    sock.emit(
      "get_ongoing_group_call",
      { conversationId: liveContact._id },
      (res) => {
        if (res?.active) {
          setOngoingGroupCall(liveContact._id, res);
        } else {
          setOngoingGroupCall(liveContact._id, null);
        }
      },
    );
  }, [isGroup, liveContact?._id, setOngoingGroupCall]);

  const ongoingGroupCall = isGroup
    ? ongoingGroupCalls[String(liveContact?._id || "")] || null
    : null;

  const handleCall = (type = "video") => {
    if (!liveContact) return;
    if (isGroup) {
      const { startGroupCall } = useGroupCallStore.getState();
      if (startGroupCall) {
        startGroupCall(liveContact, type);
      }
      return;
    }
    const { initiateCall } = useVideoCallStore.getState();
    initiateCall(
      liveContact?._id,
      liveContact?.username,
      liveContact?.profilePicture,
      type,
    );
  };

  if (!selectedContact) {
    return (
      <>
        <div
          className={`flex-1 flex flex-col items-center justify-center mx-auto h-full text-center p-6 sm:p-8 ${
            isDark ? "bg-[#0b1120] text-slate-100" : "bg-slate-50 text-slate-900"
          }`}
        >
          <div className="max-w-sm flex flex-col items-center">
            <div className="mb-5">
              <AuroraLogo size={64} />
            </div>
            <h2 className="text-[22px] font-semibold tracking-tight mb-2">
              Aurora Messenger
            </h2>
            <p
              className={`text-[13.5px] mb-6 leading-relaxed ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              Select a conversation on the left, or add friends to start
              encrypted chats, stories, and HD calls.
            </p>

            <button
              onClick={() => openFriendsModal("discover")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-semibold transition shadow-sm ${
                isDark
                  ? "bg-slate-100 text-slate-950 hover:bg-white"
                  : "bg-slate-900 text-white hover:bg-slate-800"
              }`}
            >
              <FaUserPlus className="w-3.5 h-3.5" />
              Find &amp; Add Friends
            </button>

            <div
              className={`mt-7 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border ${
                isDark
                  ? "bg-slate-900/70 border-slate-800 text-slate-400"
                  : "bg-white border-slate-200 text-slate-500"
              }`}
            >
              <FaLock className="h-2.5 w-2.5 text-emerald-500" />
              End-to-end encrypted · ECDH P-256 + AES-256-GCM
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex h-full w-full overflow-hidden relative">
        {/* Main Chat Column */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="relative flex-1 h-full min-w-0 flex flex-col"
        >
          {/* Drag-and-Drop Upload Overlay */}
          {isDraggingFile && (
            <div className="absolute inset-0 z-40 bg-indigo-600/20 backdrop-blur-sm border-2 border-dashed border-indigo-500 m-3 rounded-3xl flex flex-col items-center justify-center pointer-events-none">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xl mb-3">
                <FaUpload className="w-7 h-7" />
              </div>
              <p className="text-base font-bold text-indigo-500">
                Drop file to share in Aurora
              </p>
              <p className="text-xs opacity-75 mt-1">
                Photos, videos, PDFs, or documents
              </p>
            </div>
          )}

          {/* Header */}
          <div
            className={`h-[64px] px-4 border-b flex items-center justify-between gap-3 shrink-0 backdrop-blur-md ${
              isDark
                ? "bg-slate-900/90 border-slate-800/90 text-slate-100"
                : "bg-white/95 border-slate-200/90 text-slate-900"
            }`}
          >
            <div className="flex items-center min-w-0">
              <button
                className={`mr-2 md:hidden p-2 rounded-xl ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
                onClick={() => setSelectedContact(null)}
              >
                <FaArrowLeft className="h-4 w-4" />
              </button>

              <div
                onClick={() => setShowContactInfo(!showContactInfo)}
                className="flex items-center gap-3 cursor-pointer min-w-0"
              >
                {(() => {
                  const headerStoryMeta = !isGroup
                    ? getContactStoryMeta(liveContact?._id, user?._id)
                    : { hasStory: false, hasUnviewed: false };
                  return (
                    <div
                      className="relative shrink-0"
                      onClick={(e) => {
                        if (headerStoryMeta.hasStory) {
                          e.stopPropagation();
                          openStoryViewer(liveContact._id, user?._id);
                        }
                      }}
                      title={
                        headerStoryMeta.hasStory
                          ? `View ${liveContact?.username}'s story`
                          : undefined
                      }
                    >
                      {headerStoryMeta.hasStory ? (
                        <div
                          className={`p-[2px] rounded-full transition-transform hover:scale-105 ${
                            headerStoryMeta.hasUnviewed
                              ? "bg-gradient-to-tr from-indigo-500 via-violet-500 to-teal-400"
                              : isDark
                                ? "bg-slate-600"
                                : "bg-slate-300"
                          }`}
                        >
                          <div
                            className={`p-[1.5px] rounded-full ${
                              isDark ? "bg-slate-900" : "bg-white"
                            }`}
                          >
                            <img
                              src={liveContact?.profilePicture}
                              alt={liveContact?.username}
                              className="w-9 h-9 rounded-full object-cover"
                            />
                          </div>
                        </div>
                      ) : (
                        <img
                          src={liveContact?.profilePicture}
                          alt={liveContact?.username}
                          className={`w-10 h-10 object-cover ${
                            isGroup ? "rounded-2xl" : "rounded-full"
                          }`}
                        />
                      )}
                      {online && (
                        <span
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 ${
                            isDark ? "border-slate-900" : "border-white"
                          }`}
                        />
                      )}
                      {isGroup && (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center border-2 ${
                            isDark ? "border-slate-900" : "border-white"
                          }`}
                        >
                          <FaUsers className="w-2 h-2" />
                        </span>
                      )}
                    </div>
                  );
                })()}

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold text-sm truncate">
                      {liveContact?.username}
                    </h2>
                    {isE2EEActive && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowE2EEModal(true);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 transition shrink-0"
                        title={
                          isGroup
                            ? "Group End-to-End Encrypted (AES-256-GCM + HKDF) · Click for details"
                            : "End-to-End Encrypted (ECDH + HKDF-SHA256 + AES-256-GCM + AAD) · Click to verify"
                        }
                      >
                        <FaLock className="w-2.5 h-2.5" />
                        <span>{isGroup ? "Group E2EE" : "E2EE"}</span>
                      </button>
                    )}
                    {disappearingDuration > 0 && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 shrink-0"
                        title="Disappearing messages active"
                      >
                        <FaClock className="w-2.5 h-2.5" />
                        {disappearingDuration === 86400 ? "24h" : "7d"}
                      </span>
                    )}
                  </div>

                  {isRecording ? (
                    <div className="flex items-center gap-1.5 text-xs text-rose-500 font-medium">
                      <LuMic className="w-3 h-3 animate-pulse shrink-0" />
                      <span>{isGroup ? groupRecordingLabel : "recording audio"}</span>
                      <span className="w-1 h-1 rounded-full bg-rose-500 aurora-dot-1" />
                      <span className="w-1 h-1 rounded-full bg-rose-500 aurora-dot-2" />
                      <span className="w-1 h-1 rounded-full bg-rose-500 aurora-dot-3" />
                    </div>
                  ) : isTyping ? (
                    <div className="flex items-center gap-1 text-xs text-indigo-500 font-medium">
                      <span>{isGroup ? groupTypingLabel : "typing"}</span>
                      <span className="w-1 h-1 rounded-full bg-indigo-500 aurora-dot-1" />
                      <span className="w-1 h-1 rounded-full bg-indigo-500 aurora-dot-2" />
                      <span className="w-1 h-1 rounded-full bg-indigo-500 aurora-dot-3" />
                    </div>
                  ) : isGroup ? (
                    <p
                      className={`text-xs truncate ${
                        isDark ? "text-slate-400" : "text-slate-500"
                      }`}
                    >
                      {groupParticipants.length}{" "}
                      {groupParticipants.length === 1 ? "member" : "members"} ·
                      Tap for group info
                    </p>
                  ) : (
                    <p
                      className={`text-xs truncate ${
                        online
                          ? "text-emerald-500 font-medium"
                          : isDark
                            ? "text-slate-400"
                            : "text-slate-500"
                      }`}
                    >
                      {online
                        ? "Online"
                        : lastSeen
                          ? `Last seen ${format(new Date(lastSeen), "HH:mm")}`
                          : "Offline"}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Header Actions */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowSummaryModal(true)}
                className={`p-2 rounded-lg transition ${
                  showSummaryModal
                    ? isDark
                      ? "bg-slate-800 text-slate-100"
                      : "bg-slate-200 text-slate-900"
                    : isDark
                      ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title="Local chat summary"
              >
                <LuSparkles className="h-[17px] w-[17px]" />
              </button>

              <button
                onClick={() => {
                  setShowSearchBar(!showSearchBar);
                  setChatSearch("");
                }}
                className={`p-2 rounded-lg transition ${
                  showSearchBar
                    ? isDark
                      ? "bg-slate-800 text-slate-100"
                      : "bg-slate-200 text-slate-900"
                    : isDark
                      ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title="Search in conversation"
              >
                <LuSearch className="h-[17px] w-[17px]" />
              </button>

              <button
                onClick={() => handleCall("audio")}
                className={`p-2 rounded-lg transition ${
                  isDark
                    ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title={isGroup ? "Group voice call" : "Voice call"}
              >
                <LuPhone className="h-[17px] w-[17px]" />
              </button>

              <button
                onClick={() => handleCall("video")}
                className={`p-2 rounded-lg transition ${
                  isDark
                    ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title={isGroup ? "Group video call" : "Video call"}
              >
                <LuVideo className="h-[18px] w-[18px]" />
              </button>

              <button
                onClick={() => setShowContactInfo(!showContactInfo)}
                className={`p-2 rounded-lg transition ${
                  showContactInfo
                    ? isDark
                      ? "bg-slate-800 text-slate-100"
                      : "bg-slate-200 text-slate-900"
                    : isDark
                      ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                      : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title={
                  isGroup
                    ? "Group info & members"
                    : "Contact info & shared media"
                }
              >
                <LuPanelRight className="h-[17px] w-[17px]" />
              </button>
            </div>
          </div>

          {/* Ongoing Group Call Live Join Banner */}
          {isGroup &&
            ongoingGroupCall &&
            activeGroupCall?.conversationId !== String(liveContact?._id) && (
              <div
                className={`px-4 py-2.5 border-b flex items-center justify-between gap-3 ${
                  isDark
                    ? "bg-emerald-950/50 border-emerald-500/30 text-emerald-200"
                    : "bg-emerald-50 border-emerald-200 text-emerald-800"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="text-xs font-semibold truncate">
                    Group{" "}
                    {ongoingGroupCall.callType === "audio" ? "voice" : "video"}{" "}
                    call in progress
                    {ongoingGroupCall.participantCount
                      ? ` · ${ongoingGroupCall.participantCount} in call`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => joinGroupCall?.(ongoingGroupCall)}
                  className="px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm shrink-0 transition"
                >
                  Join
                </button>
              </div>
            )}

          {/* Pinned Messages Banner */}
          {activePinnedMessage && (
            <div
              onClick={() =>
                pinnedMessages.length > 1 &&
                setPinnedIndex((prev) => (prev + 1) % pinnedMessages.length)
              }
              className={`px-4 py-2 border-b flex items-center justify-between gap-3 cursor-pointer transition ${
                isDark
                  ? "bg-indigo-950/40 border-slate-800 hover:bg-indigo-950/60"
                  : "bg-indigo-50/80 border-indigo-100 hover:bg-indigo-50"
              }`}
              title={
                pinnedMessages.length > 1
                  ? "Click to cycle pinned messages"
                  : "Pinned message"
              }
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
                  <FaThumbtack className="w-3 h-3 rotate-45" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-indigo-400">
                    Pinned Message
                    {pinnedMessages.length > 1
                      ? ` (${safePinnedIndex + 1} of ${pinnedMessages.length})`
                      : ""}
                  </p>
                  <p className="text-xs truncate opacity-85">
                    {activePinnedMessage.content ||
                      activePinnedMessage.fileName ||
                      activePinnedMessage.poll?.question ||
                      activePinnedMessage.event?.title ||
                      "Pinned attachment"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePinMessage(activePinnedMessage);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-500/10 shrink-0"
                title="Unpin message"
              >
                <FaTimes className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* In-Chat Search Bar */}
          {showSearchBar && (
            <div
              className={`px-4 py-2.5 border-b flex items-center gap-2 ${
                isDark
                  ? "bg-slate-900/90 border-slate-800"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <LuSearch className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Search messages, files, polls, or events..."
                autoFocus
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              {chatSearch && (
                <span className="text-xs opacity-60">
                  {visibleMessages.length} found
                </span>
              )}
              <button
                onClick={() => {
                  setShowSearchBar(false);
                  setChatSearch("");
                }}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <FaTimes className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Messages Area */}
          <div
            className={`flex-1 px-4 sm:px-6 py-4 overflow-y-auto ${wallpaperClass}`}
          >
            {visibleMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center opacity-70">
                <p className="text-sm font-medium">
                  {chatSearch
                    ? "No messages match your search"
                    : `Say hello to ${selectedContact.username}!`}
                </p>
                {!chatSearch && (
                  <p className="text-xs mt-1 opacity-75">
                    Send a message, file, poll, event, voice note, or start a
                    call.
                  </p>
                )}
              </div>
            ) : (
              Object.entries(groupedMessages).map(([date, msgs]) => (
                <React.Fragment key={date}>
                  {renderDateSeparator(new Date(date))}
                  {msgs.map((msg) => (
                    <MessageBubble
                      key={msg._id || msg.tempId}
                      message={msg}
                      theme={theme}
                      currentUser={user}
                      isGroup={isGroup}
                      onReact={handleReaction}
                      deleteMessage={deleteMessage}
                      onReply={handleStartReply}
                      onEdit={handleStartEdit}
                      onPin={handlePinMessage}
                      onStar={handleStarMessage}
                      onForward={(m) => setForwardingMessage(m)}
                      isStarred={Boolean(
                        msg.starredBy?.some(
                          (id) => (id?._id || id) === user?._id,
                        ),
                      )}
                      onImageClick={(url) => setLightboxImage(url)}
                      onOpenViewOnce={(payload) => setViewOnceLightbox(payload)}
                      onVotePoll={votePoll}
                      onRsvpEvent={rsvpEvent}
                      onOpenSharedContact={handleOpenSharedContact}
                      onCallBack={isGroup ? undefined : handleCall}
                      highlightTerm={chatSearch}
                    />
                  ))}
                </React.Fragment>
              ))
            )}
            <div ref={messageEndRef} />
          </div>

          {/* Reply / Edit Banner */}
          {(replyingTo || editingMessage) && (
            <div
              className={`px-4 py-2.5 border-t flex items-center justify-between gap-3 ${
                isDark
                  ? "bg-slate-900 border-slate-800"
                  : "bg-indigo-50/70 border-slate-200"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-1 h-8 rounded-full bg-indigo-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-indigo-500 flex items-center gap-1.5">
                    {editingMessage ? (
                      <>
                        <FaPen className="w-3 h-3" /> Editing message
                      </>
                    ) : (
                      <>
                        <FaReply className="w-3 h-3" /> Replying to{" "}
                        {replyingTo.sender?.username ||
                          ((replyingTo.sender?._id || replyingTo.sender) ===
                          user?._id
                            ? "yourself"
                            : selectedContact.username)}
                      </>
                    )}
                  </p>
                  <p className="text-xs opacity-70 truncate">
                    {(editingMessage || replyingTo)?.content ||
                      (editingMessage || replyingTo)?.fileName ||
                      "Attachment"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setReplyingTo(null);
                  setEditingMessage(null);
                  if (editingMessage) setMessage("");
                }}
                className="p-1.5 rounded-lg hover:bg-slate-500/15 text-slate-400"
              >
                <FaTimes className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Media or Document Preview Bar */}
          {filePreview && selectedFile && (
            <div
              className={`relative p-3 border-t flex justify-center ${
                isDark
                  ? "bg-slate-900 border-slate-800"
                  : "bg-slate-50 border-slate-200"
              }`}
            >
              <div className="relative">
                {filePreview === "document" ? (
                  <div
                    className={`px-4 py-3 rounded-2xl border flex items-center gap-3 ${
                      isDark
                        ? "bg-slate-800 border-slate-700"
                        : "bg-white border-slate-200 shadow-sm"
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center">
                      <FaFileAlt className="w-4 h-4" />
                    </div>
                    <div className="max-w-[220px]">
                      <p className="text-xs font-semibold truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] opacity-60">
                        {(selectedFile.size / 1024).toFixed(1)} KB · Ready to
                        send
                      </p>
                    </div>
                  </div>
                ) : selectedFile.type.startsWith("video/") ? (
                  <video
                    src={filePreview}
                    controls
                    className="max-h-44 rounded-2xl shadow-lg"
                  />
                ) : (
                  <img
                    src={filePreview}
                    alt="Attachment preview"
                    className="max-h-44 rounded-2xl shadow-lg object-cover"
                  />
                )}
                <button
                  onClick={() => {
                    setSelectedFile(null);
                    setFilePreview(null);
                    setIsViewOnce(false);
                  }}
                  className="absolute -top-2 -right-2 bg-rose-500 hover:bg-rose-600 text-white rounded-full p-1.5 shadow"
                >
                  <FaTimes className="h-3 w-3" />
                </button>
              </div>
              {filePreview !== "document" &&
                (selectedFile.type.startsWith("image/") ||
                  selectedFile.type.startsWith("video/")) && (
                  <button
                    type="button"
                    onClick={() => setIsViewOnce((prev) => !prev)}
                    className={`ml-3 self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
                      isViewOnce
                        ? "bg-indigo-600 border-indigo-500 text-white shadow-sm"
                        : isDark
                          ? "bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-600"
                          : "bg-white border-slate-200 text-slate-700 hover:border-slate-300"
                    }`}
                    title="Recipient can view this media only once"
                  >
                    <span
                      className={`w-4 h-4 rounded-full border border-dashed flex items-center justify-center text-[10px] font-bold ${
                        isViewOnce ? "border-white" : "border-current"
                      }`}
                    >
                      1
                    </span>
                    <span>{isViewOnce ? "View once ON" : "View once"}</span>
                  </button>
                )}
            </div>
          )}

          {/* Hidden File Inputs */}
          <input
            type="file"
            ref={mediaInputRef}
            onChange={handleFileChange}
            accept="image/*,video/*"
            className="hidden"
          />
          <input
            type="file"
            ref={docInputRef}
            onChange={handleFileChange}
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar"
            className="hidden"
          />

          {/* Aurora Smart Replies Bar */}
          {smartReplies.length > 0 && (
            <div
              className={`px-4 py-2 border-t flex items-center gap-2 overflow-x-auto no-scrollbar ${
                isDark
                  ? "bg-slate-900/95 border-slate-800"
                  : "bg-slate-50/90 border-slate-200"
              }`}
            >
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-400 shrink-0">
                <FaMagic className="w-2.5 h-2.5" /> Smart Reply
              </span>
              <div className="flex items-center gap-1.5 flex-1 overflow-x-auto no-scrollbar">
                {smartReplies.map((replyText, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setMessage(replyText);
                      setDismissedSmartReplyId(latestOtherMessage?._id);
                      inputRef.current?.focus();
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition shrink-0 ${
                      isDark
                        ? "bg-slate-800 border-slate-700 text-slate-200 hover:border-indigo-500 hover:text-white"
                        : "bg-white border-slate-200 text-slate-700 hover:border-indigo-400 hover:text-indigo-600 shadow-sm"
                    }`}
                  >
                    {replyText}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  setDismissedSmartReplyId(latestOtherMessage?._id)
                }
                className="p-1 text-slate-400 hover:text-slate-600 shrink-0"
                title="Dismiss suggestions"
              >
                <FaTimes className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Message Input Bar */}
          <div
            className={`px-3 sm:px-4 py-3 border-t relative ${
              isDark
                ? "bg-slate-900/95 border-slate-800/90"
                : "bg-white border-slate-200/90"
            }`}
          >
            <div
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-2xl border transition-all ${
                isDark
                  ? "bg-slate-950/75 border-slate-800 focus-within:border-indigo-500/60"
                  : "bg-slate-50 border-slate-200/90 focus-within:border-indigo-400 focus-within:bg-white"
              }`}
            >
              {/* Aurora Share Hub (+) Button & Bento Tray */}
              <div ref={attachContainerRef} className="relative">
                <button
                  type="button"
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all ${
                    showAttachTray
                      ? "bg-indigo-600 text-white rotate-45"
                      : isDark
                        ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                        : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
                  }`}
                  onClick={() => setShowAttachTray((prev) => !prev)}
                  title="Attach media, files, polls or voice note"
                >
                  <LuPlus className="h-[18px] w-[18px]" />
                </button>

                <AnimatePresence>
                  {showAttachTray && (
                    <AuroraAttachTray
                      theme={theme}
                      onSelect={handleAttachSelect}
                    />
                  )}
                </AnimatePresence>
              </div>

              {/* Emoji Button */}
              <button
                type="button"
                className={`p-1.5 rounded-lg transition ${
                  isDark
                    ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                    : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
                }`}
                onClick={() => {
                  setShowEmojiPicker(!showEmojiPicker);
                  setShowFormatBar(false);
                }}
                title="Emoji"
              >
                <LuSmile className="h-[18px] w-[18px]" />
              </button>

              {/* Quick Text Formatting & Spoiler Helper */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowFormatBar((prev) => !prev);
                    setShowEmojiPicker(false);
                  }}
                  className={`p-1.5 rounded-lg transition ${
                    showFormatBar
                      ? "bg-indigo-600 text-white"
                      : isDark
                        ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                        : "text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
                  }`}
                  title="Format text (Bold, Italic, Code, Spoiler)"
                >
                  <LuType className="h-[17px] w-[17px]" />
                </button>

                {showFormatBar && (
                  <div
                    className={`absolute left-0 bottom-11 z-40 flex items-center gap-0.5 p-1 rounded-xl border shadow-xl whitespace-nowrap ${
                      isDark
                        ? "bg-slate-900 border-slate-700 text-slate-200"
                        : "bg-white border-slate-200 text-slate-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyTextFormat("**", "**", "bold")}
                      className={`px-2 py-1 rounded-lg text-xs font-bold transition ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                      title="Bold (**text**)"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTextFormat("*", "*", "italic")}
                      className={`px-2 py-1 rounded-lg text-xs italic font-serif transition ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                      title="Italic (*text*)"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTextFormat("~~", "~~", "strike")}
                      className={`px-2 py-1 rounded-lg text-xs line-through transition ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                      title="Strikethrough (~~text~~)"
                    >
                      S
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTextFormat("`", "`", "code")}
                      className={`p-1.5 rounded-lg transition ${
                        isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                      }`}
                      title="Inline code (`code`)"
                    >
                      <LuCode className="w-3.5 h-3.5" />
                    </button>
                    <div
                      className={`w-px h-4 mx-0.5 ${
                        isDark ? "bg-slate-700" : "bg-slate-200"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => applyTextFormat("||", "||", "spoiler")}
                      className={`px-2 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition ${
                        isDark
                          ? "text-indigo-300 hover:bg-indigo-500/20"
                          : "text-indigo-600 hover:bg-indigo-50"
                      }`}
                      title="Hide text as clickable spoiler (||secret||)"
                    >
                      <LuEyeOff className="w-3 h-3" />
                      <span>Spoiler</span>
                    </button>
                  </div>
                )}
              </div>

              {showEmojiPicker && (
                <div
                  ref={emojiPickerRef}
                  className="absolute left-4 bottom-16 z-50"
                >
                  <EmojiPicker
                    onEmojiClick={(emojiObject) => {
                      setMessage((prev) => prev + emojiObject.emoji);
                      setShowEmojiPicker(false);
                    }}
                    theme={theme}
                  />
                </div>
              )}

              <input
                ref={inputRef}
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (enterToSend && e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  } else if (!enterToSend && e.key === "Enter" && e.ctrlKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder={
                  editingMessage
                    ? "Update your message..."
                    : isGroup
                      ? "Message group... (@ to mention)"
                      : enterToSend
                        ? "Message..."
                        : "Message... (Ctrl+Enter to send)"
                }
                className={`flex-grow min-w-0 px-2 py-1.5 bg-transparent text-[14px] focus:outline-none ${
                  isDark
                    ? "text-slate-100 placeholder-slate-500"
                    : "text-slate-900 placeholder-slate-400"
                }`}
              />

              {/* In-Chat AI Polish / Rewrite Popover */}
              {message.trim().length > 2 && (
                <div className="relative">
                  <button
                    type="button"
                    disabled={rewritingDraft}
                    onClick={() => setShowAiRewriteMenu((prev) => !prev)}
                    className={`p-1.5 rounded-lg transition ${
                      showAiRewriteMenu
                        ? "bg-indigo-600 text-white"
                        : isDark
                          ? "text-slate-400 hover:text-indigo-400 hover:bg-slate-800"
                          : "text-slate-500 hover:text-indigo-600 hover:bg-slate-200/70"
                    }`}
                    title="Refine message with Aurora AI"
                  >
                    <LuSparkles
                      className={`h-[16px] w-[16px] ${
                        rewritingDraft ? "animate-spin" : ""
                      }`}
                    />
                  </button>
                  {showAiRewriteMenu && (
                    <div
                      className={`absolute right-0 bottom-11 z-40 w-44 rounded-xl border shadow-xl py-1 text-xs ${
                        isDark
                          ? "bg-slate-900 border-slate-700 text-slate-100"
                          : "bg-white border-slate-200 text-slate-800"
                      }`}
                    >
                      <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Aurora AI Rewrite
                      </p>
                      {[
                        { id: "polish", label: "Polish grammar" },
                        { id: "friendly", label: "Make friendly" },
                        { id: "formal", label: "Make professional" },
                        { id: "shorten", label: "Shorten" },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleAiRewriteDraft(opt.id)}
                          className={`w-full px-3 py-1.5 text-left transition ${
                            isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                onClick={handleSendMessage}
                disabled={!message.trim() && !selectedFile}
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all shrink-0 ${
                  message.trim() || selectedFile
                    ? "bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
                    : isDark
                      ? "bg-slate-800 text-slate-600 cursor-not-allowed"
                      : "bg-slate-200/80 text-slate-400 cursor-not-allowed"
                }`}
                title={editingMessage ? "Save changes" : "Send"}
              >
                <LuArrowUp className="h-4 w-4 stroke-[2.25]" />
              </button>
            </div>
          </div>
        </div>

        {/* Contact / Group Info & Shared Media Side Drawer (Overlay on mobile/tablet, docked on xl+) */}
        {showContactInfo && (
          <>
            <div
              onClick={() => setShowContactInfo(false)}
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] z-30 xl:hidden"
            />
            <div
              className={`fixed inset-y-0 right-0 z-40 w-[88vw] max-w-sm shadow-2xl xl:static xl:z-auto xl:w-80 xl:max-w-none xl:shadow-none shrink-0 border-l h-full flex flex-col overflow-y-auto ${
                isDark
                  ? "bg-slate-900 border-slate-800 text-white"
                  : "bg-white border-slate-200 text-slate-900"
              }`}
            >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                isDark ? "border-slate-800" : "border-slate-100"
              }`}
            >
              <h3 className="font-semibold text-sm">
                {isGroup ? "Group Info" : "Contact Info"}
              </h3>
              <button
                onClick={() => setShowContactInfo(false)}
                className="p-1.5 rounded-lg hover:bg-slate-500/15 text-slate-400"
              >
                <FaTimes className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-6 flex flex-col items-center text-center border-b border-slate-500/15">
              {isGroup && isGroupAdmin && (
                <input
                  ref={groupPhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleSelectGroupPhoto}
                  className="hidden"
                />
              )}

              <div className="relative group mb-3">
                <img
                  src={liveContact.profilePicture}
                  alt={liveContact.username}
                  className={`w-24 h-24 object-cover ring-4 ring-indigo-500/20 ${
                    isGroup ? "rounded-3xl" : "rounded-full"
                  } ${uploadingGroupPhoto ? "opacity-50" : ""}`}
                />
                {isGroup && isGroupAdmin && (
                  <>
                    <button
                      type="button"
                      disabled={uploadingGroupPhoto}
                      onClick={() => groupPhotoInputRef.current?.click()}
                      className="absolute inset-0 bg-slate-950/55 rounded-3xl flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer text-white"
                      title="Change group photo"
                    >
                      <LuCamera className="w-5 h-5 mb-0.5" />
                      <span className="text-[10px] font-semibold">
                        {uploadingGroupPhoto ? "Saving..." : "Change photo"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={uploadingGroupPhoto}
                      onClick={() => groupPhotoInputRef.current?.click()}
                      className={`absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow-lg ring-3 transition ${
                        isDark ? "ring-slate-900" : "ring-white"
                      }`}
                      title="Upload or change group photo"
                    >
                      <LuCamera className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>

              {isGroup && isGroupAdmin && editingGroupDetails ? (
                <form
                  onSubmit={handleSaveGroupDetails}
                  className="w-full space-y-2 mt-1 text-left"
                >
                  <input
                    type="text"
                    value={editGroupName}
                    onChange={(e) => setEditGroupName(e.target.value)}
                    placeholder="Group name"
                    maxLength={60}
                    className={`w-full px-3 py-1.5 rounded-xl text-xs font-medium border focus:outline-none ${
                      isDark
                        ? "bg-slate-950/70 border-slate-700 focus:border-indigo-500 text-slate-100"
                        : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900"
                    }`}
                  />
                  <input
                    type="text"
                    value={editGroupDesc}
                    onChange={(e) => setEditGroupDesc(e.target.value)}
                    placeholder="Group description"
                    maxLength={140}
                    className={`w-full px-3 py-1.5 rounded-xl text-xs border focus:outline-none ${
                      isDark
                        ? "bg-slate-950/70 border-slate-700 focus:border-indigo-500 text-slate-100"
                        : "bg-slate-50 border-slate-200 focus:border-indigo-400 text-slate-900"
                    }`}
                  />
                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setEditingGroupDetails(false)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                        isDark
                          ? "bg-slate-800 text-slate-300"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={groupActionLoading}
                      className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-1.5">
                    <h4 className="font-bold text-lg">{liveContact.username}</h4>
                    {isGroup && isGroupAdmin && (
                      <button
                        type="button"
                        onClick={handleStartEditGroupDetails}
                        className={`p-1 rounded-lg transition ${
                          isDark
                            ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                            : "text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                        }`}
                        title="Edit group name & description"
                      >
                        <LuPencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p
                    className={`text-xs mt-0.5 ${
                      online ? "text-emerald-500 font-medium" : "opacity-60"
                    }`}
                  >
                    {isGroup
                      ? `${groupParticipants.length} members`
                      : online
                        ? "Active now"
                        : "Offline"}
                  </p>
                </>
              )}

              <div className="flex items-center gap-3 mt-4">
                <button
                  onClick={() => handleCall("audio")}
                  className="px-4 py-2 rounded-xl bg-teal-500/15 text-teal-500 hover:bg-teal-500/25 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <FaPhoneAlt className="w-3 h-3" />{" "}
                  {isGroup ? "Group Voice" : "Voice"}
                </button>
                <button
                  onClick={() => handleCall("video")}
                  className="px-4 py-2 rounded-xl bg-indigo-500/15 text-indigo-500 hover:bg-indigo-500/25 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <FaVideo className="w-3.5 h-3.5" />{" "}
                  {isGroup ? "Group Video" : "Video"}
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              <div>
                <p className="text-[11px] uppercase tracking-wider opacity-50 font-semibold mb-1">
                  {isGroup ? "Description" : "About"}
                </p>
                <p className="text-sm opacity-85">
                  {liveContact.about ||
                    (isGroup
                      ? "Aurora Group Chat"
                      : "Hey there! I am using Aurora.")}
                </p>
              </div>

              {!isGroup && (liveContact.email || liveContact.phoneNumber) && (
                <div>
                  <p className="text-[11px] uppercase tracking-wider opacity-50 font-semibold mb-1">
                    Contact
                  </p>
                  <p className="text-xs opacity-80 flex items-center gap-2">
                    <FaEnvelope className="w-3 h-3 text-indigo-500" />
                    {liveContact.email ||
                      `${liveContact.phoneSuffix || ""} ${liveContact.phoneNumber}`}
                  </p>
                </div>
              )}

              {/* Disappearing Messages Timer */}
              <div>
                <p className="text-[11px] uppercase tracking-wider opacity-50 font-semibold mb-2 flex items-center gap-1.5">
                  <FaClock className="w-3 h-3 text-amber-400" />
                  Disappearing Messages
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { value: 0, label: "Off" },
                    { value: 86400, label: "24 hours" },
                    { value: 604800, label: "7 days" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSetDisappearing(opt.value)}
                      className={`py-2 rounded-xl text-xs font-semibold border transition ${
                        disappearingDuration === opt.value
                          ? "bg-indigo-600 border-indigo-500 text-white shadow-sm"
                          : isDark
                            ? "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] opacity-60 mt-1.5">
                  New messages sent in this chat will expire automatically when
                  enabled.
                </p>
              </div>

              {/* Group Members Management */}
              {isGroup && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <p className="text-[11px] uppercase tracking-wider opacity-50 font-semibold">
                      Members ({groupParticipants.length})
                    </p>
                    {isGroupAdmin && (
                      <button
                        type="button"
                        onClick={() => setShowAddMembersModal(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold shadow-sm transition"
                        title="Add more members to this group"
                      >
                        <LuUserPlus className="w-3 h-3" />
                        <span>Add Member</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {groupParticipants.map((member) => {
                      const memberId = member?._id || member;
                      const isSelf = memberId === user?._id;
                      const memberIsAdmin = (
                        activeConversation?.admins ||
                        liveContact?.admins ||
                        []
                      ).some((a) => (a?._id || a) === memberId);

                      return (
                        <div
                          key={memberId}
                          className={`flex items-center justify-between gap-2 p-2 rounded-xl ${
                            isDark ? "bg-slate-800/60" : "bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={member?.profilePicture}
                              alt={member?.username}
                              className="w-8 h-8 rounded-full object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {member?.username || "Member"}
                                {isSelf ? " (You)" : ""}
                              </p>
                              {memberIsAdmin && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-amber-400 font-semibold">
                                  <FaCrown className="w-2.5 h-2.5" /> Admin
                                </span>
                              )}
                            </div>
                          </div>
                          {isGroupAdmin && !isSelf && (
                            <button
                              type="button"
                              disabled={groupActionLoading}
                              onClick={() =>
                                handleRemoveGroupMember(
                                  memberId,
                                  member?.username,
                                )
                              }
                              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition"
                              title="Remove member"
                            >
                              <FaUserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <p className="text-[11px] uppercase tracking-wider opacity-50 font-semibold mb-2">
                  Shared Media ({sharedMedia.length})
                </p>
                {sharedMedia.length === 0 ? (
                  <p className="text-xs opacity-50">
                    No photos or videos shared yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {sharedMedia.map((item) => {
                      const isEnc = Boolean(
                        item.encryptionMeta?.isMediaEncrypted,
                      );
                      const srcUrl = isEnc
                        ? item.decryptedMediaUrl
                        : item.imageOrVideoUrl;

                      if (!srcUrl) {
                        return (
                          <div
                            key={item._id}
                            className={`w-full h-20 rounded-xl flex flex-col items-center justify-center gap-1 text-[10px] font-semibold ${
                              isDark
                                ? "bg-slate-800 text-emerald-400"
                                : "bg-emerald-50 text-emerald-600"
                            }`}
                            title="Encrypted in chat (scroll message to view)"
                          >
                            <FaLock className="w-3.5 h-3.5" />
                            <span>E2EE</span>
                          </div>
                        );
                      }

                      return item.contentType === "image" ? (
                        <img
                          key={item._id}
                          src={srcUrl}
                          alt="Shared"
                          onClick={() => setLightboxImage(srcUrl)}
                          className="w-full h-20 object-cover rounded-xl cursor-pointer hover:opacity-85 transition"
                        />
                      ) : (
                        <video
                          key={item._id}
                          src={srcUrl}
                          className="w-full h-20 object-cover rounded-xl"
                        />
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Local On-Device Chat Export (.TXT / .JSON) */}
              <div>
                <p className="text-[11px] uppercase tracking-wider opacity-50 font-semibold mb-2 flex items-center gap-1.5">
                  <FaDownload className="w-3 h-3 text-indigo-400" />
                  Export Decrypted Chat
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportChat("txt")}
                    className={`py-2 rounded-xl text-xs font-semibold border transition ${
                      isDark
                        ? "bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200"
                        : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    Export .TXT
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportChat("json")}
                    className={`py-2 rounded-xl text-xs font-semibold border transition ${
                      isDark
                        ? "bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200"
                        : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    Export .JSON
                  </button>
                </div>
                <p className="text-[10px] opacity-55 mt-1.5">
                  Generated 100% locally in your browser without uploading
                  plaintext.
                </p>
              </div>

              <div className="pt-2 border-t border-slate-500/15">
                {isGroup ? (
                  <button
                    type="button"
                    disabled={groupActionLoading}
                    onClick={handleLeaveGroup}
                    className="w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 transition"
                  >
                    <FaSignOutAlt className="w-3.5 h-3.5" />
                    Leave Group
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleToggleBlockContact}
                    className={`w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${
                      isContactBlocked
                        ? "bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25"
                        : "bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                    }`}
                  >
                    <FaBan className="w-3.5 h-3.5" />
                    {isContactBlocked ? "Unblock Contact" : "Block Contact"}
                  </button>
                )}
              </div>
            </div>
            </div>
          </>
        )}
      </div>

      {/* Add Members to Existing Group Modal */}
      {showAddMembersModal && isGroup && liveContact?._id && (
        <AddGroupMembersModal
          isDark={isDark}
          groupId={liveContact._id}
          groupName={liveContact.username}
          existingMemberIds={groupParticipants.map((p) => p?._id || p)}
          contacts={contacts}
          onClose={() => setShowAddMembersModal(false)}
        />
      )}

      {/* Crop Group Photo Modal */}
      {pendingGroupPhotoFile && (
        <AvatarCropModal
          file={pendingGroupPhotoFile}
          isDark={isDark}
          onCancel={() => setPendingGroupPhotoFile(null)}
          onConfirm={handleUploadCroppedGroupPhoto}
        />
      )}

      {/* Attachment Modals */}
      {activeAttachModal === "camera" && (
        <CameraCaptureModal
          isDark={isDark}
          onClose={() => setActiveAttachModal(null)}
          onCapture={(file, url) => {
            setSelectedFile(file);
            setFilePreview(url);
          }}
        />
      )}

      {activeAttachModal === "audio" && (
        <AudioRecorderModal
          isDark={isDark}
          onClose={() => setActiveAttachModal(null)}
          onSendAudio={(file) =>
            sendRichAttachment({ contentType: "audio", file })
          }
        />
      )}

      {activeAttachModal === "poll" && (
        <CreatePollModal
          isDark={isDark}
          onClose={() => setActiveAttachModal(null)}
          onCreatePoll={(poll) =>
            sendRichAttachment({
              contentType: "poll",
              payloadKey: "poll",
              payloadValue: poll,
              extraMeta: {
                poll: {
                  question: poll.question,
                  options: poll.options.map((t) => ({ text: t, votes: [] })),
                },
              },
              caption: `Poll: ${poll.question}`,
            })
          }
        />
      )}

      {activeAttachModal === "event" && (
        <CreateEventModal
          isDark={isDark}
          onClose={() => setActiveAttachModal(null)}
          onCreateEvent={(event) =>
            sendRichAttachment({
              contentType: "event",
              payloadKey: "event",
              payloadValue: event,
              extraMeta: {
                event: {
                  ...event,
                  attendees: [{ user: user?._id, status: "going" }],
                },
              },
              caption: `Event: ${event.title}`,
            })
          }
        />
      )}

      {activeAttachModal === "contact" && (
        <ShareContactModal
          isDark={isDark}
          contacts={contacts.filter((c) => !c.isGroup)}
          excludeUserId={selectedContact?._id}
          onClose={() => setActiveAttachModal(null)}
          onSelectContact={(person) => {
            const payload = {
              userId: person._id,
              username: person.username,
              profilePicture: person.profilePicture,
              email: person.email,
              phoneNumber: person.phoneNumber,
              phoneSuffix: person.phoneSuffix,
              about: person.about,
            };
            sendRichAttachment({
              contentType: "contact",
              payloadKey: "sharedContact",
              payloadValue: payload,
              extraMeta: { sharedContact: payload },
              caption: `Contact: ${person.username}`,
            });
          }}
        />
      )}

      {activeAttachModal === "sticker" && (
        <StickerPickerModal
          isDark={isDark}
          onClose={() => setActiveAttachModal(null)}
          onSelectSticker={(sticker) =>
            sendRichAttachment({
              contentType: "sticker",
              payloadKey: "sticker",
              payloadValue: sticker,
              extraMeta: { sticker },
              caption: sticker.label || sticker.emoji,
            })
          }
        />
      )}

      {/* Forward Message Modal */}
      {forwardingMessage && (
        <ForwardMessageModal
          isDark={isDark}
          message={forwardingMessage}
          contacts={contacts}
          onClose={() => setForwardingMessage(null)}
        />
      )}

      {/* E2EE Security Verification Modal */}
      {showE2EEModal && (
        <div
          onClick={() => setShowE2EEModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-3xl border shadow-2xl p-6 ${
              isDark
                ? "bg-slate-900 border-slate-800 text-slate-100"
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                  <FaShieldAlt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">
                    {isGroup ? "Group End-to-End Encrypted" : "End-to-End Encrypted"}
                  </h3>
                  <p className="text-xs opacity-65">
                    {isGroup
                      ? "Per-Group AES-256-GCM · Wrapped via ECDH + HKDF-SHA256"
                      : "ECDH P-256 + HKDF-SHA256 + AES-256-GCM + AAD"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowE2EEModal(false)}
                className={`p-2 rounded-xl ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
              >
                <FaTimes className="w-4 h-4" />
              </button>
            </div>

            <p
              className={`text-xs leading-relaxed mb-4 ${
                isDark ? "text-slate-300" : "text-slate-600"
              }`}
            >
              {isGroup ? (
                <>
                  Messages and media in{" "}
                  <span className="font-semibold">{liveContact?.username}</span>{" "}
                  are encrypted client-side with a dedicated 256-bit AES-GCM
                  Group Key wrapped individually for each member via ECDH +
                  HKDF-SHA256.
                </>
              ) : (
                <>
                  Every message and media file between you and{" "}
                  <span className="font-semibold">{liveContact?.username}</span>{" "}
                  uses a unique per-message 256-bit AES-GCM key with HKDF-SHA256
                  and AAD tamper protection. Neither MongoDB nor Cloudinary can
                  read your content.
                </>
              )}
            </p>

            {isGroup ? (
              <div
                className={`p-4 rounded-2xl border mb-4 space-y-1.5 ${
                  isDark
                    ? "bg-slate-950/80 border-emerald-500/30"
                    : "bg-emerald-50/60 border-emerald-200"
                }`}
              >
                <p className="text-[10px] uppercase tracking-wider font-semibold text-emerald-500">
                  Group Key Distribution Status
                </p>
                <p className="text-xs font-semibold">
                  Key Version #{activeConversation?.groupKeyVersion || 1} ·{" "}
                  {
                    (
                      activeConversation?.encryptedGroupKeys ||
                      liveContact?.conversation?.encryptedGroupKeys ||
                      []
                    ).length
                  }{" "}
                  wrapped member key envelopes active
                </p>
                <p className="text-[11px] opacity-70">
                  Your private key unwraps this group key exclusively in your
                  browser&apos;s Web Crypto API.
                </p>
              </div>
            ) : (
              /* Deterministic Safety Number */
              <div
                className={`p-4 rounded-2xl border text-center mb-4 ${
                  isDark
                    ? "bg-slate-950/80 border-emerald-500/30"
                    : "bg-emerald-50/60 border-emerald-200"
                }`}
              >
                <p className="text-[10px] uppercase tracking-wider font-semibold text-emerald-500 mb-2">
                  Shared Safety Number (Compare with Contact)
                </p>
                <p className="font-mono text-base font-bold tracking-widest text-emerald-400">
                  {safetyNumber || "Generating..."}
                </p>
              </div>
            )}

            <div className="space-y-2 text-[11px] mb-5">
              <div
                className={`p-3 rounded-xl ${
                  isDark ? "bg-slate-800/70" : "bg-slate-100"
                }`}
              >
                <p className="opacity-60 font-semibold mb-0.5">
                  Your Device Key Fingerprint
                </p>
                <p className="font-mono break-all">
                  {myKeyFingerprint || "Active"}
                </p>
              </div>
              {!isGroup && (
                <div
                  className={`p-3 rounded-xl ${
                    isDark ? "bg-slate-800/70" : "bg-slate-100"
                  }`}
                >
                  <p className="opacity-60 font-semibold mb-0.5">
                    {liveContact?.username}&apos;s Key Fingerprint
                  </p>
                  <p className="font-mono break-all">
                    {liveContact?.keyFingerprint || "Verified"}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowE2EEModal(false);
                  setShowE2eeVisualizer(true);
                }}
                className="px-3 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-400 font-semibold transition"
              >
                Live Visualizer
              </button>
              <button
                type="button"
                onClick={() => setShowE2EEModal(false)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold"
              >
                Verified
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Live E2EE Pipeline Visualizer */}
      {showE2eeVisualizer && (
        <E2eeVisualizerModal
          isDark={isDark}
          onClose={() => setShowE2eeVisualizer(false)}
        />
      )}

      {/* Aurora Local Privacy-Preserving Chat Summary Modal */}
      {showSummaryModal && chatSummary && (
        <div
          onClick={() => setShowSummaryModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-lg rounded-3xl border shadow-2xl p-6 max-h-[85vh] overflow-y-auto ${
              isDark
                ? "bg-slate-900 border-slate-800 text-slate-100"
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shadow">
                  <FaMagic className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base">Aurora Catch-Up Summary</h3>
                  <p className="text-[11px] opacity-65 flex items-center gap-1">
                    <FaLock className="w-2.5 h-2.5 text-emerald-500" />
                    Computed locally on-device · E2EE privacy preserved
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSummaryModal(false)}
                className={`p-2 rounded-xl ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
              >
                <FaTimes className="w-4 h-4" />
              </button>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-3 gap-2.5 mb-5">
              <div
                className={`p-3 rounded-2xl border text-center ${
                  isDark
                    ? "bg-slate-800/60 border-slate-700"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <p className="text-lg font-bold text-indigo-500">
                  {chatSummary.totalMessages}
                </p>
                <p className="text-[11px] opacity-65">Messages</p>
              </div>
              <div
                className={`p-3 rounded-2xl border text-center ${
                  isDark
                    ? "bg-slate-800/60 border-slate-700"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <p className="text-lg font-bold text-emerald-500">
                  {chatSummary.encryptedCount}
                </p>
                <p className="text-[11px] opacity-65">E2EE Encrypted</p>
              </div>
              <div
                className={`p-3 rounded-2xl border text-center ${
                  isDark
                    ? "bg-slate-800/60 border-slate-700"
                    : "bg-slate-50 border-slate-200"
                }`}
              >
                <p className="text-lg font-bold text-violet-500">
                  {chatSummary.mediaCount}
                </p>
                <p className="text-[11px] opacity-65">Media &amp; Files</p>
              </div>
            </div>

            {chatSummary.topTopics.length > 0 && (
              <div className="mb-4">
                <p className="text-[11px] uppercase tracking-wider font-semibold opacity-60 mb-2">
                  Key Topics Mentioned
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {chatSummary.topTopics.map((topic) => (
                    <span
                      key={topic}
                      className="px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-400"
                    >
                      #{topic}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {chatSummary.openQuestions.length > 0 && (
              <div className="mb-4">
                <p className="text-[11px] uppercase tracking-wider font-semibold opacity-60 mb-2">
                  Recent Questions to Answer
                </p>
                <div className="space-y-1.5">
                  {chatSummary.openQuestions.map((q) => (
                    <div
                      key={q.id}
                      className={`p-2.5 rounded-xl text-xs border-l-4 border-amber-400 ${
                        isDark ? "bg-slate-800/70" : "bg-amber-50/70"
                      }`}
                    >
                      <span className="font-semibold">{q.sender}: </span>
                      <span>{q.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold opacity-60 mb-2">
                Recent Highlights
              </p>
              {chatSummary.highlights.length === 0 ? (
                <p className="text-xs opacity-60">
                  Send a few more messages to generate conversation highlights.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {chatSummary.highlights.map((h) => (
                    <div
                      key={h.id}
                      className={`p-2.5 rounded-xl text-xs ${
                        isDark ? "bg-slate-800/60" : "bg-slate-100"
                      }`}
                    >
                      <span className="font-semibold text-indigo-400">
                        {h.sender}:{" "}
                      </span>
                      <span>{h.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* View-Once Ephemeral Media Viewer (burns permanently on close) */}
      {viewOnceLightbox && (
        <div
          onClick={() => {
            const idToBurn = viewOnceLightbox.messageId;
            setViewOnceLightbox(null);
            if (idToBurn) markViewOnceOpened(idToBurn);
          }}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-lg flex flex-col items-center justify-center p-4 select-none"
        >
          <div className="w-full max-w-3xl flex items-center justify-between mb-4 px-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-white">
              <LuFlame className="w-3.5 h-3.5 text-amber-400" />
              <span>
                View once {viewOnceLightbox.contentType === "video" ? "video" : "photo"} ·
                Deletes permanently when closed
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const idToBurn = viewOnceLightbox.messageId;
                setViewOnceLightbox(null);
                if (idToBurn) markViewOnceOpened(idToBurn);
              }}
              className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
              title="Close & burn media"
            >
              <FaTimes className="w-4 h-4" />
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center max-w-full"
          >
            {viewOnceLightbox.contentType === "video" ? (
              <video
                src={viewOnceLightbox.url}
                controls
                autoPlay
                controlsList="nodownload"
                className="max-w-full max-h-[78vh] rounded-2xl shadow-2xl"
              />
            ) : (
              <img
                src={viewOnceLightbox.url}
                alt="View once media"
                draggable={false}
                className="max-w-full max-h-[78vh] rounded-2xl shadow-2xl object-contain pointer-events-none"
              />
            )}
            {viewOnceLightbox.caption && (
              <p className="mt-3 px-4 py-2 rounded-xl bg-white/10 text-sm text-white max-w-xl text-center">
                {viewOnceLightbox.caption}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <a
              href={lightboxImage}
              download
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
              title="Open / Download"
            >
              <FaDownload className="w-4 h-4" />
            </a>
            <button
              onClick={() => setLightboxImage(null)}
              className="p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
            >
              <FaTimes className="w-4 h-4" />
            </button>
          </div>
          <img
            src={lightboxImage}
            alt="Full view"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl shadow-2xl object-contain"
          />
        </div>
      )}
    </>
  );
};

export default ChatWindow;
