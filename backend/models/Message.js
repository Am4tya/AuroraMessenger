const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
      default: null,
    },
    content: { type: String },
    imageOrVideoUrl: { type: String },
    fileName: { type: String },
    fileSize: { type: Number },
    mimeType: { type: String },
    contentType: {
      type: String,
      enum: [
        "image",
        "video",
        "text",
        "document",
        "audio",
        "poll",
        "event",
        "contact",
        "sticker",
        "call",
        "system",
      ],
    },
    callLog: {
      callType: { type: String, enum: ["audio", "video"] },
      status: {
        type: String,
        enum: ["completed", "missed", "rejected", "cancelled"],
      },
      duration: { type: Number, default: 0 },
    },
    poll: {
      question: { type: String },
      options: [
        {
          text: { type: String },
          votes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
        },
      ],
    },
    event: {
      title: { type: String },
      dateTime: { type: String },
      location: { type: String },
      description: { type: String },
      attendees: [
        {
          user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
          status: { type: String, enum: ["going", "maybe"] },
        },
      ],
    },
    sharedContact: {
      userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      username: { type: String },
      profilePicture: { type: String },
      email: { type: String },
      phoneNumber: { type: String },
      phoneSuffix: { type: String },
      about: { type: String },
    },
    sticker: {
      emoji: { type: String },
      label: { type: String },
      gradient: { type: String },
    },
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    isEdited: { type: Boolean, default: false },
    isPinned: { type: Boolean, default: false },
    isForwarded: { type: Boolean, default: false },
    isViewOnce: { type: Boolean, default: false },
    viewedOnceBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    viewedOnceAt: { type: Date, default: null },
    isEncrypted: { type: Boolean, default: false },
    encryptionMeta: {
      version: { type: Number, default: 1 },
      algorithm: { type: String },
      iv: { type: String },
      salt: { type: String },
      wrappedKey: { type: String },
      keyIv: { type: String },
      aad: { type: String },
      senderPublicKey: { type: String },
      receiverPublicKey: { type: String },
      isGroup: { type: Boolean, default: false },
      groupKeyVersion: { type: Number },
      // Client-side encrypted media attachment metadata (Cloudinary only stores .aenc ciphertext)
      isMediaEncrypted: { type: Boolean, default: false },
      fileIv: { type: String },
      fileSalt: { type: String },
      wrappedFileKey: { type: String },
      fileKeyIv: { type: String },
      originalMimeType: { type: String },
      originalFileName: { type: String },
    },
    starredBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    expiresAt: { type: Date, default: null },
    reactions: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        emoji: { type: String },
      },
    ],
    messageStatus: { type: String, default: "send" },
  },
  { timestamps: true },
);

// Indexes for expiring disappearing messages and fast conversation/calls/starred lookups
messageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });
messageSchema.index({ conversation: 1, createdAt: 1 });
messageSchema.index({ contentType: 1, sender: 1, receiver: 1, createdAt: -1 });
messageSchema.index({ starredBy: 1, createdAt: -1 });

const Message = mongoose.model("Message", messageSchema);
module.exports = Message;
