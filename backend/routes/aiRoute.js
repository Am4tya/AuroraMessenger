const express = require("express");
const aiController = require("../controllers/aiController");
const authMiddleware = require("../middleware/authMiddleware");
const { multerMiddleware } = require("../config/CloudinaryConfig");

const router = express.Router();

router.get("/chats", authMiddleware, aiController.getAiChats);
router.get("/chats/:chatId", authMiddleware, aiController.getAiChatById);
router.delete("/chats/:chatId", authMiddleware, aiController.deleteAiChat);
router.post("/chat", authMiddleware, multerMiddleware, aiController.sendAiMessage);
router.post("/assist", authMiddleware, aiController.assistChatDraft);

module.exports = router;
