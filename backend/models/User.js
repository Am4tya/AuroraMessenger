const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    phoneNumber: { type: String, unique: true, sparse: true },
    phoneSuffix: { type: String, unique: false },
    username: { type: String, trim: true },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      unique: true,
      sparse: true,
      validate: {
        validator: function (value) {
          if (!value) return true;
          return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
        },
        message: (props) => `${props.value} is not a valid email address!`,
      },
    },
    passwordHash: { type: String, select: false },
    emailOtp: { type: String },
    emailOtpExpiry: { type: Date },
    profilePicture: { type: String },
    gender: {
      type: String,
      enum: ["male", "female", "other"],
      default: "male",
    },
    about: { type: String, default: "Hey there! I am using Aurora." },
    lastSeen: { type: Date },
    isOnline: { type: Boolean, default: false },
    isVerified: { type: Boolean, default: false },
    agreed: { type: Boolean, default: false },
    friends: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    blockedUsers: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    privacySettings: {
      showOnlineStatus: { type: Boolean, default: true },
      showLastSeen: { type: Boolean, default: true },
      readReceipts: { type: Boolean, default: true },
      typingIndicator: { type: Boolean, default: true },
    },
    friendRequests: [
      {
        from: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    sentFriendRequests: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // End-to-End Encryption (ECDH P-256 public key JWK + SHA-256 fingerprint + Zero-Knowledge PBKDF2 Key Vault)
    publicKey: { type: String, default: null },
    keyFingerprint: { type: String, default: null },
    encryptedKeyBackup: {
      ciphertext: { type: String, default: null },
      iv: { type: String, default: null },
      salt: { type: String, default: null },
      iterations: { type: Number, default: 310000 },
      updatedAt: { type: Date, default: null },
    },
    // Session & Security management
    tokenVersion: { type: Number, default: 0 },
    loginSessions: [
      {
        sessionId: { type: String },
        device: { type: String, default: "Desktop" },
        browser: { type: String, default: "Browser" },
        os: { type: String, default: "Unknown OS" },
        ipAddress: { type: String, default: "Local" },
        loggedInAt: { type: Date, default: Date.now },
        lastActiveAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema);
module.exports = User;
