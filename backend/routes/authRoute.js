const express = require("express");
const authController = require("../controllers/authController");
const authMiddleware = require("../middleware/authMiddleware");
const { multerMiddleware } = require("../config/CloudinaryConfig");

const router = express.Router();

// Public auth routes
router.post("/signup", multerMiddleware, authController.signUp);
router.post("/login", authController.loginWithPassword);
router.post("/forgot-password", authController.requestPasswordReset);
router.post("/verify-reset-otp", authController.verifyResetOtp);
router.post("/reset-password", authController.resetPasswordWithOtp);
router.post("/send-otp", authController.sendOtp);
router.post("/verify-otp", authController.verifyOtp);
router.get("/logout", authController.logout);

// Protected routes
router.put(
  "/update-profile",
  authMiddleware,
  multerMiddleware,
  authController.updateProfile,
);
router.get("/check-auth", authMiddleware, authController.checkAuthenticated);
router.get("/users", authMiddleware, authController.getAllUsers);

// Settings, privacy, block & account management routes
router.put(
  "/privacy-settings",
  authMiddleware,
  authController.updatePrivacySettings,
);
router.put("/change-password", authMiddleware, authController.changePassword);
router.get("/blocked", authMiddleware, authController.getBlockedUsers);
router.post("/block/:targetUserId", authMiddleware, authController.blockUser);
router.delete(
  "/block/:targetUserId",
  authMiddleware,
  authController.unblockUser,
);
router.delete("/account", authMiddleware, authController.deleteAccount);

// End-to-End Encryption & Active Session Security routes
router.put("/public-key", authMiddleware, authController.savePublicKey);
router.get("/key-backup", authMiddleware, authController.getKeyBackup);
router.put("/key-backup", authMiddleware, authController.saveKeyBackup);
router.get("/sessions", authMiddleware, authController.getSessions);
router.delete(
  "/sessions/:sessionId",
  authMiddleware,
  authController.revokeSession,
);
router.post("/logout-all", authMiddleware, authController.logoutAllDevices);

// Friends & user discovery routes
router.get("/search", authMiddleware, authController.searchUsers);
router.get("/friends", authMiddleware, authController.getFriendsOverview);
router.post(
  "/friends/request/:targetUserId",
  authMiddleware,
  authController.sendFriendRequest,
);
router.post(
  "/friends/accept/:requesterId",
  authMiddleware,
  authController.acceptFriendRequest,
);
router.post(
  "/friends/decline/:targetUserId",
  authMiddleware,
  authController.declineFriendRequest,
);
router.delete("/friends/:friendId", authMiddleware, authController.removeFriend);

module.exports = router;
