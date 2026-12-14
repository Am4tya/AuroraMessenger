const { Server } = require("socket.io");
const User = require("../models/User");
const Message = require("../models/Message");
const Conversation = require("../models/Conversation");
const handleVideoCallEvent = require("./video-call-events");

// Map to store online users -> userId, socketId
const onlineUsers = new Map();

// Map to track typing status -> userId -> [conversation]: boolean
const typingUsers = new Map();

const initializeSocket = (server) => {
  const io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URL || "http://localhost:3000",
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    },
    pingTimeout: 60000, // DISCONNECT inactive users or sockets after 60s
  });

  // when a new socket connection is established
  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);
    let userId = null;

    //handle user connection and mark them online in db

    socket.on("user_connected", async (connectingUserId) => {
      try {
        userId = connectingUserId;
        socket.userId = userId;
        onlineUsers.set(userId, socket.id);
        socket.join(userId); // join a personal room for direct emits

        // update user status in db and respect privacy settings
        const userDoc = await User.findByIdAndUpdate(
          userId,
          {
            isOnline: true,
            lastSeen: new Date(),
          },
          { returnDocument: "after" },
        ).select("privacySettings");

        const showOnline = userDoc?.privacySettings?.showOnlineStatus !== false;

        // notify all users only if online status is enabled
        io.emit("user_status", { userId, isOnline: showOnline });
      } catch (error) {
        console.error("Error handling user connection", error);
      }
    });

    // Return online status of requested user

    socket.on("get_user_status", async (requestedUserId, callback) => {
      const socketOnline = onlineUsers.has(requestedUserId);
      try {
        const userDoc = await User.findById(requestedUserId)
          .select("privacySettings lastSeen")
          .lean();
        const allowOnline = userDoc?.privacySettings?.showOnlineStatus !== false;
        const allowLastSeen = userDoc?.privacySettings?.showLastSeen !== false;
        const isOnline = socketOnline && allowOnline;
        callback({
          userId: requestedUserId,
          isOnline,
          lastSeen: allowLastSeen
            ? isOnline
              ? new Date()
              : userDoc?.lastSeen || null
            : null,
        });
      } catch {
        callback({
          userId: requestedUserId,
          isOnline: socketOnline,
          lastSeen: socketOnline ? new Date() : null,
        });
      }
    });

    // forward message to receiver if online

    socket.on("send_message", async (message) => {
      try {
        const receiverSocketId = onlineUsers.get(message.receiver?._id);
        if (receiverSocketId) {
          io.to(receiverSocketId).emit("receive_message", message);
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

        const senderSocketId = onlineUsers.get(senderId);
        if (senderSocketId) {
          messageIds.forEach((messageId) => {
            io.to(senderSocketId).emit("message_status_update", {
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
            socket.to(receiverId).emit("user_typing", {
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
        socket.to(receiverId).emit("user_typing", {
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

    //Add or update reaction on message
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
              //remove same reaction
              message.reactions.splice(exitingIndex, 1);
            } else {
              //chnage emoji
              message.reactions[exitingIndex].emoji = emoji;
            }
          } else {
            //add new reaction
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
              const pSock = onlineUsers.get(p.toString());
              if (pSock) io.to(pSock).emit("reaction_update", reactionUpdated);
            });
          } else {
            const senderSocket = onlineUsers.get(
              populatedMessage.sender._id.toString(),
            );
            const receiverSocket = onlineUsers.get(
              populatedMessage.receiver?._id?.toString(),
            );
            if (senderSocket)
              io.to(senderSocket).emit("reaction_update", reactionUpdated);
            if (receiverSocket && receiverSocket !== senderSocket)
              io.to(receiverSocket).emit("reaction_update", reactionUpdated);
          }
        } catch (error) {
          console.log("Error handling reaction", error);
        }
      },
    );

    // handle video call events
    handleVideoCallEvent(socket, io, onlineUsers)

    // handle disconnection and mark user offline
    const handleDiconnected = async () => {
      if (!userId) return;
      try {
        // Only mark user offline if this disconnecting socket is still their active socket
        if (onlineUsers.get(userId) !== socket.id) {
          socket.leave(userId);
          return;
        }

        onlineUsers.delete(userId);

        //clear all typing timesouts
        if (typingUsers.has(userId)) {
          const userTyping = typingUsers.get(userId);
          Object.keys(userTyping).forEach((key) => {
            if (key.endsWith("_timeout")) clearTimeout(userTyping[key]);
          });

          typingUsers.delete(userId);
        }
        await User.findByIdAndUpdate(userId, {
          isOnline: false,
          lastSeen: new Date(),
        });

        io.emit("user_status", {
          userId,
          isOnline: false,
          lastSeen: new Date(),
        });

        socket.leave(userId);
        console.log(`user ${userId} disconnected`);
      } catch (error) {
        console.error("Error handling disconnection", error);
      }
    };

    // disconnect event
    socket.on("disconnect", handleDiconnected);
  });

  // attach the online user map to the socket server for external user
  io.socketUserMap = onlineUsers;

  return io;
};

module.exports = initializeSocket;