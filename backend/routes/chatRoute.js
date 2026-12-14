const express = require("express");
const chatController = require("../controllers/chatController");
const authMiddleware = require("../middleware/authMiddleware");
const { multerMiddleware } = require("../config/CloudinaryConfig");

const router = express.Router();

// Messaging routes
router.post(
  "/send-message",
  authMiddleware,
  multerMiddleware,
  chatController.sendMessage,
);
router.get("/conversations", authMiddleware, chatController.getConversation);
router.get(
  "/conversations/:conversationId/messages",
  authMiddleware,
  chatController.getMessages,
);

// Group Chat routes
router.post(
  "/groups",
  authMiddleware,
  multerMiddleware,
  chatController.createGroup,
);
router.put(
  "/groups/:conversationId",
  authMiddleware,
  multerMiddleware,
  chatController.updateGroup,
);
router.put(
  "/groups/:conversationId/keys",
  authMiddleware,
  chatController.saveGroupKeys,
);

// Conversation preferences (Pin / Mute / Archive) & Disappearing timer
router.put(
  "/conversations/:conversationId/preferences",
  authMiddleware,
  chatController.updateConversationPreferences,
);
router.put(
  "/conversations/:conversationId/disappearing",
  authMiddleware,
  chatController.updateDisappearingTimer,
);
router.delete(
  "/conversations/:conversationId",
  authMiddleware,
  chatController.deleteConversation,
);

// Call History, WebRTC ICE/TURN Servers, Translation & Rich Link Previews
router.get("/calls", authMiddleware, chatController.getCallHistory);
router.get("/ice-servers", authMiddleware, chatController.getIceServers);
router.post("/translate", authMiddleware, chatController.translateMessage);
router.post("/link-preview", authMiddleware, chatController.getLinkPreview);

// Message actions (Read, Starred, Pin, Forward, Edit, Poll Vote, Event RSVP, Delete)
router.get(
  "/messages/starred",
  authMiddleware,
  chatController.getStarredMessages,
);
router.put("/messages/read", authMiddleware, chatController.markAsRead);
router.put("/messages/:messageId", authMiddleware, chatController.editMessage);
router.put(
  "/messages/:messageId/pin",
  authMiddleware,
  chatController.togglePinMessage,
);
router.put(
  "/messages/:messageId/star",
  authMiddleware,
  chatController.toggleStarMessage,
);
router.post(
  "/messages/:messageId/forward",
  authMiddleware,
  chatController.forwardMessage,
);
router.post(
  "/messages/:messageId/vote",
  authMiddleware,
  chatController.votePoll,
);
router.post(
  "/messages/:messageId/rsvp",
  authMiddleware,
  chatController.rsvpEvent,
);
router.post(
  "/messages/:messageId/view-once",
  authMiddleware,
  chatController.markViewOnceOpened,
);
router.delete(
  "/messages/:messageId",
  authMiddleware,
  chatController.deleteMessage,
);

module.exports = router;
