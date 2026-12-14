import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { toast } from "react-toastify";
import {
  LuArrowUp,
  LuArrowUpRight,
  LuBookOpen,
  LuCheck,
  LuCode,
  LuCompass,
  LuCopy,
  LuLanguages,
  LuMessageSquare,
  LuMic,
  LuMicOff,
  LuPanelLeft,
  LuPaperclip,
  LuPenLine,
  LuPlus,
  LuRotateCw,
  LuShieldCheck,
  LuSquare,
  LuTrash2,
  LuVolume2,
  LuX,
} from "react-icons/lu";
import Sidebar from "../../components/Sidebar";
import FindFriendsModal from "../../components/FindFriendsModal";
import AuroraLogo from "../../components/AuroraLogo";
import useThemeStore from "../../store/themeStore";
import useUserStore from "../../store/useUserStore";
import formatTimestamp from "../../utils/formatTime";
import {
  deleteAiChatApi,
  getAiChatByIdApi,
  getAiChatsApi,
  sendAiMessageApi,
} from "../../services/ai.service";

const AI_MODES = [
  {
    id: "general",
    label: "General",
    icon: LuCompass,
    desc: "Everyday reasoning, research & ideas",
  },
  {
    id: "coder",
    label: "Code",
    icon: LuCode,
    desc: "Debugging, architecture & clean code",
  },
  {
    id: "writer",
    label: "Writer",
    icon: LuPenLine,
    desc: "Refine emails, messages & reports",
  },
  {
    id: "tutor",
    label: "Tutor",
    icon: LuBookOpen,
    desc: "Clear step-by-step explanations",
  },
  {
    id: "translator",
    label: "Translate",
    icon: LuLanguages,
    desc: "Natural cross-language translation",
  },
];

const STARTER_PROMPTS = [
  {
    mode: "tutor",
    icon: LuShieldCheck,
    title: "Explain E2EE architecture",
    subtitle: "ECDH P-256, HKDF-SHA256 & AES-GCM",
    prompt:
      "Explain step by step how ECDH P-256 + HKDF-SHA256 + AES-256-GCM with AAD protects chat messages.",
  },
  {
    mode: "coder",
    icon: LuCode,
    title: "Optimize React performance",
    subtitle: "Rendering tips with concise examples",
    prompt:
      "Give me 5 high-impact React performance optimization tips with short code examples.",
  },
  {
    mode: "writer",
    icon: LuPenLine,
    title: "Draft project abstract",
    subtitle: "120-word summary for Aurora Messenger",
    prompt:
      "Write a crisp 120-word abstract for my Final Year Project: Aurora Messenger, an end-to-end encrypted real-time web messaging app.",
  },
  {
    mode: "translator",
    icon: LuLanguages,
    title: "Translate naturally",
    subtitle: "Nepali, Hindi & Spanish phrasing",
    prompt:
      'Translate "Security and privacy should feel effortless for everyone" into Nepali, Hindi, and Spanish.',
  },
];

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};

// Clean IDE-inspired code block with copy state
const CodeBlock = ({ lang, code, isDark }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className={`my-3.5 rounded-xl overflow-hidden border ${
        isDark
          ? "border-slate-800 bg-slate-950 text-slate-200"
          : "border-slate-200 bg-slate-950 text-slate-100"
      }`}
    >
      <div className="px-3.5 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-mono lowercase tracking-wide">
          {lang || "plaintext"}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-slate-400 hover:text-slate-100 transition"
        >
          {copied ? (
            <>
              <LuCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <LuCopy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[12.5px] font-mono leading-[1.65]">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const renderInlineFormatting = (line, keyPrefix, isDark) => {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith("**") && tok.endsWith("**")) {
      return (
        <strong
          key={`${keyPrefix}-${idx}`}
          className={`font-semibold ${isDark ? "text-slate-50" : "text-slate-950"}`}
        >
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`")) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className={`px-1.5 py-0.5 rounded-md font-mono text-[12.5px] border ${
            isDark
              ? "bg-slate-800/80 border-slate-700/80 text-slate-200"
              : "bg-slate-100 border-slate-200/80 text-slate-800"
          }`}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={`${keyPrefix}-${idx}`} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{tok}</React.Fragment>;
  });
};

const MarkdownMessage = ({ text, isDark }) => {
  if (!text) return null;
  const segments = text.split(/(```[\w-]*\n[\s\S]*?```)/g);

  return (
    <div
      className={`space-y-2 text-[14.5px] leading-[1.7] break-words ${
        isDark ? "text-slate-200" : "text-slate-800"
      }`}
    >
      {segments.map((seg, sIdx) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const match = seg.match(/^```([\w-]*)\n([\s\S]*?)```$/);
          const lang = match?.[1] || "";
          const code = (match?.[2] || "").replace(/\n$/, "");
          return (
            <CodeBlock
              key={`cb-${sIdx}`}
              lang={lang}
              code={code}
              isDark={isDark}
            />
          );
        }

        const lines = seg.split("\n");
        return (
          <div key={`txt-${sIdx}`} className="space-y-1.5">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return <div key={lIdx} className="h-1.5" />;

              if (trimmed.startsWith("### ")) {
                return (
                  <h4
                    key={lIdx}
                    className={`font-semibold text-[15px] pt-2 tracking-tight ${
                      isDark ? "text-slate-50" : "text-slate-950"
                    }`}
                  >
                    {renderInlineFormatting(
                      trimmed.slice(4),
                      `${sIdx}-${lIdx}`,
                      isDark,
                    )}
                  </h4>
                );
              }
              if (trimmed.startsWith("## ")) {
                return (
                  <h3
                    key={lIdx}
                    className={`font-semibold text-base pt-2.5 tracking-tight ${
                      isDark ? "text-white" : "text-slate-950"
                    }`}
                  >
                    {renderInlineFormatting(
                      trimmed.slice(3),
                      `${sIdx}-${lIdx}`,
                      isDark,
                    )}
                  </h3>
                );
              }
              if (trimmed.startsWith("> ")) {
                return (
                  <blockquote
                    key={lIdx}
                    className={`border-l-2 pl-3.5 py-0.5 text-[13.5px] ${
                      isDark
                        ? "border-slate-600 text-slate-400"
                        : "border-slate-300 text-slate-600"
                    }`}
                  >
                    {renderInlineFormatting(
                      trimmed.slice(2),
                      `${sIdx}-${lIdx}`,
                      isDark,
                    )}
                  </blockquote>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <div key={lIdx} className="flex items-start gap-2.5 pl-1">
                    <span
                      className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${
                        isDark ? "bg-slate-500" : "bg-slate-400"
                      }`}
                    />
                    <span className="flex-1">
                      {renderInlineFormatting(
                        trimmed.replace(/^[-*]\s+/, ""),
                        `${sIdx}-${lIdx}`,
                        isDark,
                      )}
                    </span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
                return (
                  <div key={lIdx} className="flex items-start gap-2.5 pl-0.5">
                    <span
                      className={`font-medium tabular-nums shrink-0 text-[13.5px] mt-[1px] ${
                        isDark ? "text-slate-400" : "text-slate-500"
                      }`}
                    >
                      {numMatch?.[1]}
                    </span>
                    <span className="flex-1">
                      {renderInlineFormatting(
                        numMatch?.[2] || trimmed,
                        `${sIdx}-${lIdx}`,
                        isDark,
                      )}
                    </span>
                  </div>
                );
              }
              return (
                <p key={lIdx}>
                  {renderInlineFormatting(line, `${sIdx}-${lIdx}`, isDark)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

const AuroraAi = () => {
  const { theme } = useThemeStore();
  const { user } = useUserStore();
  const isDark = theme === "dark";

  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState("general");
  const [prompt, setPrompt] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [sending, setSending] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [copiedIdx, setCopiedIdx] = useState(null);

  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const bottomRef = useRef(null);
  const recognitionRef = useRef(null);

  const activeChatTitle = useMemo(() => {
    if (!activeChatId) return null;
    return chats.find((c) => c._id === activeChatId)?.title || null;
  }, [activeChatId, chats]);

  const activeModeObj = useMemo(
    () => AI_MODES.find((m) => m.id === mode) || AI_MODES[0],
    [mode],
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [imagePreview]);

  // Auto-grow composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [prompt, messages.length]);

  const loadChats = useCallback(async () => {
    try {
      const res = await getAiChatsApi();
      if (res?.status === "success" && res.data) {
        setChats(res.data.chats || []);
        setGeminiConfigured(Boolean(res.data.geminiConfigured));
      }
    } catch (error) {
      console.error("Failed to fetch AI chats", error);
    }
  }, []);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const handleOpenChat = async (chatId) => {
    try {
      const res = await getAiChatByIdApi(chatId);
      if (res?.status === "success" && res.data) {
        setActiveChatId(res.data._id);
        setMessages(res.data.messages || []);
        setMode(res.data.mode || "general");
        setShowHistoryDrawer(false);
      }
    } catch {
      toast.error("Could not load conversation");
    }
  };

  const handleNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
    setPrompt("");
    setImageFile(null);
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
      setImagePreview(null);
    }
    setShowHistoryDrawer(false);
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const handleDeleteChat = async (e, chatId) => {
    e.stopPropagation();
    try {
      await deleteAiChatApi(chatId);
      setChats((prev) => prev.filter((c) => c._id !== chatId));
      if (activeChatId === chatId) {
        handleNewChat();
      }
      toast.info("Thread deleted");
    } catch {
      toast.error("Could not delete thread");
    }
  };

  const attachImage = (file) => {
    if (!file || !file.type.startsWith("image/")) {
      toast.warning("Please attach an image file (PNG, JPG, WebP)");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].type.startsWith("image/")) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          const pasted = new File([blob], `ai-paste-${Date.now()}.png`, {
            type: blob.type || "image/png",
          });
          attachImage(pasted);
          toast.info("Image attached");
          break;
        }
      }
    }
  };

  const handleSend = async (overridePrompt = null, overrideMode = null) => {
    const textToSend = (
      overridePrompt !== null ? overridePrompt : prompt
    ).trim();
    const activeMode = overrideMode || mode;
    if ((!textToSend && !imageFile) || sending) return;

    const currentFile = overridePrompt !== null ? null : imageFile;
    const optimisticPreview =
      overridePrompt !== null ? null : imagePreview;

    const optimisticUserMsg = {
      role: "user",
      content: textToSend || "Analyze this image and explain what you see.",
      imageUrl: optimisticPreview,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setPrompt("");
    setImageFile(null);
    setImagePreview(null);
    setSending(true);

    try {
      const res = await sendAiMessageApi({
        chatId: activeChatId,
        prompt: textToSend,
        mode: activeMode,
        imageFile: currentFile,
      });

      if (res?.status === "success" && res.data?.chat) {
        setActiveChatId(res.data.chat._id);
        setMessages(res.data.chat.messages || []);
        setGeminiConfigured(Boolean(res.data.geminiConfigured));
        loadChats();
      }
    } catch (error) {
      toast.error(
        error?.response?.data?.message || "Aurora AI failed to respond",
      );
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleRegenerate = () => {
    if (sending) return;
    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    if (lastUserMsg?.content) {
      handleSend(lastUserMsg.content, mode);
    }
  };

  const handleCopyMessage = (content, idx) => {
    navigator.clipboard.writeText(content);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1600);
  };

  const handleToggleVoice = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.info("Voice input is supported in Chrome & Edge browsers.");
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const handleSpeak = (text, idx) => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      toast.info("Speech playback is not supported in this browser.");
      return;
    }
    if (speakingIdx === idx) {
      window.speechSynthesis.cancel();
      setSpeakingIdx(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text
      .replace(/```[\s\S]*?```/g, "Code block.")
      .replace(/[*#`>_]/g, "");
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.onend = () => setSpeakingIdx(null);
    utter.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utter);
  };

  const canSend = !sending && (Boolean(prompt.trim()) || Boolean(imageFile));
  const firstName = user?.username?.split(" ")[0] || "there";

  // Reusable elevated composer (centered in empty state, docked in active chat)
  const renderComposer = (isHero = false) => (
    <div
      className={`w-full rounded-2xl border transition-all duration-200 ${
        isDark
          ? "bg-slate-900/90 border-slate-800 focus-within:border-indigo-500/50 shadow-[0_12px_36px_rgba(2,6,23,0.45)]"
          : "bg-white border-slate-200/90 focus-within:border-indigo-400 shadow-[0_4px_24px_rgba(15,23,42,0.06)]"
      }`}
    >
      {/* Inline attached image preview */}
      {imagePreview && (
        <div className="px-3.5 pt-3.5 pb-1 flex items-center gap-2">
          <div className="relative inline-block">
            <img
              src={imagePreview}
              alt="Attachment preview"
              className={`h-16 w-16 rounded-xl object-cover border ${
                isDark ? "border-slate-700" : "border-slate-200"
              }`}
            />
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(imagePreview);
                setImageFile(null);
                setImagePreview(null);
              }}
              className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 border border-slate-700 text-white flex items-center justify-center hover:bg-rose-600 transition"
              title="Remove image"
            >
              <LuX className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      <div className="px-4 pt-3.5 pb-2">
        <textarea
          ref={textareaRef}
          rows={isHero ? 2 : 1}
          value={prompt}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            mode === "coder"
              ? "Paste code, describe a bug, or ask about architecture..."
              : mode === "writer"
                ? "Paste text to polish, or describe what you want to write..."
                : mode === "translator"
                  ? "Enter text and target language..."
                  : "Message Aurora AI..."
          }
          className={`w-full resize-none bg-transparent text-[14.5px] leading-relaxed focus:outline-none max-h-[180px] ${
            isDark
              ? "text-slate-100 placeholder-slate-500"
              : "text-slate-900 placeholder-slate-400"
          }`}
        />
      </div>

      {/* Composer action toolbar */}
      <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`p-2 rounded-lg transition ${
              isDark
                ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title="Attach image or paste screenshot (Ctrl+V)"
          >
            <LuPaperclip className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleToggleVoice}
            className={`p-2 rounded-lg transition ${
              listening
                ? "bg-rose-500/15 text-rose-400 animate-pulse"
                : isDark
                  ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            }`}
            title={listening ? "Stop voice input" : "Voice input"}
          >
            {listening ? (
              <LuMicOff className="w-4 h-4" />
            ) : (
              <LuMic className="w-4 h-4" />
            )}
          </button>

          <span
            className={`hidden sm:inline-flex items-center gap-1.5 ml-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium ${
              isDark
                ? "text-slate-400 bg-slate-800/80"
                : "text-slate-500 bg-slate-100"
            }`}
          >
            <activeModeObj.icon className="w-3 h-3" />
            {activeModeObj.label}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`hidden sm:inline text-[11px] select-none ${
              isDark ? "text-slate-500" : "text-slate-400"
            }`}
          >
            Shift + Enter for new line
          </span>

          <button
            type="button"
            onClick={() => handleSend()}
            disabled={!canSend}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all ${
              canSend
                ? isDark
                  ? "bg-slate-100 text-slate-950 hover:bg-white shadow-sm"
                  : "bg-slate-900 text-white hover:bg-slate-800 shadow-sm"
                : isDark
                  ? "bg-slate-800 text-slate-600 cursor-not-allowed"
                  : "bg-slate-100 text-slate-400 cursor-not-allowed"
            }`}
            title="Send message"
          >
            <LuArrowUp className="w-4 h-4 stroke-[2.25]" />
          </button>
        </div>
      </div>
    </div>
  );

  const ThreadSidebarContent = (
    <div
      className={`h-full flex flex-col border-r ${
        isDark
          ? "bg-slate-900 border-slate-800 text-slate-100"
          : "bg-white border-slate-200 text-slate-900"
      }`}
    >
      {/* Sidebar Header */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 pl-0.5">
          <AuroraLogo size={26} />
          <span className="font-semibold text-[13.5px] tracking-tight">
            Aurora AI
          </span>
        </div>

        <button
          type="button"
          onClick={handleNewChat}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition ${
            isDark
              ? "border-slate-700/80 bg-slate-800/70 hover:bg-slate-800 text-slate-200"
              : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
          }`}
          title="Start a new chat"
        >
          <LuPlus className="w-3.5 h-3.5" />
          <span>New chat</span>
        </button>
      </div>

      {/* Thread List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5">
        {chats.length > 0 && (
          <p
            className={`px-2.5 pb-1.5 pt-1 text-[10.5px] font-medium uppercase tracking-wider ${
              isDark ? "text-slate-500" : "text-slate-400"
            }`}
          >
            Recent
          </p>
        )}

        {chats.length === 0 ? (
          <div className="px-3 py-10 text-center">
            <LuMessageSquare
              className={`w-5 h-5 mx-auto mb-2 ${
                isDark ? "text-slate-600" : "text-slate-400"
              }`}
            />
            <p
              className={`text-xs font-medium ${
                isDark ? "text-slate-400" : "text-slate-600"
              }`}
            >
              No conversations yet
            </p>
            <p
              className={`text-[11px] mt-1 leading-relaxed ${
                isDark ? "text-slate-500" : "text-slate-400"
              }`}
            >
              Your recent threads will appear here.
            </p>
          </div>
        ) : (
          chats.map((c) => {
            const active = activeChatId === c._id;
            return (
              <div
                key={c._id}
                onClick={() => handleOpenChat(c._id)}
                className={`group px-2.5 py-2 rounded-lg cursor-pointer transition flex items-center justify-between gap-2 ${
                  active
                    ? isDark
                      ? "bg-slate-800 text-slate-50"
                      : "bg-slate-100 text-slate-950"
                    : isDark
                      ? "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium truncate leading-snug">
                    {c.title}
                  </p>
                  <p
                    className={`text-[10.5px] mt-0.5 truncate ${
                      isDark ? "text-slate-500" : "text-slate-400"
                    }`}
                  >
                    {formatTimestamp(c.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteChat(e, c._id)}
                  className={`p-1 rounded-md opacity-0 group-hover:opacity-100 transition shrink-0 ${
                    isDark
                      ? "text-slate-500 hover:text-rose-400 hover:bg-rose-500/10"
                      : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  }`}
                  title="Delete thread"
                >
                  <LuTrash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Quiet Status Footer */}
      <div
        className={`px-3 py-2.5 border-t ${
          isDark ? "border-slate-800" : "border-slate-200"
        }`}
      >
        <button
          type="button"
          onClick={() => setShowSetupModal(true)}
          className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between text-[11.5px] transition ${
            isDark
              ? "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium truncate">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                geminiConfigured ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {geminiConfigured ? "Aurora AI · Online" : "Local fallback mode"}
          </span>
          <span className="text-[10.5px] opacity-60">Status</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={`h-[100dvh] max-h-[100dvh] overflow-hidden flex relative ${
        isDark ? "bg-[#0b1120] text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
    >
      {!isMobile && <Sidebar />}

      {/* Desktop Thread Sidebar */}
      <div className="hidden lg:block w-[264px] shrink-0 h-full">
        {ThreadSidebarContent}
      </div>

      {/* Mobile / Tablet Slide-Over Thread Drawer */}
      {showHistoryDrawer && (
        <>
          <div
            onClick={() => setShowHistoryDrawer(false)}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] z-40 lg:hidden"
          />
          <div className="fixed inset-y-0 left-0 z-50 w-[80vw] max-w-[280px] h-full lg:hidden shadow-2xl">
            {ThreadSidebarContent}
          </div>
        </>
      )}

      {/* Main Aurora AI Workspace */}
      <div
        className={`flex-1 min-w-0 h-full flex flex-col ${
          isMobile ? "pb-16" : ""
        }`}
      >
        {/* Minimal Top Header + Segmented Mode Control */}
        <header
          className={`h-14 px-4 sm:px-6 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark
              ? "bg-slate-900/70 border-slate-800/90"
              : "bg-white/90 border-slate-200/90"
          } backdrop-blur-md`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowHistoryDrawer(true)}
              className={`lg:hidden p-1.5 rounded-lg transition ${
                isDark
                  ? "text-slate-400 hover:text-slate-100 hover:bg-slate-800"
                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              }`}
              title="Conversations"
            >
              <LuPanelLeft className="w-4 h-4" />
            </button>

            <span
              className={`text-[13px] font-medium truncate ${
                isDark ? "text-slate-300" : "text-slate-700"
              }`}
            >
              {activeChatTitle || "New conversation"}
            </span>
          </div>

          {/* Refined Segmented Mode Switcher */}
          <div
            className={`flex items-center p-0.5 rounded-xl border overflow-x-auto no-scrollbar ${
              isDark
                ? "bg-slate-950/60 border-slate-800"
                : "bg-slate-100 border-slate-200/80"
            }`}
          >
            {AI_MODES.map((m) => {
              const Icon = m.icon;
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  title={m.desc}
                  className={`px-2.5 py-1.5 rounded-[9px] text-[12px] font-medium inline-flex items-center gap-1.5 transition shrink-0 ${
                    active
                      ? isDark
                        ? "bg-slate-800 text-slate-50 shadow-sm"
                        : "bg-white text-slate-900 shadow-sm"
                      : isDark
                        ? "text-slate-400 hover:text-slate-200"
                        : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{m.label}</span>
                </button>
              );
            })}
          </div>
        </header>

        {/* Hidden shared image input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) attachImage(f);
            e.target.value = "";
          }}
          className="hidden"
        />

        {/* Workspace Canvas */}
        {messages.length === 0 ? (
          /* Editorial Centered Empty State */
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 flex flex-col items-center justify-center">
            <div className="w-full max-w-[660px] mx-auto py-8 flex flex-col items-center">
              <div className="mb-5">
                <AuroraLogo size={38} />
              </div>

              <h1
                className={`text-[26px] sm:text-[32px] font-semibold tracking-[-0.025em] text-center leading-tight ${
                  isDark ? "text-slate-100" : "text-slate-900"
                }`}
              >
                {getGreeting()}, {firstName}
              </h1>

              <p
                className={`text-[13.5px] mt-2 mb-7 text-center ${
                  isDark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                Ask a question, debug code, or paste a screenshot to begin.
              </p>

              {/* Centered Elevated Composer */}
              {renderComposer(true)}

              {/* Quiet, Scannable Starter Prompts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full mt-4">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => {
                        setMode(item.mode);
                        handleSend(item.prompt, item.mode);
                      }}
                      className={`group px-3.5 py-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                        isDark
                          ? "bg-slate-900/55 border-slate-800/90 hover:bg-slate-900 hover:border-slate-700"
                          : "bg-white border-slate-200/90 hover:border-slate-300 hover:shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                            isDark
                              ? "bg-slate-800/90 text-slate-400 group-hover:text-slate-200"
                              : "bg-slate-100 text-slate-500 group-hover:text-slate-900"
                          } transition`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`text-[13px] font-medium leading-snug ${
                              isDark ? "text-slate-200" : "text-slate-800"
                            }`}
                          >
                            {item.title}
                          </p>
                          <p
                            className={`text-[11.5px] mt-0.5 truncate ${
                              isDark ? "text-slate-400" : "text-slate-500"
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      <LuArrowUpRight
                        className={`w-3.5 h-3.5 shrink-0 mt-1 opacity-0 group-hover:opacity-100 transition ${
                          isDark ? "text-slate-400" : "text-slate-500"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Active Conversation Layout */
          <>
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-8">
              <div className="max-w-[740px] mx-auto space-y-7">
                {messages.map((msg, idx) => {
                  const isUser = msg.role === "user";

                  if (isUser) {
                    return (
                      <motion.div
                        key={msg._id || idx}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                        className="flex justify-end"
                      >
                        <div
                          className={`max-w-[82%] sm:max-w-[74%] rounded-2xl px-4 py-2.5 ${
                            isDark
                              ? "bg-slate-800/90 border border-slate-700/70 text-slate-100"
                              : "bg-slate-900 text-white"
                          }`}
                        >
                          {msg.imageUrl && (
                            <img
                              src={msg.imageUrl}
                              alt="Uploaded attachment"
                              className="rounded-xl max-h-60 object-cover mb-2.5"
                            />
                          )}
                          <p className="text-[14.5px] whitespace-pre-wrap leading-relaxed">
                            {msg.content}
                          </p>
                        </div>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.div
                      key={msg._id || idx}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18 }}
                      className="flex items-start gap-3.5"
                    >
                      <div className="shrink-0 mt-0.5">
                        <AuroraLogo size={24} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <MarkdownMessage text={msg.content} isDark={isDark} />

                        {/* Quiet Action Row */}
                        <div className="mt-2.5 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg.content, idx)}
                            className={`p-1.5 rounded-lg inline-flex items-center gap-1 text-[11.5px] transition ${
                              isDark
                                ? "text-slate-500 hover:text-slate-200 hover:bg-slate-800"
                                : "text-slate-400 hover:text-slate-800 hover:bg-slate-200/60"
                            }`}
                            title="Copy response"
                          >
                            {copiedIdx === idx ? (
                              <LuCheck className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <LuCopy className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSpeak(msg.content, idx)}
                            className={`p-1.5 rounded-lg transition ${
                              speakingIdx === idx
                                ? "text-rose-400 bg-rose-500/10"
                                : isDark
                                  ? "text-slate-500 hover:text-slate-200 hover:bg-slate-800"
                                  : "text-slate-400 hover:text-slate-800 hover:bg-slate-200/60"
                            }`}
                            title={
                              speakingIdx === idx ? "Stop reading" : "Read aloud"
                            }
                          >
                            {speakingIdx === idx ? (
                              <LuSquare className="w-3.5 h-3.5" />
                            ) : (
                              <LuVolume2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {idx === messages.length - 1 && (
                            <button
                              type="button"
                              onClick={handleRegenerate}
                              className={`p-1.5 rounded-lg transition ${
                                isDark
                                  ? "text-slate-500 hover:text-slate-200 hover:bg-slate-800"
                                  : "text-slate-400 hover:text-slate-800 hover:bg-slate-200/60"
                              }`}
                              title="Regenerate response"
                            >
                              <LuRotateCw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}

                {sending && (
                  <div className="flex items-center gap-3.5">
                    <div className="shrink-0">
                      <AuroraLogo size={24} />
                    </div>
                    <div className="flex items-center gap-2 text-[13px] text-slate-400">
                      <span>Thinking</span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-1 h-1 rounded-full bg-slate-400 aurora-dot-1" />
                        <span className="w-1 h-1 rounded-full bg-slate-400 aurora-dot-2" />
                        <span className="w-1 h-1 rounded-full bg-slate-400 aurora-dot-3" />
                      </span>
                    </div>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Docked Bottom Composer */}
            <div className="px-4 sm:px-6 pb-4 pt-2 shrink-0">
              <div className="max-w-[740px] mx-auto">
                {renderComposer(false)}
              </div>
            </div>
          </>
        )}
      </div>

      {isMobile && <Sidebar />}
      <FindFriendsModal />

      {/* Minimal Status Modal */}
      {showSetupModal && (
        <div
          onClick={() => setShowSetupModal(false)}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-sm rounded-2xl border shadow-2xl p-5 ${
              isDark
                ? "bg-slate-900 border-slate-800 text-slate-100"
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <AuroraLogo size={22} />
                <h3 className="font-semibold text-sm tracking-tight">
                  Aurora AI Engine
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupModal(false)}
                className={`p-1 rounded-lg transition ${
                  isDark
                    ? "text-slate-400 hover:bg-slate-800"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                <LuX className="w-4 h-4" />
              </button>
            </div>

            {geminiConfigured ? (
              <div className="space-y-2 text-[13px] leading-relaxed mb-5">
                <div className="inline-flex items-center gap-2 text-emerald-500 font-medium text-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Connected & active
                </div>
                <p className={isDark ? "text-slate-400" : "text-slate-600"}>
                  Multi-turn reasoning, code assistance, image understanding,
                  and in-chat message refinement are active.
                </p>
              </div>
            ) : (
              <p
                className={`text-[13px] leading-relaxed mb-5 ${
                  isDark ? "text-slate-400" : "text-slate-600"
                }`}
              >
                Running in local fallback mode. Configure your API key in{" "}
                <code className="font-mono text-xs">backend/.env</code> and
                restart the backend to enable cloud intelligence.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowSetupModal(false)}
              className={`w-full py-2 rounded-xl text-xs font-semibold transition ${
                isDark
                  ? "bg-slate-100 text-slate-950 hover:bg-white"
                  : "bg-slate-900 text-white hover:bg-slate-800"
              }`}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AuroraAi;
