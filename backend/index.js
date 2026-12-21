const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");
const dotenv = require("dotenv");
const http = require("http");
const connectDb = require("./config/dbConnect");
const authRoute = require("./routes/authRoute");
const chatRoute = require("./routes/chatRoute");
const statusRoute = require("./routes/statusRoute");
const aiRoute = require("./routes/aiRoute");
const initializeSocket = require("./services/socketService");
const { corsOriginValidator } = require("./utils/corsConfig");

dotenv.config();

const PORT = process.env.PORT || 8000;
const app = express();

// Trust proxy headers for accurate session IP addresses & secure cookies
app.set("trust proxy", 1);

// Lightweight security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const corsOption = {
  origin: corsOriginValidator,
  credentials: true,
};

app.use(cors(corsOption));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(cookieParser());

// Database connection
connectDb();

// Create HTTP & Socket.IO server
const server = http.createServer(app);
const io = initializeSocket(server);

// Attach Socket.IO instance to request before routes
app.use((req, res, next) => {
  req.io = io;
  req.socketUserMap = io.socketUserMap;
  next();
});

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "Aurora Messenger API" });
});

// Routes
app.use("/api/auth", authRoute);
app.use("/api/chats", chatRoute);
app.use("/api/status", statusRoute);
app.use("/api/ai", aiRoute);

server.listen(PORT, () => {
  console.log(`Aurora server running on port ${PORT}`);
});
