const express = require("express");
const statusController = require("../controllers/statusController");
const authMiddleware = require("../middleware/authMiddleware");
const { multerMiddleware } = require("../config/CloudinaryConfig");

const router = express.Router();

// Protected status routes
router.post("/", authMiddleware, multerMiddleware, statusController.createStatus);
router.get("/", authMiddleware, statusController.getStatuses);
router.put("/:statusId/view", authMiddleware, statusController.viewStatus);
router.post("/:statusId/react", authMiddleware, statusController.reactToStatus);
router.delete("/:statusId", authMiddleware, statusController.deleteStatus);

module.exports = router;
