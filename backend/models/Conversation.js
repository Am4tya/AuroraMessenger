const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema(
  {
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    lastMessage: { type: mongoose.Schema.Types.ObjectId, ref: "Message" },
    unreadCount: { type: Number, default: 0 },
    // Group chat fields
    isGroup: { type: Boolean, default: false },
    groupName: { type: String, trim: true },
    groupAvatar: { type: String },
    groupDescription: { type: String, default: "" },
    admins: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Per-user chat organization preferences
    pinnedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    mutedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    archivedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Disappearing messages duration in seconds (0 = Off, 86400 = 24h, 604800 = 7d)
    disappearingDuration: { type: Number, default: 0 },
    // End-to-End Encrypted Group Key Envelopes (AES-256-GCM group key wrapped per member via ECDH+HKDF)
    groupKeyVersion: { type: Number, default: 1 },
    encryptedGroupKeys: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        encryptedKey: { type: String },
        iv: { type: String },
        salt: { type: String },
        senderPublicKey: { type: String },
        keyVersion: { type: Number, default: 1 },
      },
    ],
  },
  { timestamps: true },
);

conversationSchema.index({ participants: 1, updatedAt: -1 });

const Conversation = mongoose.model("Conversation", conversationSchema);
module.exports = Conversation;
