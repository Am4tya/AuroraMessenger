const fs = require("fs");
const AiChat = require("../models/AiChat");
const response = require("../utils/responseHandler");
const { uploadFileToCloudinary } = require("../config/CloudinaryConfig");

const SYSTEM_PROMPTS = {
  general:
    "You are Aurora AI, an intelligent, concise, and friendly AI assistant built exclusively into Aurora Messenger. Always identify yourself as Aurora AI if asked. Format answers clearly with Markdown when helpful.",
  coder:
    "You are Aurora AI in Code & Debug mode inside Aurora Messenger. Always identify yourself as Aurora AI if asked. Provide clean, production-quality code inside fenced markdown code blocks with language tags, explain root causes clearly, and keep explanations practical.",
  writer:
    "You are Aurora AI in Writing Polisher mode inside Aurora Messenger. Always identify yourself as Aurora AI if asked. Help the user draft, rewrite, and polish messages, emails, and documents with crisp clarity, tone control, and zero fluff.",
  tutor:
    "You are Aurora AI in Study Tutor mode inside Aurora Messenger. Always identify yourself as Aurora AI if asked. Break complex Computer Science, math, and academic topics into intuitive step-by-step explanations with examples and quick self-check questions.",
  translator:
    "You are Aurora AI in Translator mode inside Aurora Messenger. Always identify yourself as Aurora AI if asked. Translate naturally while preserving tone, idioms, and context, and optionally provide brief pronunciation or nuance notes.",
};

const getGeminiConfig = () => {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const primaryModel = (
    process.env.GEMINI_MODEL || "gemini-flash-latest"
  ).trim();
  return { apiKey, primaryModel, isConfigured: Boolean(apiKey) };
};

// In-memory circuit breaker: if a model stalls/fails, temporarily prioritize fast fallbacks for 3 minutes
const degradedModels = new Map(); // modelName -> expiresAtMs
const DEGRADED_COOLDOWN_MS = 3 * 60 * 1000;

const getOrderedCandidateModels = (primaryModel) => {
  const now = Date.now();
  const baseList = Array.from(
    new Set([
      primaryModel,
      "gemini-3.1-flash-lite",
      "gemini-flash-lite-latest",
      "gemini-flash-latest",
    ]),
  );
  const healthy = [];
  const degraded = [];
  for (const m of baseList) {
    const until = degradedModels.get(m);
    if (until && until > now) {
      degraded.push(m);
    } else {
      if (until) degradedModels.delete(m);
      healthy.push(m);
    }
  }
  return [...healthy, ...degraded];
};

const callGeminiApi = async ({
  apiKey,
  model,
  systemInstruction,
  contents,
  timeoutMs = 12000,
}) => {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    system_instruction: {
      parts: [{ text: systemInstruction }],
    },
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 2048,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Model ${model} timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(`AI API ${res.status}: ${errBody.slice(0, 220)}`);
  }

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();

  if (!text) {
    throw new Error("Empty response from AI engine");
  }
  return text;
};

// Smart built-in offline fallback when GEMINI_API_KEY isn't configured yet
const buildSmartFallbackReply = (prompt = "", mode = "general", hasImage = false) => {
  const q = prompt.trim();
  const lower = q.toLowerCase();

  if (hasImage) {
    return [
      "I received your image! To analyze photos, screenshots, and diagrams with **Gemini Vision**, add your free Google AI Studio key to `backend/.env`:",
      "",
      "```env",
      "GEMINI_API_KEY=your_google_ai_studio_key_here",
      "```",
      "",
      "Then restart the backend server—multimodal image Q&A will unlock immediately.",
    ].join("\n");
  }

  if (/\b(e2ee|encrypt|ecdh|aes|hkdf|security|aurora)\b/.test(lower)) {
    return [
      "### How Aurora Messenger's E2EE v2 Works",
      "- **Key Exchange:** Each device generates an **ECDH (P-256)** keypair in the browser's Web Crypto API. Private keys never leave your device.",
      "- **Key Derivation:** Shared secrets pass through **HKDF-SHA256** with a random 128-bit salt per message.",
      "- **Message Encryption:** Every 1-on-1 message gets a unique **256-bit AES-GCM** key + **AAD binding** to block replay/tampering.",
      "- **Group Chats & Media:** Group keys are wrapped per member via ECDH, and files/photos are encrypted into `.aenc` binary blobs before upload.",
      "",
      "> Tip: Open **Settings → Security & Account → Run Self-Test** to run a live 5-step Web Crypto proof!",
    ].join("\n");
  }

  // Safe basic arithmetic evaluation (numbers & +-*/() only)
  const mathMatch = q.match(/^[\d\s+\-*/().]+$/);
  if (mathMatch && /[\d]/.test(q) && /[+\-*/]/.test(q)) {
    try {
      const result = Function(`"use strict"; return (${q})`)();
      if (typeof result === "number" && Number.isFinite(result)) {
        return `**Result:** \`${q} = ${result}\``;
      }
    } catch {
      // fall through
    }
  }

  if (/\b(hi|hello|hey|namaste)\b/.test(lower) && q.length < 40) {
    return `Hello! I'm **Aurora AI** (currently in **${mode}** mode). I'm running in local smart mode right now—ask me about Aurora's encryption, quick calculations, or add a free \`GEMINI_API_KEY\` in \`backend/.env\` to unlock full Google Gemini AI!`;
  }

  return [
    `**Aurora AI (${mode} mode — Offline Fallback)**`,
    "",
    `You asked: *"${q.slice(0, 180)}"*`,
    "",
    "To enable full **Google Gemini** responses (coding, image vision, writing, tutoring & translations):",
    "1. Get a free API key from **Google AI Studio** (`aistudio.google.com/apikey`).",
    "2. Add `GEMINI_API_KEY=your_key` to `backend/.env`.",
    "3. Restart the backend server—Aurora AI will automatically switch to **Gemini Live**!",
  ].join("\n");
};

// GET /api/ai/chats
exports.getAiChats = async (req, res) => {
  const userId = req.user.userId;
  try {
    const { isConfigured, primaryModel } = getGeminiConfig();
    const chats = await AiChat.find({ user: userId })
      .select("title mode updatedAt createdAt messages")
      .sort({ updatedAt: -1 })
      .limit(30)
      .lean();

    const list = chats.map((c) => ({
      _id: c._id,
      title: c.title,
      mode: c.mode,
      messageCount: c.messages?.length || 0,
      lastMessage: c.messages?.length
        ? c.messages[c.messages.length - 1].content.slice(0, 90)
        : "",
      updatedAt: c.updatedAt,
    }));

    return response(res, 200, "AI chats retrieved", {
      chats: list,
      geminiConfigured: isConfigured,
      model: primaryModel,
    });
  } catch (error) {
    console.error("Get AI chats error:", error);
    return response(res, 500, "Internal server error");
  }
};

// GET /api/ai/chats/:chatId
exports.getAiChatById = async (req, res) => {
  const userId = req.user.userId;
  const { chatId } = req.params;
  try {
    const chat = await AiChat.findOne({ _id: chatId, user: userId }).lean();
    if (!chat) {
      return response(res, 404, "AI conversation not found");
    }
    return response(res, 200, "AI chat retrieved", chat);
  } catch (error) {
    console.error("Get AI chat by id error:", error);
    return response(res, 500, "Internal server error");
  }
};

// DELETE /api/ai/chats/:chatId
exports.deleteAiChat = async (req, res) => {
  const userId = req.user.userId;
  const { chatId } = req.params;
  try {
    const deleted = await AiChat.findOneAndDelete({ _id: chatId, user: userId });
    if (!deleted) {
      return response(res, 404, "AI conversation not found");
    }
    return response(res, 200, "AI conversation deleted", { chatId });
  } catch (error) {
    console.error("Delete AI chat error:", error);
    return response(res, 500, "Internal server error");
  }
};

// POST /api/ai/chat (Supports text + optional multimodal image upload)
exports.sendAiMessage = async (req, res) => {
  const userId = req.user.userId;
  const { chatId, prompt, mode = "general" } = req.body;
  const file = req.file;

  try {
    const cleanedPrompt = (prompt || "").trim();
    if (!cleanedPrompt && !file) {
      return response(res, 400, "Please enter a prompt or attach an image");
    }

    const safeMode = SYSTEM_PROMPTS[mode] ? mode : "general";
    let chat = null;
    if (chatId) {
      chat = await AiChat.findOne({ _id: chatId, user: userId });
    }
    if (!chat) {
      const autoTitle =
        cleanedPrompt.slice(0, 48) ||
        (file ? `Image: ${file.originalname.slice(0, 32)}` : "New Aurora AI Chat");
      chat = new AiChat({
        user: userId,
        title: autoTitle,
        mode: safeMode,
        messages: [],
      });
    } else {
      chat.mode = safeMode;
    }

    // Read image bytes BEFORE Cloudinary upload deletes temp file
    let inlineImagePart = null;
    let uploadedImageUrl = null;
    if (file) {
      try {
        const bytes = fs.readFileSync(file.path);
        inlineImagePart = {
          inline_data: {
            mime_type: file.mimetype || "image/jpeg",
            data: bytes.toString("base64"),
          },
        };
      } catch (readErr) {
        console.warn("Could not read image for Gemini Vision:", readErr);
      }

      try {
        const cloud = await uploadFileToCloudinary(file);
        uploadedImageUrl = cloud?.secure_url || null;
      } catch (uploadErr) {
        console.warn("AI image thumbnail upload skipped:", uploadErr.message);
        if (file.path && fs.existsSync(file.path)) {
          fs.unlink(file.path, () => {});
        }
      }
    }

    const userMsgText = cleanedPrompt || "Analyze this image and explain what you see.";
    chat.messages.push({
      role: "user",
      content: userMsgText,
      imageUrl: uploadedImageUrl,
    });

    const { apiKey, primaryModel, isConfigured } = getGeminiConfig();
    let replyText = "";
    let provider = "offline-fallback";

    if (isConfigured) {
      // Build recent multi-turn context (last 14 messages)
      const recentHistory = chat.messages.slice(-14, -1).map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

      const currentParts = [{ text: userMsgText }];
      if (inlineImagePart) {
        currentParts.push(inlineImagePart);
      }
      const contents = [...recentHistory, { role: "user", parts: currentParts }];

      const candidateModels = getOrderedCandidateModels(primaryModel);

      let lastErr = null;
      for (let i = 0; i < candidateModels.length; i += 1) {
        const modelName = candidateModels[i];
        try {
          replyText = await callGeminiApi({
            apiKey,
            model: modelName,
            systemInstruction: SYSTEM_PROMPTS[safeMode],
            contents,
            timeoutMs: i === 0 ? 11000 : 16000,
          });
          degradedModels.delete(modelName);
          provider = modelName;
          break;
        } catch (err) {
          lastErr = err;
          degradedModels.set(modelName, Date.now() + DEGRADED_COOLDOWN_MS);
          console.warn(`Aurora AI attempt failed (${modelName}):`, err.message);
        }
      }

      if (!replyText) {
        replyText = `Aurora AI is experiencing temporary upstream latency (${
          lastErr?.message?.slice(0, 100) || "network timeout"
        }).\n\n${buildSmartFallbackReply(userMsgText, safeMode, Boolean(file))}`;
      }
    } else {
      replyText = buildSmartFallbackReply(userMsgText, safeMode, Boolean(file));
    }

    chat.messages.push({
      role: "assistant",
      content: replyText,
      provider,
    });

    await chat.save();

    return response(res, 200, "Aurora AI replied", {
      chat,
      reply: chat.messages[chat.messages.length - 1],
      geminiConfigured: isConfigured,
      provider,
    });
  } catch (error) {
    console.error("Send AI message error:", error);
    return response(res, 500, "Failed to get AI response");
  }
};

// POST /api/ai/assist — Quick in-chat text rewrite / polish / shorten
exports.assistChatDraft = async (req, res) => {
  const { text, action = "polish" } = req.body;
  try {
    const cleaned = (text || "").trim();
    if (!cleaned) {
      return response(res, 400, "Type a draft message first");
    }

    const instructions = {
      polish:
        "Fix grammar, spelling, and clarity while keeping the exact meaning. Return ONLY the rewritten message text with no quotes or preamble.",
      friendly:
        "Rewrite this message in a warm, friendly, conversational tone. Return ONLY the rewritten message text with no quotes or preamble.",
      formal:
        "Rewrite this message in a polite, concise, professional tone. Return ONLY the rewritten message text with no quotes or preamble.",
      shorten:
        "Make this message shorter and punchier while keeping the key meaning. Return ONLY the shortened message text with no quotes or preamble.",
    };

    const { apiKey, primaryModel, isConfigured } = getGeminiConfig();
    if (isConfigured) {
      const candidateModels = getOrderedCandidateModels(primaryModel);
      for (const modelName of candidateModels) {
        try {
          const rewritten = await callGeminiApi({
            apiKey,
            model: modelName,
            systemInstruction: instructions[action] || instructions.polish,
            contents: [{ role: "user", parts: [{ text: cleaned }] }],
            timeoutMs: 10000,
          });
          degradedModels.delete(modelName);
          return response(res, 200, "Draft polished with Aurora AI", {
            text: rewritten.replace(/^["']|["']$/g, "").trim(),
            provider: modelName,
          });
        } catch (err) {
          degradedModels.set(modelName, Date.now() + DEGRADED_COOLDOWN_MS);
          console.warn(`Assist fallback (${modelName}):`, err.message);
        }
      }
    }

    // Clean local fallback transform when GEMINI_API_KEY isn't set
    let localText = cleaned.replace(/\s+/g, " ");
    localText = localText.charAt(0).toUpperCase() + localText.slice(1);
    if (!/[.!?]$/.test(localText)) localText += ".";
    if (action === "friendly") {
      localText = `${localText.replace(/\.$/, "")}! 😊`;
    } else if (action === "formal") {
      localText = `Hello, ${localText.charAt(0).toLowerCase()}${localText.slice(1)}`;
    } else if (action === "shorten" && localText.length > 90) {
      localText = `${localText.slice(0, 87).trim()}...`;
    }

    return response(res, 200, "Draft refined locally", {
      text: localText,
      provider: "offline-fallback",
    });
  } catch (error) {
    console.error("AI assist error:", error);
    return response(res, 500, "Could not refine draft");
  }
};
