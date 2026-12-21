const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Message = require("../models/Message");
const Conversation = require("../models/Conversation");
const handleVideoCallEvent = require("./video-call-events");
const { corsOriginValidator } = require("../utils/corsConfig");

// Map to store primary live socket per user -> userId (string) -> socketId (kept compatible with controllers)
const onlineUsers = new Map();

// Authoritative multi-tab / multi-device socket registry -> userId (string) -> Set<socketId>
const userSockets = new Map();

// Map to track typing status -> userId -> [conversation]: boolean
const typingUsers = new Map();

const extractUserIdFromCookieHeader = (cookieHeader = "") => {
  if (!cookieHeader || !process.env.JWT_SECRET) return null;
  try {
    const match = cookieHeader
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("auth_token="));
    if (!match) return null;
    const rawToken = decodeURIComponent(match.slice("auth_token=".length));
    const decoded = jwt.verify(rawToken, process.env.JWT_SECRET);
    return decoded?.userId ? String(decoded.userId) : null;
  } catch {
    return null;
  }
};

const initializeSocket = (server) => {
  const io = new Server(server, {
    cors: {
      origin: corsOriginValidator,
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    },
    pingTimeout: 60000, // DISCONNECT inactive users or sockets after 60s
    pingInterval: 25000,
  });

  // Helper: return all currently connected live socket IDs for a given userId
  const getLiveUserSocketIds = (targetUserId) => {
    if (!targetUserId) return [];
    const uid = String(targetUserId);
    const liveIds = new Set();

    const tracked = userSockets.get(uid);
    if (tracked) {
      for (const sid of Array.from(tracked)) {
        const sock = io.sockets.sockets.get(sid);
        if (sock && sock.connected) {
          liveIds.add(sid);
        } else {
          tracked.delete(sid);
        }
      }
      if (tracked.size === 0) {
        userSockets.delete(uid);
      }
    }

    // Also include any live sockets present in the user's personal Socket.IO room
    const roomSockets = io.sockets.adapter.rooms.get(uid);
    if (roomSockets) {
      for (const sid of roomSockets) {
        const sock = io.sockets.sockets.get(sid);
        if (sock && sock.connected) {
          liveIds.add(sid);
        }
      }
    }

    // Keep legacy onlineUsers map synced with a guaranteed-live socket
    const result = Array.from(liveIds);
    if (result.length > 0) {
      if (!liveIds.has(onlineUsers.get(uid))) {
        onlineUsers.set(uid, result[result.length - 1]);
      }
    } else {
      onlineUsers.delete(uid);
    }

    return result;
  };

  // Helper: emit an event to every live tab/device of a user
  const emitToUser = (targetUserId, eventName, payload, excludeSocketId = null) => {
    const liveIds = getLiveUserSocketIds(targetUserId);
    let delivered = 0;
    for (const sid of liveIds) {
      if (excludeSocketId && sid === excludeSocketId) continue;
      io.to(sid).emit(eventName, payload);
      delivered += 1;
    }
    return delivered;
  };

  // Attach helpers onto io so call handlers & controllers can use them
  io.socketUserMap = onlineUsers;
  io.userSocketsMap = userSockets;
  io.getLiveUserSocketIds = getLiveUserSocketIds;
  io.emitToUser = emitToUser;

  // when a new socket connection is established
  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);
    let userId = null;

    const registerUserOnline = async (connectingUserId) => {
      if (!connectingUserId) return;
      try {
        const normalizedId = String(connectingUserId);
        userId = normalizedId;
        socket.userId = normalizedId;

        if (!userSockets.has(normalizedId)) {
          userSockets.set(normalizedId, new Set());
        }
        userSockets.get(normalizedId).add(socket.id);
        onlineUsers.set(normalizedId, socket.id);
        socket.join(normalizedId); // join a personal room for direct emits

        // update user status in db and respect privacy settings
        const userDoc = await User.findByIdAndUpdate(
          normalizedId,
          {
            isOnline: true,
            lastSeen: new Date(),
          },
          { returnDocument: "after" },
        ).select("privacySettings");

        const showOnline = userDoc?.privacySettings?.showOnlineStatus !== false;

        // notify all users only if online status is enabled
        io.emit("user_status", { userId: normalizedId, isOnline: showOnline });
      } catch (error) {
        console.error("Error handling user connection", error);
      }
    };

    // Auto-register immediately from handshake auth or auth_token cookie (prevents race conditions!)
    const handshakeUserId =
      socket.handshake?.auth?.userId ||
      extractUserIdFromCookieHeader(socket.handshake?.headers?.cookie);
    if (handshakeUserId) {
      registerUserOnline(handshakeUserId);
    }

    // Explicit client registration (idempotent; keeps compatibility & supports user switches)
    socket.on("user_connected", async (connectingUserId) => {
      await registerUserOnline(connectingUserId);
    });

    // Return online status of requested user
    socket.on("get_user_status", async (requestedUserId, callback) => {
      if (typeof callback !== "function") return;
      const uid = String(requestedUserId || "");
      const socketOnline = getLiveUserSocketIds(uid).length > 0;
      try {
        const userDoc = await User.findById(uid)
          .select("privacySettings lastSeen")
          .lean();
        const allowOnline = userDoc?.privacySettings?.showOnlineStatus !== false;
        const allowLastSeen = userDoc?.privacySettings?.showLastSeen !== false;
        const isOnline = socketOnline && allowOnline;
        callback({
          userId: uid,
          isOnline,
          lastSeen: allowLastSeen
            ? isOnline
              ? new Date()
              : userDoc?.lastSeen || null
            : null,
        });
      } catch {
        callback({
          userId: uid,
          isOnline: socketOnline,
          lastSeen: socketOnline ? new Date() : null,
        });
      }
    });

    // forward message to receiver if online
    socket.on("send_message", async (message) => {
      try {
        const receiverId = message?.receiver?._id || message?.receiver;
        if (receiverId) {
          emitToUser(receiverId, "receive_message", message);
        }
      } catch (error) {
        console.log("Error sending message", error);
        socket.emit("message_error", { error: "Failed to send message" });
      }
    });

    // update messages as read and notify sender (scoped to authenticated recipient)
    socket.on("message_read", async ({ messageIds, senderId }) => {
      if (!userId || !Array.isArray(messageIds) || messageIds.length === 0) {
        return;
      }
      try {
        await Message.updateMany(
          { _id: { $in: messageIds }, receiver: userId },
          { $set: { messageStatus: "read" } },
        );

        if (senderId) {
          messageIds.forEach((messageId) => {
            emitToUser(senderId, "message_status_update", {
              messageId,
              messageStatus: "read",
            });
          });
        }
      } catch (error) {
        console.error("Error updating message read status", error);
      }
    });

    // handle typing or voice-recording start event and auto-stop (supports 1-on-1 and group chats)
    socket.on(
      "typing_start",
      async ({ conversationId, receiverId, activity = "typing" }) => {
        if (!userId || !conversationId) return;

        if (!typingUsers.has(userId)) typingUsers.set(userId, {});

        const userTyping = typingUsers.get(userId);
        userTyping[conversationId] = true;

        const emitToTargets = async (isTyping) => {
          if (receiverId) {
            socket.to(String(receiverId)).emit("user_typing", {
              userId,
              conversationId,
              isTyping,
              activity: isTyping ? activity : null,
            });
            return;
          }
          try {
            const conv = await Conversation.findById(conversationId)
              .select("participants")
              .lean();
            if (!conv) return;
            conv.participants.forEach((p) => {
              const pId = p.toString();
              if (pId !== userId.toString()) {
                socket.to(pId).emit("user_typing", {
                  userId,
                  conversationId,
                  isTyping,
                  activity: isTyping ? activity : null,
                });
              }
            });
          } catch {
            // ignore
          }
        };

        // clear any existing timeout
        if (userTyping[`${conversationId}_timeout`]) {
          clearTimeout(userTyping[`${conversationId}_timeout`]);
        }

        // auto-stop after 3s for typing, 15s for voice recording
        const timeoutDuration = activity === "recording" ? 15000 : 3000;
        userTyping[`${conversationId}_timeout`] = setTimeout(() => {
          userTyping[conversationId] = false;
          emitToTargets(false);
        }, timeoutDuration);

        emitToTargets(true);
      },
    );

    socket.on("typing_stop", async ({ conversationId, receiverId }) => {
      if (!userId || !conversationId) return;

      if (typingUsers.has(userId)) {
        const userTyping = typingUsers.get(userId);
        userTyping[conversationId] = false;

        if (userTyping[`${conversationId}_timeout`]) {
          clearTimeout(userTyping[`${conversationId}_timeout`]);
          delete userTyping[`${conversationId}_timeout`];
        }
      }

      if (receiverId) {
        socket.to(String(receiverId)).emit("user_typing", {
          userId,
          conversationId,
          isTyping: false,
          activity: null,
        });
      } else {
        try {
          const conv = await Conversation.findById(conversationId)
            .select("participants")
            .lean();
          conv?.participants?.forEach((p) => {
            const pId = p.toString();
            if (pId !== userId.toString()) {
              socket.to(pId).emit("user_typing", {
                userId,
                conversationId,
                isTyping: false,
                activity: null,
              });
            }
          });
        } catch {
          // ignore
        }
      }
    });

    // Add or update reaction on message
    socket.on(
      "add_reaction",
      async ({ messageId, emoji, userId: payloadUserId, reactionUserId }) => {
        try {
          const reactorId = reactionUserId || payloadUserId || userId;
          if (!reactorId) return;

          const message = await Message.findById(messageId);
          if (!message) return;

          const exitingIndex = message.reactions.findIndex(
            (r) => r.user?.toString() === reactorId.toString(),
          );

          if (exitingIndex > -1) {
            const exiting = message.reactions[exitingIndex];
            if (exiting.emoji === emoji) {
              message.reactions.splice(exitingIndex, 1);
            } else {
              message.reactions[exitingIndex].emoji = emoji;
            }
          } else {
            message.reactions.push({ user: reactorId, emoji });
          }
          await message.save();

          const populatedMessage = await Message.findById(message?._id)
            .populate("sender", "username profilePicture")
            .populate("receiver", "username profilePicture")
            .populate("reactions.user", "username");

          const reactionUpdated = {
            messageId,
            reactions: populatedMessage.reactions,
          };

          const conv = await Conversation.findById(
            populatedMessage.conversation,
          )
            .select("participants")
            .lean();

          if (conv?.participants?.length) {
            conv.participants.forEach((p) => {
              emitToUser(p.toString(), "reaction_update", reactionUpdated);
            });
          } else {
            emitToUser(
              populatedMessage.sender._id.toString(),
              "reaction_update",
              reactionUpdated,
            );
            if (populatedMessage.receiver?._id) {
              emitToUser(
                populatedMessage.receiver._id.toString(),
                "reaction_update",
                reactionUpdated,
              );
            }
          }
        } catch (error) {
          console.log("Error handling reaction", error);
        }
      },
    );

    // handle video & group call events
    handleVideoCallEvent(socket, io, onlineUsers);

    // handle disconnection and mark user offline ONLY when their last live socket closes
    const handleDisconnected = async () => {
      const uid = userId || socket.userId;
      if (!uid) return;
      try {
        const tracked = userSockets.get(uid);
        if (tracked) {
          tracked.delete(socket.id);
          if (tracked.size === 0) {
            userSockets.delete(uid);
          }
        }
        socket.leave(uid);

        // Check if this user STILL has any other live tabs/devices connected
        const remainingSockets = getLiveUserSocketIds(uid);
        if (remainingSockets.length > 0) {
          onlineUsers.set(uid, remainingSockets[remainingSockets.length - 1]);
          return;
        }

        onlineUsers.delete(uid);

        // clear all typing timeouts
        if (typingUsers.has(uid)) {
          const userTyping = typingUsers.get(uid);
          Object.keys(userTyping).forEach((key) => {
            if (key.endsWith("_timeout")) clearTimeout(userTyping[key]);
          });
          typingUsers.delete(uid);
        }

        const lastSeen = new Date();
        await User.findByIdAndUpdate(uid, {
          isOnline: false,
          lastSeen,
        });

        io.emit("user_status", {
          userId: uid,
          isOnline: false,
          lastSeen,
        });

        console.log(`user ${uid} disconnected`);
      } catch (error) {
        console.error("Error handling disconnection", error);
      }
    };

    // disconnect event
    socket.on("disconnect", handleDisconnected);
  });

  return io;
};

module.exports = initializeSocket;
