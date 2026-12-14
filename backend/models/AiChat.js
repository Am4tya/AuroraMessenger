const mongoose = require("mongoose");

const aiChatSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, default: "New Aurora AI Chat", trim: true },
    mode: {
      type: String,
      enum: ["general", "coder", "writer", "tutor", "translator"],
      default: "general",
    },
    messages: [
      {
        role: { type: String, enum: ["user", "assistant"], required: true },
        content: { type: String, required: true },
        imageUrl: { type: String, default: null },
        provider: { type: String, default: "gemini" },
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

aiChatSchema.index({ user: 1, updatedAt: -1 });

const AiChat = mongoose.model("AiChat", aiChatSchema);
module.exports = AiChat;
