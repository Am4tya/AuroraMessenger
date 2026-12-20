import { format } from "date-fns";
import React, { useEffect, useRef, useState } from "react";
import {
  FaCalendarAlt,
  FaCheck,
  FaCommentDots,
  FaDownload,
  FaFileAlt,
  FaHeadphones,
  FaLanguage,
  FaLock,
  FaMapMarkerAlt,
  FaPen,
  FaPhoneAlt,
  FaPhoneSlash,
  FaPlus,
  FaPoll,
  FaRegCopy,
  FaReply,
  FaShare,
  FaShieldAlt,
  FaStar,
  FaThumbtack,
  FaTrash,
  FaVideo,
} from "react-icons/fa";
import {
  LuCamera,
  LuClock,
  LuEllipsis,
  LuInfo,
  LuReply,
  LuSmile,
  LuUserMinus,
  LuUserPlus,
} from "react-icons/lu";
import useOutsideclick from "../../hooks/useOutsideclick";
import EmojiPicker from "emoji-picker-react";
import { RxCross2 } from "react-icons/rx";
import { toast } from "react-toastify";
import useSettingsStore, {
  BUBBLE_THEMES,
  FONT_SIZE_CLASSES,
} from "../../store/useSettingsStore";
import { translateMessageApi } from "../../services/user.service";
import { TRANSLATION_LANGUAGES } from "../../utils/auroraAI";
import { decryptMediaAttachment } from "../../utils/e2ee";
import { useChatStore } from "../../store/chatStore";
import VoiceNotePlayer from "../../components/VoiceNotePlayer";
import RichMessageText, {
  LinkPreviewCard,
} from "../../components/RichMessageText";

const formatBytes = (bytes) => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const DeliveryTicks = ({ status, isSticker }) => {
  if (status === "failed") {
    return (
      <span
        className="inline-flex items-center text-rose-300 font-bold text-[10px] ml-0.5"
        title="Failed to send"
      >
        !
      </span>
    );
  }

  if (status === "send") {
    return (
      <span className="inline-flex items-center ml-0.5 opacity-75" title="Sent">
        <svg
          width="14"
          height="11"
          viewBox="0 0 18 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4.2 6.5 L7.4 9.5 L14.2 2.6" />
        </svg>
      </span>
    );
  }

  if (status === "delivered" || status === "read") {
    const isRead = status === "read";
    return (
      <span
        className={`inline-flex items-center ml-0.5 transition-colors ${
          isRead
            ? isSticker
              ? "text-indigo-500"
              : "text-cyan-300 drop-shadow-[0_0_4px_rgba(103,232,249,0.55)]"
            : "opacity-90"
        }`}
        title={isRead ? "Seen" : "Delivered"}
      >
        <svg
          width="16"
          height="11"
          viewBox="0 0 18 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M1.6 6.5 L4.6 9.4 L10.6 2.6" />
          <path d="M6.4 6.5 L9.4 9.4 L16.2 2.6" />
        </svg>
      </span>
    );
  }

  return null;
};

const MessageBubble = ({
  message,
  theme,
  onReact,
  currentUser,
  deleteMessage,
  onReply,
  onEdit,
  onPin,
  onStar,
  onForward,
  isStarred = false,
  isGroup = false,
  onImageClick,
  onOpenViewOnce,
  onVotePoll,
  onRsvpEvent,
  onOpenSharedContact,
  onCallBack,
  highlightTerm = "",
}) => {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [showTranslatePicker, setShowTranslatePicker] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translation, setTranslation] = useState(null); // { text, label }
  const [showCiphertext, setShowCiphertext] = useState(false);
  const [resolvedMediaUrl, setResolvedMediaUrl] = useState(
    message?.decryptedMediaUrl ||
      (message?.encryptionMeta?.isMediaEncrypted
        ? null
        : message?.imageOrVideoUrl || null),
  );
  const [decryptingMedia, setDecryptingMedia] = useState(false);

  const isMediaEncrypted = Boolean(
    message?.isEncrypted && message?.encryptionMeta?.isMediaEncrypted,
  );

  // Decrypt client-side AES-256-GCM .aenc media attachment into an in-memory Blob URL
  useEffect(() => {
    let active = true;
    if (!isMediaEncrypted) {
      setResolvedMediaUrl(message?.imageOrVideoUrl || null);
      return () => {
        active = false;
      };
    }
    if (message?.decryptedMediaUrl) {
      setResolvedMediaUrl(message.decryptedMediaUrl);
      return () => {
        active = false;
      };
    }
    if (!message?.imageOrVideoUrl || !currentUser?._id) {
      return () => {
        active = false;
      };
    }

    const runDecrypt = async () => {
      setDecryptingMedia(true);
      try {
        let groupKeyEntry = null;
        if (message.encryptionMeta?.isGroup) {
          const convs = useChatStore.getState().conversations?.data || [];
          const groupConv = convs.find((c) => c._id === message.conversation);
          if (groupConv) {
            groupKeyEntry = await useChatStore
              .getState()
              .ensureGroupKey(groupConv);
          }
        }
        const blobUrl = await decryptMediaAttachment(
          message,
          currentUser._id,
          groupKeyEntry,
        );
        if (active && blobUrl) {
          setResolvedMediaUrl(blobUrl);
        }
      } catch (err) {
        console.warn("Could not decrypt media attachment:", err);
      } finally {
        if (active) setDecryptingMedia(false);
      }
    };
    runDecrypt();
    return () => {
      active = false;
    };
  }, [message, isMediaEncrypted, currentUser?._id]);

  const messageRef = useRef(null);
  const optionRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const reactionsMenuRef = useRef(null);

  const isDark = theme === "dark";
  const { bubbleTheme, fontSize, compactMode } = useSettingsStore();
  const activeBubbleStyle =
    BUBBLE_THEMES[bubbleTheme]?.bubbleClass || BUBBLE_THEMES.aurora.bubbleClass;
  const activeFontClass = FONT_SIZE_CLASSES[fontSize] || "text-sm";
  const isUserMessage =
    (message.sender?._id || message.sender) === currentUser?._id;
  const isSticker = message.contentType === "sticker" && message.sticker;

  const quickReactions = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

  const handleReact = (emoji) => {
    onReact(message._id, emoji);
    setShowEmojiPicker(false);
    setShowReactions(false);
  };

  const handleTranslate = async (langObj) => {
    if (!message?.content) return;
    setTranslating(true);
    try {
      const res = await translateMessageApi({
        text: message.content,
        targetLang: langObj.code,
      });
      if (res?.status === "success" && res.data?.translatedText) {
        setTranslation({
          text: res.data.translatedText,
          label: langObj.label,
        });
        setShowTranslatePicker(false);
      }
    } catch {
      toast.error("Could not translate message right now");
    } finally {
      setTranslating(false);
    }
  };

  useOutsideclick(emojiPickerRef, () => {
    if (showEmojiPicker) setShowEmojiPicker(false);
  });

  useOutsideclick(reactionsMenuRef, () => {
    if (showReactions) setShowReactions(false);
  });

  useOutsideclick(optionRef, () => {
    if (showOptions) setShowOptions(false);
  });

  if (!message) return null;

  // Centered system event notice (group member added/removed/left, group photo/name, disappearing messages)
  if (message.contentType === "system") {
    const txt = message.content || "";
    const lower = txt.toLowerCase();
    let SysIcon = LuInfo;
    let iconColor = isDark ? "text-slate-400" : "text-slate-500";
    if (lower.includes("disappearing")) {
      SysIcon = LuClock;
      iconColor = "text-amber-400";
    } else if (lower.includes("added")) {
      SysIcon = LuUserPlus;
      iconColor = "text-emerald-400";
    } else if (lower.includes("removed") || lower.includes("left the group")) {
      SysIcon = LuUserMinus;
      iconColor = "text-rose-400";
    } else if (lower.includes("group photo")) {
      SysIcon = LuCamera;
      iconColor = "text-indigo-400";
    }

    return (
      <div className="flex justify-center my-2.5 px-4 select-none">
        <div
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium border max-w-[85%] text-center ${
            isDark
              ? "bg-slate-900/80 border-slate-800/90 text-slate-300"
              : "bg-white/90 border-slate-200/90 text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          }`}
        >
          <SysIcon className={`w-3.5 h-3.5 shrink-0 ${iconColor}`} />
          <span className="leading-snug">{txt}</span>
        </div>
      </div>
    );
  }

  const renderHighlightedText = (text) => {
    if (!text) return text;
    return (
      <RichMessageText
        text={text}
        isUserMessage={isUserMessage}
        isDark={isDark}
        highlightTerm={highlightTerm}
      />
    );
  };

  const bubbleClasses = isSticker
    ? "bg-transparent"
    : isUserMessage
      ? `${activeBubbleStyle} rounded-[18px] rounded-br-[5px]`
      : isDark
        ? "bg-slate-800/90 text-slate-100 border border-slate-700/60 rounded-[18px] rounded-bl-[5px]"
        : "bg-white text-slate-800 border border-slate-200/80 rounded-[18px] rounded-bl-[5px] shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

  const fileExt = message.fileName
    ? message.fileName.split(".").pop()?.toUpperCase().slice(0, 5)
    : "FILE";

  // Poll calculations
  const totalPollVotes =
    message.poll?.options?.reduce(
      (sum, opt) => sum + (opt.votes?.length || 0),
      0,
    ) || 0;

  // Event RSVP calculations
  const goingCount =
    message.event?.attendees?.filter((a) => a.status === "going").length || 0;
  const maybeCount =
    message.event?.attendees?.filter((a) => a.status === "maybe").length || 0;
  const myRsvp = message.event?.attendees?.find(
    (a) => (a.user?._id || a.user) === currentUser?._id,
  )?.status;

  const formattedEventDate = (() => {
    if (!message.event?.dateTime) return "";
    const d = new Date(message.event.dateTime);
    return isNaN(d.getTime())
      ? message.event.dateTime
      : format(d, "EEE, MMM d · h:mm a");
  })();

  return (
    <div
      className={`flex ${isUserMessage ? "justify-end" : "justify-start"} ${
        compactMode ? "mb-1.5" : "mb-3.5"
      } group`}
    >
      <div
        ref={messageRef}
        className={`relative max-w-[82%] md:max-w-[64%] min-w-[110px] ${
          isSticker ? "p-1" : compactMode ? "px-3 py-1.5" : "px-3.5 py-2.5"
        } ${bubbleClasses}`}
      >
        {/* Group Sender Header */}
        {isGroup && !isUserMessage && message.sender?.username && (
          <div className="flex items-center gap-1.5 mb-1">
            {message.sender?.profilePicture && (
              <img
                src={message.sender.profilePicture}
                alt={message.sender.username}
                className="w-4 h-4 rounded-full object-cover"
              />
            )}
            <span className="text-[11px] font-bold text-indigo-400">
              {message.sender.username}
            </span>
          </div>
        )}

        {/* Forwarded Indicator */}
        {message.isForwarded && (
          <div
            className={`flex items-center gap-1 text-[10px] italic mb-1 ${
              isUserMessage ? "text-indigo-100/80" : "opacity-65"
            }`}
          >
            <FaShare className="w-2.5 h-2.5" />
            <span>Forwarded</span>
          </div>
        )}

        {/* Quoted Reply Block */}
        {message.replyTo && !isSticker && (
          <div
            className={`mb-2 px-2.5 py-1.5 rounded-xl border-l-4 text-xs ${
              isUserMessage
                ? "bg-white/15 border-teal-300 text-indigo-50"
                : isDark
                  ? "bg-slate-900/70 border-indigo-400 text-slate-300"
                  : "bg-slate-100 border-indigo-500 text-slate-600"
            }`}
          >
            <p className="font-semibold text-[11px] opacity-90 mb-0.5">
              {message.replyTo?.sender?.username || "Message"}
            </p>
            <p className="truncate opacity-80">
              {message.replyTo.content ||
                (message.replyTo.contentType === "image"
                  ? "📷 Photo"
                  : message.replyTo.contentType === "video"
                    ? "🎥 Video"
                    : "Attachment")}
            </p>
          </div>
        )}

        {/* Message Body by contentType */}
        <div
          className={`break-words ${activeFontClass} leading-relaxed ${
            isSticker ||
            (!message.isViewOnce &&
              (message.contentType === "image" ||
                message.contentType === "video"))
              ? ""
              : "pr-2"
          }`}
        >
          {/* TEXT */}
          {message.contentType === "text" && (
            <div>
              <p
                className={`whitespace-pre-wrap ${
                  message.decryptedOk === false ? "italic opacity-75" : ""
                }`}
              >
                {renderHighlightedText(message.content)}
              </p>

              {/* Rich OpenGraph Link Preview Card (when message contains a URL) */}
              {message.decryptedOk !== false && (
                <LinkPreviewCard
                  text={message.content}
                  isUserMessage={isUserMessage}
                  isDark={isDark}
                />
              )}

              {/* Inline Language Picker for Translation */}
              {showTranslatePicker && (
                <div
                  className={`mt-2 p-2 rounded-xl text-[11px] ${
                    isUserMessage
                      ? "bg-black/20 text-white"
                      : isDark
                        ? "bg-slate-900/90 text-slate-200 border border-slate-700"
                        : "bg-slate-100 text-slate-700 border border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold flex items-center gap-1">
                      <FaLanguage className="w-3.5 h-3.5" />
                      {translating ? "Translating..." : "Translate to:"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTranslatePicker(false)}
                      className="opacity-70 hover:opacity-100 text-[10px]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {TRANSLATION_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        disabled={translating}
                        onClick={() => handleTranslate(lang)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-medium transition ${
                          isUserMessage
                            ? "bg-white/15 hover:bg-white/30 text-white"
                            : isDark
                              ? "bg-slate-800 hover:bg-indigo-600 hover:text-white text-slate-300"
                              : "bg-white hover:bg-indigo-600 hover:text-white text-slate-700 border border-slate-200"
                        }`}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Translated Result */}
              {translation && (
                <div
                  className={`mt-2 pt-2 border-t text-xs ${
                    isUserMessage
                      ? "border-white/20 text-indigo-50"
                      : isDark
                        ? "border-slate-700 text-slate-200"
                        : "border-slate-200 text-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] opacity-75 mb-0.5">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <FaLanguage className="w-3 h-3" /> Translated (
                      {translation.label})
                    </span>
                    <button
                      type="button"
                      onClick={() => setTranslation(null)}
                      className="underline hover:opacity-100"
                    >
                      Hide
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap">{translation.text}</p>
                </div>
              )}

              {/* Live Ciphertext Inspector (Proves E2EE MongoDB Storage) */}
              {showCiphertext &&
                (message.rawCiphertext || isMediaEncrypted) && (
                  <div
                    className={`mt-2 p-2.5 rounded-xl font-mono text-[10px] break-all space-y-1 ${
                      isUserMessage
                        ? "bg-black/30 text-emerald-200"
                        : isDark
                          ? "bg-slate-950/90 text-emerald-300 border border-emerald-500/30"
                          : "bg-slate-900 text-emerald-300"
                    }`}
                  >
                    <div className="flex items-center justify-between font-sans mb-1">
                      <span className="font-semibold text-[10px] flex items-center gap-1 text-emerald-300">
                        <FaShieldAlt className="w-2.5 h-2.5" />
                        {message.encryptionMeta?.algorithm || "AES-256-GCM"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCiphertext(false)}
                        className="text-[10px] underline opacity-80 hover:opacity-100"
                      >
                        Hide
                      </button>
                    </div>
                    {message.encryptionMeta?.aad && (
                      <p className="opacity-85">
                        <span className="text-slate-400">AAD Binding: </span>
                        {message.encryptionMeta.aad}
                      </p>
                    )}
                    {message.encryptionMeta?.salt && (
                      <p className="opacity-85">
                        <span className="text-slate-400">HKDF Salt: </span>
                        {message.encryptionMeta.salt}
                      </p>
                    )}
                    {message.encryptionMeta?.iv && (
                      <p className="opacity-85">
                        <span className="text-slate-400">GCM IV: </span>
                        {message.encryptionMeta.iv}
                      </p>
                    )}
                    {message.encryptionMeta?.wrappedKey && (
                      <p className="opacity-85">
                        <span className="text-slate-400">Wrapped Msg Key: </span>
                        {message.encryptionMeta.wrappedKey.slice(0, 44)}...
                      </p>
                    )}
                    {message.rawCiphertext && (
                      <p>
                        <span className="text-slate-400">DB Ciphertext: </span>
                        {message.rawCiphertext}
                      </p>
                    )}
                  </div>
                )}
            </div>
          )}

          {/* VIEW-ONCE EPHEMERAL PHOTO / VIDEO */}
          {message.isViewOnce &&
            (message.contentType === "image" ||
              message.contentType === "video") && (() => {
              const viewedList = message.viewedOnceBy || [];
              const openedByMe = viewedList.some(
                (id) => String(id?._id || id) === String(currentUser?._id),
              );
              const isOpened = isUserMessage
                ? viewedList.length > 0
                : openedByMe ||
                  (!message.imageOrVideoUrl && !resolvedMediaUrl && !decryptingMedia);
              const mediaLabel =
                message.contentType === "video" ? "Video" : "Photo";

              if (isOpened) {
                return (
                  <div className="flex items-center gap-2.5 py-0.5 pr-2 min-w-[160px] opacity-70 select-none">
                    <span className="w-6 h-6 rounded-full border border-dashed border-current flex items-center justify-center text-[10px] shrink-0">
                      ✓
                    </span>
                    <span className="text-xs italic font-medium">Opened</span>
                  </div>
                );
              }

              if (isUserMessage) {
                return (
                  <div className="flex items-center gap-2.5 py-0.5 pr-2 min-w-[170px] select-none">
                    <span className="w-6 h-6 rounded-full border border-dashed border-white/80 flex items-center justify-center text-[11px] font-bold shrink-0">
                      1
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-tight">
                        {mediaLabel}
                      </p>
                      <p className="text-[10.5px] opacity-75">View once</p>
                    </div>
                  </div>
                );
              }

              const canOpen = Boolean(resolvedMediaUrl) && !decryptingMedia;
              return (
                <button
                  type="button"
                  disabled={!canOpen}
                  onClick={() => {
                    if (canOpen) {
                      onOpenViewOnce?.({
                        messageId: message._id,
                        url: resolvedMediaUrl,
                        contentType: message.contentType,
                        caption: message.content || "",
                        senderName: message.sender?.username || "",
                      });
                    }
                  }}
                  className={`flex items-center gap-2.5 py-1 px-2.5 -mx-1 rounded-xl min-w-[190px] text-left transition ${
                    canOpen
                      ? isDark
                        ? "hover:bg-slate-700/70 cursor-pointer"
                        : "hover:bg-slate-100 cursor-pointer"
                      : "opacity-65 cursor-wait"
                  }`}
                >
                  <span className="w-7 h-7 rounded-full border-[1.5px] border-dashed border-indigo-400 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0">
                    1
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight">
                      {decryptingMedia ? `Decrypting ${mediaLabel.toLowerCase()}...` : mediaLabel}
                    </p>
                    <p className="text-[10.5px] opacity-70">
                      {canOpen ? "Tap to view once" : "Preparing..."}
                    </p>
                  </div>
                </button>
              );
            })()}

          {/* IMAGE */}
          {message.contentType === "image" && !message.isViewOnce && (
            <div className="w-full max-w-[320px]">
              {decryptingMedia && !resolvedMediaUrl ? (
                <div className="w-full max-w-[224px] h-40 rounded-xl bg-black/20 flex items-center justify-center gap-2 text-xs px-4">
                  <FaLock className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                  <span>Decrypting photo...</span>
                </div>
              ) : resolvedMediaUrl ? (
                <div className="relative w-full overflow-hidden rounded-xl">
                  <img
                    src={resolvedMediaUrl}
                    alt="Shared media"
                    onClick={() => onImageClick?.(resolvedMediaUrl)}
                    className="block w-full max-w-full max-h-72 object-cover cursor-pointer hover:opacity-95 transition rounded-xl"
                  />
                  {isMediaEncrypted && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                      <FaLock className="w-2.5 h-2.5" /> E2EE
                    </span>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-black/20 text-xs italic opacity-75">
                  Encrypted photo (restore key backup in Settings)
                </div>
              )}
              {message.content && (
                <p className="mt-1.5 whitespace-pre-wrap">
                  {renderHighlightedText(message.content)}
                </p>
              )}
            </div>
          )}

          {/* VIDEO */}
          {message.contentType === "video" && !message.isViewOnce && (
            <div className="w-full max-w-[320px]">
              {decryptingMedia && !resolvedMediaUrl ? (
                <div className="w-full max-w-[224px] h-36 rounded-xl bg-black/20 flex items-center justify-center gap-2 text-xs px-4">
                  <FaLock className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                  <span>Decrypting video...</span>
                </div>
              ) : resolvedMediaUrl ? (
                <div className="relative w-full overflow-hidden rounded-xl bg-black">
                  <video
                    src={resolvedMediaUrl}
                    controls
                    playsInline
                    className="block w-full max-w-full max-h-72 rounded-xl object-contain"
                  />
                  {isMediaEncrypted && (
                    <span className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                      <FaLock className="w-2.5 h-2.5" /> E2EE
                    </span>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-black/20 text-xs italic opacity-75">
                  Encrypted video
                </div>
              )}
              {message.content && (
                <p className="mt-1.5 whitespace-pre-wrap">
                  {renderHighlightedText(message.content)}
                </p>
              )}
            </div>
          )}

          {/* DOCUMENT / FILE */}
          {message.contentType === "document" && (
            <div className="min-w-[220px]">
              <div
                className={`p-3 rounded-xl flex items-center gap-3 ${
                  isUserMessage
                    ? "bg-white/15"
                    : isDark
                      ? "bg-slate-900/70"
                      : "bg-slate-100"
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex flex-col items-center justify-center shrink-0 shadow">
                  <FaFileAlt className="w-3.5 h-3.5" />
                  <span className="text-[8px] font-bold mt-0.5">{fileExt}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate">
                    {message.fileName || "Document"}
                  </p>
                  <p className="text-[10px] opacity-70 flex items-center gap-1">
                    {isMediaEncrypted && (
                      <FaLock className="w-2.5 h-2.5 text-emerald-400" />
                    )}
                    {decryptingMedia
                      ? "Decrypting..."
                      : formatBytes(message.fileSize) || "Attachment"}
                  </p>
                </div>
                {resolvedMediaUrl && (
                  <a
                    href={resolvedMediaUrl}
                    target="_blank"
                    rel="noreferrer"
                    download={message.fileName}
                    className={`p-2 rounded-xl transition shrink-0 ${
                      isUserMessage
                        ? "bg-white/20 hover:bg-white/30 text-white"
                        : "bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-500"
                    }`}
                    title="Download decrypted file"
                  >
                    <FaDownload className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              {message.content && (
                <p className="mt-1.5 whitespace-pre-wrap text-xs">
                  {renderHighlightedText(message.content)}
                </p>
              )}
            </div>
          )}

          {/* AUDIO / VOICE NOTE */}
          {message.contentType === "audio" && (
            <div className="min-w-[235px] space-y-1">
              {decryptingMedia && !resolvedMediaUrl ? (
                <div className="flex items-center gap-2 py-1 text-xs opacity-75">
                  <FaHeadphones className="w-3.5 h-3.5 animate-pulse" />
                  <span>Decrypting voice note...</span>
                </div>
              ) : resolvedMediaUrl ? (
                <VoiceNotePlayer
                  src={resolvedMediaUrl}
                  seed={message._id || message.createdAt || "voice"}
                  isUserMessage={isUserMessage}
                  isDark={isDark}
                />
              ) : null}
              {message.content && (
                <p className="whitespace-pre-wrap text-xs pt-0.5">
                  {renderHighlightedText(message.content)}
                </p>
              )}
            </div>
          )}

          {/* LIVE INTERACTIVE POLL */}
          {message.contentType === "poll" && message.poll && (
            <div className="min-w-[240px] max-w-[300px] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider opacity-80">
                <FaPoll className="w-3.5 h-3.5" />
                <span>Aurora Poll</span>
              </div>
              <p className="font-semibold text-sm leading-snug">
                {message.poll.question}
              </p>
              <div className="space-y-1.5">
                {message.poll.options?.map((opt, idx) => {
                  const voteCount = opt.votes?.length || 0;
                  const pct =
                    totalPollVotes > 0
                      ? Math.round((voteCount / totalPollVotes) * 100)
                      : 0;
                  const votedByMe = opt.votes?.some(
                    (id) => (id?._id || id) === currentUser?._id,
                  );

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onVotePoll?.(message._id, idx)}
                      className={`relative w-full text-left px-3 py-2 rounded-xl overflow-hidden border transition ${
                        isUserMessage
                          ? votedByMe
                            ? "border-teal-300 bg-white/20"
                            : "border-white/20 bg-white/10 hover:bg-white/15"
                          : isDark
                            ? votedByMe
                              ? "border-indigo-400 bg-indigo-500/20"
                              : "border-slate-700 bg-slate-900/60 hover:bg-slate-900"
                            : votedByMe
                              ? "border-indigo-500 bg-indigo-50"
                              : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                      }`}
                    >
                      <div
                        className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                          isUserMessage
                            ? "bg-white/20"
                            : "bg-indigo-500/15"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium flex items-center gap-1.5 truncate">
                          {votedByMe && (
                            <FaCheck className="w-2.5 h-2.5 shrink-0" />
                          )}
                          <span className="truncate">{opt.text}</span>
                        </span>
                        <span className="text-[10px] font-semibold shrink-0 opacity-80">
                          {pct}% ({voteCount})
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] opacity-70">
                {totalPollVotes} {totalPollVotes === 1 ? "vote" : "votes"} · Tap
                to vote
              </p>
            </div>
          )}

          {/* EVENT INVITE CARD */}
          {message.contentType === "event" && message.event && (
            <div className="min-w-[240px] max-w-[300px] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider opacity-85">
                <FaCalendarAlt className="w-3.5 h-3.5" />
                <span>Event Invite</span>
              </div>
              <div>
                <p className="font-bold text-sm">{message.event.title}</p>
                <p className="text-xs opacity-85 mt-0.5">
                  {formattedEventDate}
                </p>
                {message.event.location && (
                  <p className="text-xs opacity-80 flex items-center gap-1 mt-1">
                    <FaMapMarkerAlt className="w-3 h-3 shrink-0" />
                    <span className="truncate">{message.event.location}</span>
                  </p>
                )}
                {message.event.description && (
                  <p className="text-xs opacity-75 mt-1">
                    {message.event.description}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onRsvpEvent?.(message._id, "going")}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition ${
                    myRsvp === "going"
                      ? "bg-emerald-500 text-white shadow-sm"
                      : isUserMessage
                        ? "bg-white/15 hover:bg-white/25 text-white"
                        : isDark
                          ? "bg-slate-700 hover:bg-slate-600 text-slate-200"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  Going ({goingCount})
                </button>
                <button
                  type="button"
                  onClick={() => onRsvpEvent?.(message._id, "maybe")}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition ${
                    myRsvp === "maybe"
                      ? "bg-amber-500 text-white shadow-sm"
                      : isUserMessage
                        ? "bg-white/15 hover:bg-white/25 text-white"
                        : isDark
                          ? "bg-slate-700 hover:bg-slate-600 text-slate-200"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                  }`}
                >
                  Maybe ({maybeCount})
                </button>
              </div>
            </div>
          )}

          {/* SHARED CONTACT CARD */}
          {message.contentType === "contact" && message.sharedContact && (
            <div className="min-w-[220px] space-y-2.5">
              <div className="flex items-center gap-3">
                <img
                  src={message.sharedContact.profilePicture}
                  alt={message.sharedContact.username}
                  className="w-11 h-11 rounded-full object-cover ring-2 ring-white/30"
                />
                <div className="min-w-0">
                  <p className="font-bold text-sm truncate">
                    {message.sharedContact.username}
                  </p>
                  <p className="text-[11px] opacity-80 truncate">
                    {message.sharedContact.email ||
                      (message.sharedContact.phoneNumber
                        ? `${message.sharedContact.phoneSuffix || ""} ${message.sharedContact.phoneNumber}`
                        : "Aurora Contact")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenSharedContact?.(message.sharedContact)}
                className={`w-full py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                  isUserMessage
                    ? "bg-white/20 hover:bg-white/30 text-white"
                    : "bg-indigo-600 hover:bg-indigo-500 text-white"
                }`}
              >
                <FaCommentDots className="w-3.5 h-3.5" /> Message Contact
              </button>
            </div>
          )}

          {/* AURORA STICKER */}
          {isSticker && (
            <div
              className={`px-5 py-4 rounded-3xl bg-gradient-to-br ${
                message.sticker.gradient || "from-indigo-500 to-violet-600"
              } text-white flex flex-col items-center justify-center shadow-lg`}
            >
              <span className="text-5xl leading-none mb-1.5">
                {message.sticker.emoji}
              </span>
              {message.sticker.label && (
                <span className="text-xs font-bold tracking-wide">
                  {message.sticker.label}
                </span>
              )}
            </div>
          )}

          {/* CALL HISTORY CARD */}
          {message.contentType === "call" && (
            <div className="min-w-[210px] flex items-center gap-3 py-0.5">
              {(() => {
                const callType = message.callLog?.callType || "video";
                const callStatus = message.callLog?.status || "missed";
                const duration = message.callLog?.duration || 0;
                const isMissedOrRejected =
                  callStatus === "missed" || callStatus === "rejected";
                const CallIcon = isMissedOrRejected
                  ? FaPhoneSlash
                  : callType === "audio"
                    ? FaPhoneAlt
                    : FaVideo;

                const mins = Math.floor(duration / 60);
                const secs = duration % 60;
                const durationLabel =
                  mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

                const title =
                  callStatus === "completed"
                    ? callType === "audio"
                      ? "Voice call"
                      : "Video call"
                    : callStatus === "rejected"
                      ? callType === "audio"
                        ? "Declined voice call"
                        : "Declined video call"
                      : isUserMessage
                        ? callType === "audio"
                          ? "Outgoing voice call"
                          : "Outgoing video call"
                        : callType === "audio"
                          ? "Missed voice call"
                          : "Missed video call";

                const subtitle =
                  callStatus === "completed"
                    ? `Duration · ${durationLabel}`
                    : callStatus === "rejected"
                      ? "Call declined"
                      : isUserMessage
                        ? "No answer"
                        : "Tap to call back";

                return (
                  <>
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isMissedOrRejected
                          ? isUserMessage
                            ? "bg-rose-400/30 text-rose-100"
                            : "bg-rose-500/15 text-rose-500"
                          : isUserMessage
                            ? "bg-white/20 text-white"
                            : "bg-emerald-500/15 text-emerald-500"
                      }`}
                    >
                      <CallIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-xs leading-tight truncate">
                        {title}
                      </p>
                      <p className="text-[11px] opacity-75 mt-0.5 truncate">
                        {subtitle}
                      </p>
                    </div>
                    {onCallBack && (
                      <button
                        type="button"
                        onClick={() => onCallBack(callType)}
                        className={`p-2 rounded-xl transition shrink-0 ${
                          isUserMessage
                            ? "bg-white/20 hover:bg-white/30 text-white"
                            : "bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-500"
                        }`}
                        title={`Call back (${callType})`}
                      >
                        {callType === "audio" ? (
                          <FaPhoneAlt className="w-3 h-3" />
                        ) : (
                          <FaVideo className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Timestamp, Edited badge & Delivery Ticks */}
        <div
          className={`flex items-center justify-end gap-1 text-[10px] mt-1 ${
            isSticker
              ? isDark
                ? "text-slate-400"
                : "text-slate-500"
              : isUserMessage
                ? "text-indigo-100/80"
                : "text-slate-400"
          }`}
        >
          {message.isEncrypted && (
            <FaLock
              className={`w-2.5 h-2.5 mr-0.5 ${
                isUserMessage ? "text-emerald-200/90" : "text-emerald-500/80"
              }`}
              title="End-to-end encrypted (ECDH + AES-256-GCM)"
            />
          )}
          {message.isPinned && (
            <FaThumbtack
              className="w-2.5 h-2.5 rotate-45 opacity-80 mr-0.5"
              title="Pinned message"
            />
          )}
          {isStarred && (
            <FaStar
              className="w-2.5 h-2.5 text-amber-300 mr-0.5"
              title="Starred message"
            />
          )}
          {message.isEdited && <span className="italic mr-0.5">edited</span>}
          <span>
            {message.createdAt
              ? format(new Date(message.createdAt), "HH:mm")
              : ""}
          </span>

          {isUserMessage && (
            <DeliveryTicks
              status={message.messageStatus}
              isSticker={isSticker}
            />
          )}
        </div>

        {/* Unified Floating Hover Action Pill (React + Reply + More) */}
        <div
          className={`absolute ${
            isUserMessage ? "right-full mr-2" : "left-full ml-2"
          } top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 flex items-center gap-0.5 p-0.5 rounded-xl border shadow-md z-20 ${
            isDark
              ? "bg-slate-900/95 border-slate-700/80 text-slate-300"
              : "bg-white/95 border-slate-200 text-slate-500"
          }`}
        >
          <button
            type="button"
            onClick={() => setShowReactions(!showReactions)}
            className={`p-1.5 rounded-lg transition ${
              isDark
                ? "hover:bg-slate-800 hover:text-slate-100"
                : "hover:bg-slate-100 hover:text-slate-900"
            }`}
            title="React"
          >
            <LuSmile className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onReply?.(message)}
            className={`p-1.5 rounded-lg transition ${
              isDark
                ? "hover:bg-slate-800 hover:text-slate-100"
                : "hover:bg-slate-100 hover:text-slate-900"
            }`}
            title="Reply"
          >
            <LuReply className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowOptions((prev) => !prev)}
            className={`p-1.5 rounded-lg transition ${
              isDark
                ? "hover:bg-slate-800 hover:text-slate-100"
                : "hover:bg-slate-100 hover:text-slate-900"
            }`}
            title="More options"
          >
            <LuEllipsis className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Reactions Bar */}
        {showReactions && (
          <div
            ref={reactionsMenuRef}
            className={`absolute -top-11 ${
              isUserMessage ? "right-0" : "left-0"
            } flex items-center rounded-full px-2 py-1 gap-1 shadow-xl z-50 border ${
              isDark
                ? "bg-slate-900 border-slate-700"
                : "bg-white border-slate-200"
            }`}
          >
            {quickReactions.map((emoji, index) => (
              <button
                key={index}
                onClick={() => handleReact(emoji)}
                className="hover:scale-125 transition-transform p-1 text-base"
              >
                {emoji}
              </button>
            ))}
            <div className="w-px h-4 bg-slate-500/30 mx-0.5" />
            <button
              className="hover:bg-slate-500/20 rounded-full p-1"
              onClick={() => setShowEmojiPicker(true)}
            >
              <FaPlus className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>
        )}

        {/* Full Emoji Picker */}
        {showEmojiPicker && (
          <div
            ref={emojiPickerRef}
            className={`absolute ${
              isUserMessage ? "right-0" : "left-0"
            } bottom-10 z-50`}
          >
            <div className="relative">
              <EmojiPicker
                onEmojiClick={(emojiObject) => handleReact(emojiObject.emoji)}
                theme={theme}
              />
              <button
                onClick={() => setShowEmojiPicker(false)}
                className="absolute top-2 right-2 p-1 rounded-full bg-slate-800 text-white"
              >
                <RxCross2 />
              </button>
            </div>
          </div>
        )}

        {/* Reactions Pill */}
        {message.reactions && message.reactions.length > 0 && (
          <div
            className={`absolute -bottom-3.5 ${
              isUserMessage ? "right-2" : "left-2"
            } flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs shadow-md border ${
              isDark
                ? "bg-slate-900 border-slate-700"
                : "bg-white border-slate-200"
            }`}
          >
            {message.reactions.map((reaction, index) => (
              <span key={index}>{reaction.emoji}</span>
            ))}
          </div>
        )}

        {/* Context Options Dropdown */}
        {showOptions && (
          <div
            ref={optionRef}
            className={`absolute top-8 right-1 z-50 w-40 rounded-2xl shadow-xl py-1.5 text-xs border ${
              isDark
                ? "bg-slate-900 border-slate-700 text-slate-200"
                : "bg-white border-slate-200 text-slate-700"
            }`}
          >
            <button
              onClick={() => {
                onReply?.(message);
                setShowOptions(false);
              }}
              className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
              }`}
            >
              <FaReply size={12} />
              <span>Reply</span>
            </button>

            <button
              onClick={() => {
                onForward?.(message);
                setShowOptions(false);
              }}
              className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
              }`}
            >
              <FaShare size={12} />
              <span>Forward</span>
            </button>

            <button
              onClick={() => {
                onPin?.(message);
                setShowOptions(false);
              }}
              className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
              }`}
            >
              <FaThumbtack size={11} />
              <span>{message.isPinned ? "Unpin" : "Pin"}</span>
            </button>

            <button
              onClick={() => {
                onStar?.(message);
                setShowOptions(false);
              }}
              className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
              }`}
            >
              <FaStar
                size={12}
                className={isStarred ? "text-amber-400" : undefined}
              />
              <span>{isStarred ? "Unstar" : "Star"}</span>
            </button>

            {message.contentType === "text" &&
              message.content &&
              message.decryptedOk !== false && (
                <button
                  onClick={() => {
                    setShowTranslatePicker(true);
                    setShowOptions(false);
                  }}
                  className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                    isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                  }`}
                >
                  <FaLanguage size={13} className="text-indigo-400" />
                  <span>Translate</span>
                </button>
              )}

            {message.isEncrypted && message.rawCiphertext && (
              <button
                onClick={() => {
                  setShowCiphertext((prev) => !prev);
                  setShowOptions(false);
                }}
                className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
              >
                <FaShieldAlt size={12} className="text-emerald-400" />
                <span>{showCiphertext ? "Hide Ciphertext" : "Inspect Ciphertext"}</span>
              </button>
            )}

            {message.content && (
              <button
                onClick={() => {
                  navigator.clipboard.writeText(message.content);
                  toast.success("Copied to clipboard");
                  setShowOptions(false);
                }}
                className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
              >
                <FaRegCopy size={12} />
                <span>Copy</span>
              </button>
            )}

            {isUserMessage && message.contentType === "text" && (
              <button
                onClick={() => {
                  onEdit?.(message);
                  setShowOptions(false);
                }}
                className={`flex items-center w-full px-3.5 py-2 gap-2.5 transition ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-slate-100"
                }`}
              >
                <FaPen size={11} />
                <span>Edit</span>
              </button>
            )}

            {isUserMessage && (
              <button
                onClick={() => {
                  deleteMessage(message?._id);
                  setShowOptions(false);
                }}
                className={`flex items-center w-full px-3.5 py-2 gap-2.5 text-rose-500 transition ${
                  isDark ? "hover:bg-slate-800" : "hover:bg-rose-50"
                }`}
              >
                <FaTrash size={12} />
                <span>Delete</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(MessageBubble);
