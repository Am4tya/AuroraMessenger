const Conversation = require("../models/Conversation");
const Message = require("../models/Message");

// Track active calls in memory so every call is logged cleanly once
const activeCalls = new Map();

const formatCallDuration = (seconds = 0) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
};

const logCallMessage = async ({
  io,
  onlineUsers,
  callerId,
  receiverId,
  callType = "video",
  status = "missed",
  duration = 0,
}) => {
  try {
    if (!callerId || !receiverId) return;

    const participants = [callerId.toString(), receiverId.toString()].sort();
    let conversation = await Conversation.findOne({
      isGroup: { $ne: true },
      participants: { $all: participants, $size: 2 },
    });

    if (!conversation) {
      conversation = new Conversation({ participants, isGroup: false });
      await conversation.save();
    }

    const typeLabel = callType === "audio" ? "Voice call" : "Video call";
    let summary = typeLabel;
    if (status === "completed") {
      summary = `${typeLabel} · ${formatCallDuration(duration)}`;
    } else if (status === "rejected") {
      summary = `Declined ${typeLabel.toLowerCase()}`;
    } else {
      summary = `Missed ${typeLabel.toLowerCase()}`;
    }

    const message = new Message({
      conversation: conversation._id,
      sender: callerId,
      receiver: receiverId,
      content: summary,
      contentType: "call",
      callLog: {
        callType: callType === "audio" ? "audio" : "video",
        status,
        duration,
      },
      messageStatus: onlineUsers.has(receiverId.toString())
        ? "delivered"
        : "send",
    });

    await message.save();

    conversation.lastMessage = message._id;
    if (status === "missed") {
      conversation.unreadCount = (conversation.unreadCount || 0) + 1;
    }
    await conversation.save();

    const populatedMessage = await Message.findById(message._id)
      .populate("sender", "username profilePicture")
      .populate("receiver", "username profilePicture");

    const callerSocketId = onlineUsers.get(callerId.toString());
    const receiverSocketId = onlineUsers.get(receiverId.toString());

    if (callerSocketId) {
      io.to(callerSocketId).emit("receive_message", populatedMessage);
    }
    if (receiverSocketId && receiverSocketId !== callerSocketId) {
      io.to(receiverSocketId).emit("receive_message", populatedMessage);
    }
  } catch (error) {
    console.error("Failed to log call history message:", error);
  }
};

const handleVideoCallEvent = (socket, io, onlineUsers) => {
  // Initiate voice or video call
  socket.on(
    "initiate_call",
    async ({
      callId: incomingCallId,
      callerId,
      receiverId,
      callType,
      callerInfo,
    }) => {
      const callId =
        incomingCallId || `${callerId}-${receiverId}-${Date.now()}`;
      const receiverSocketId = onlineUsers.get(receiverId);

      if (receiverSocketId) {
        activeCalls.set(callId, {
          callerId,
          receiverId,
          callType: callType || "video",
          startedAt: Date.now(),
          connectedAt: null,
          logged: false,
        });

        io.to(receiverSocketId).emit("incoming_call", {
          callerId,
          callerName: callerInfo.username,
          callerAvatar: callerInfo.profilePicture,
          callId,
          callType,
        });
      } else {
        console.log(`server: Receiver ${receiverId} is offline`);
        socket.emit("call_failed", { reason: "user is offline" });

        // Still save missed call log in the chat thread
        await logCallMessage({
          io,
          onlineUsers,
          callerId,
          receiverId,
          callType: callType || "video",
          status: "missed",
          duration: 0,
        });
      }
    },
  );

  // Accept call
  socket.on("accept_call", ({ callerId, callId, receiverInfo }) => {
    const call = activeCalls.get(callId);
    if (call && !call.connectedAt) {
      call.connectedAt = Date.now();
    }

    const callerSocketId = onlineUsers.get(callerId);

    if (callerSocketId) {
      io.to(callerSocketId).emit("call_accepted", {
        callerName: receiverInfo.username,
        callerAvatar: receiverInfo.profilePicture,
        callId,
      });
    } else {
      console.log(`server: Caller ${callerId} not found`);
    }
  });

  // Reject call
  socket.on("reject_call", async ({ callerId, callId }) => {
    const call = activeCalls.get(callId);
    if (call && !call.logged) {
      call.logged = true;
      activeCalls.delete(callId);
      await logCallMessage({
        io,
        onlineUsers,
        callerId: call.callerId,
        receiverId: call.receiverId,
        callType: call.callType,
        status: "rejected",
        duration: 0,
      });
    }

    const callerSocketId = onlineUsers.get(callerId);

    if (callerSocketId) {
      io.to(callerSocketId).emit("call_rejected", { callId });
    }
  });

  // End call
  socket.on("end_call", async ({ callId, participantId }) => {
    const call = activeCalls.get(callId);
    if (call && !call.logged) {
      call.logged = true;
      activeCalls.delete(callId);

      const wasConnected = Boolean(call.connectedAt);
      const duration = wasConnected
        ? Math.max(1, Math.round((Date.now() - call.connectedAt) / 1000))
        : 0;

      await logCallMessage({
        io,
        onlineUsers,
        callerId: call.callerId,
        receiverId: call.receiverId,
        callType: call.callType,
        status: wasConnected ? "completed" : "missed",
        duration,
      });
    }

    const participantSocketId = onlineUsers.get(participantId);

    if (participantSocketId) {
      io.to(participantSocketId).emit("call_ended", { callId });
    }
  });

  // WebRTC signaling events
  socket.on("webrtc_offer", ({ offer, receiverId, callId }) => {
    const receiverSocketId = onlineUsers.get(receiverId);

    if (receiverSocketId) {
      io.to(receiverSocketId).emit("webrtc_offer", {
        offer,
        senderId: socket.userId,
        callId,
      });
    } else {
      console.log(`server: Receiver ${receiverId} not found for the offer`);
    }
  });

  socket.on("webrtc_answer", ({ answer, receiverId, callId }) => {
    const receiverSocketId = onlineUsers.get(receiverId);

    if (receiverSocketId) {
      io.to(receiverSocketId).emit("webrtc_answer", {
        answer,
        senderId: socket.userId,
        callId,
      });
    } else {
      console.log(`server: Receiver ${receiverId} not found for the answer`);
    }
  });

  socket.on("webrtc_ice_candidate", ({ candidate, receiverId, callId }) => {
    const receiverSocketId = onlineUsers.get(receiverId);

    if (receiverSocketId) {
      io.to(receiverSocketId).emit("webrtc_ice_candidate", {
        candidate,
        senderId: socket.userId,
        callId,
      });
    } else {
      console.log(
        `server: Receiver ${receiverId} not found for the ICE candidate`,
      );
    }
  });

  // Clean up any active call if a participant disconnects mid-call
  socket.on("disconnect", async () => {
    const disconnectedUserId = socket.userId;
    if (!disconnectedUserId) return;

    for (const [callId, call] of activeCalls.entries()) {
      const isCaller = String(call.callerId) === String(disconnectedUserId);
      const isReceiver = String(call.receiverId) === String(disconnectedUserId);
      if (!isCaller && !isReceiver) continue;

      if (!call.logged) {
        call.logged = true;
        activeCalls.delete(callId);

        const wasConnected = Boolean(call.connectedAt);
        const duration = wasConnected
          ? Math.max(1, Math.round((Date.now() - call.connectedAt) / 1000))
          : 0;

        await logCallMessage({
          io,
          onlineUsers,
          callerId: call.callerId,
          receiverId: call.receiverId,
          callType: call.callType,
          status: wasConnected ? "completed" : "missed",
          duration,
        });

        const otherPartyId = isCaller ? call.receiverId : call.callerId;
        const otherSocketId = onlineUsers.get(String(otherPartyId));
        if (otherSocketId) {
          io.to(otherSocketId).emit("call_ended", { callId });
        }
      }
    }
  });
};

module.exports = handleVideoCallEvent;
