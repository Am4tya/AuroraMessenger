// Privacy-Preserving Local Aurora Smart Replies & Chat Summarizer
// Runs 100% client-side on decrypted messages so E2EE plaintext never leaves the device.

export const TRANSLATION_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "ne", label: "Nepali" },
  { code: "hi", label: "Hindi" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "ja", label: "Japanese" },
  { code: "zh-CN", label: "Chinese" },
  { code: "ar", label: "Arabic" },
];

export const generateSmartReplies = (lastMessageText = "") => {
  const text = (lastMessageText || "").trim().toLowerCase();
  if (!text) return [];

  if (/\b(hi|hello|hey|yo|sup|namaste|good morning|good evening)\b/.test(text)) {
    return ["Hey! How's it going?", "Hi there! 👋", "Good to hear from you!"];
  }
  if (/\b(thank|thanks|thx|appreciate)\b/.test(text)) {
    return ["You're welcome! 😊", "Anytime!", "Happy to help!"];
  }
  if (/\b(sorry|apolog|my bad)\b/.test(text)) {
    return ["No worries at all!", "It's totally fine 😊", "All good!"];
  }
  if (/\b(meet|call|zoom|time|tomorrow|today|schedule|when|free)\b/.test(text)) {
    return ["Sounds good, let's do it!", "I'm free in a bit.", "Let me check and get back to you."];
  }
  if (/\b(congrat|awesome|great|nice|amazing|love|yay)\b/.test(text)) {
    return ["Thank you so much! 🎉", "Really appreciate it!", "Let's celebrate soon!"];
  }
  if (/\b(where|location|address|coming|reach)\b/.test(text)) {
    return ["On my way!", "Almost there 👍", "I'll share the details shortly."];
  }
  if (text.endsWith("?")) {
    return ["Yes, definitely!", "Not sure yet, let me check.", "Sounds good to me 👍"];
  }
  return ["Got it! 👍", "Sounds good!", "Tell me more!"];
};

const STOP_WORDS = new Set([
  "the", "and", "for", "that", "this", "with", "have", "from", "your", "about",
  "just", "what", "when", "where", "will", "would", "could", "should", "there",
  "their", "they", "them", "been", "being", "into", "some", "more", "very",
  "also", "here", "then", "than", "only", "like", "know", "good", "okay", "yeah",
  "encrypted", "another", "device", "message", "aurora",
]);

export const summarizeConversationLocally = (messages = [], currentUserId) => {
  const textMessages = messages.filter(
    (m) => m.contentType === "text" && m.content && m.decryptedOk !== false,
  );
  const mediaCount = messages.filter((m) =>
    ["image", "video", "document", "audio"].includes(m.contentType),
  ).length;
  const encryptedCount = messages.filter((m) => m.isEncrypted).length;

  const recentSlice = textMessages.slice(-25);

  // Extract top keywords
  const freq = {};
  recentSlice.forEach((m) => {
    const words = (m.content || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
    words.forEach((w) => {
      freq[w] = (freq[w] || 0) + 1;
    });
  });

  const topTopics = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word);

  // Open questions asked by others
  const openQuestions = recentSlice
    .filter(
      (m) =>
        m.content.includes("?") &&
        String(m.sender?._id || m.sender) !== String(currentUserId),
    )
    .slice(-3)
    .map((m) => ({
      id: m._id,
      sender: m.sender?.username || "Contact",
      text: m.content,
    }));

  // Key recent highlights (longer informative messages)
  const highlights = recentSlice
    .filter((m) => m.content.trim().length > 18)
    .slice(-4)
    .map((m) => ({
      id: m._id,
      sender:
        String(m.sender?._id || m.sender) === String(currentUserId)
          ? "You"
          : m.sender?.username || "Contact",
      text: m.content,
    }));

  return {
    totalMessages: messages.length,
    textCount: textMessages.length,
    mediaCount,
    encryptedCount,
    topTopics,
    openQuestions,
    highlights,
  };
};
