const Conversation = require("../models/Conversation");
const Message = require("../models/Message");

// Track active calls in memory so every call is logged cleanly once
const activeCalls = new Map();
// Track active group call rooms: conversationId -> { callId, conversationId, groupName, groupAvatar, callType, hostId, startedAt, memberIds, participants: Map<userId, info> }
const activeGroupCalls = new Map();

const logGroupCallSystemMessage = async ({
  io,
  onlineUsers,
  conversationId,
  actorId,
  text,
  memberIds = [],
}) => {
  try {
    if (!conversationId || !actorId || !text) return;
    const sysMsg = new Message({
      conversation: conversationId,
      sender: actorId,
      receiver: null,
      content: text,
      contentType: "system",
      isEncrypted: false,
      messageStatus: "read",
    });
    await sysMsg.save();

    await Conversation.findByIdAndUpdate(conversationId, {
      $set: { lastMessage: sysMsg._id },
    });

    const populated = await Message.findById(sysMsg._id)
      .populate("sender", "username profilePicture")
      .lean();

    const sentSockets = new Set();
    memberIds.forEach((mId) => {
      const sockId = onlineUsers.get(String(mId));
      if (sockId && !sentSockets.has(sockId)) {
        sentSockets.add(sockId);
        io.to(sockId).emit("receive_message", populated);
      }
    });
  } catch (err) {
    console.warn("Could not log group call system message:", err.message);
  }
};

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

  // =========================================================================
  // GROUP VOICE & VIDEO CALLING (N-Way WebRTC Mesh via Socket.IO + STUN/TURN)
  // =========================================================================

  const broadcastGroupCallStatus = (room, eventName, payload, excludeUserId = null) => {
    const sentSockets = new Set();
    (room.memberIds || []).forEach((mId) => {
      const idStr = String(mId);
      if (excludeUserId && idStr === String(excludeUserId)) return;
      const sockId = onlineUsers.get(idStr);
      if (sockId && !sentSockets.has(sockId)) {
        sentSockets.add(sockId);
        io.to(sockId).emit(eventName, payload);
      }
    });
  };

  const removeParticipantFromGroupCall = async (conversationId, leavingUserId) => {
    const convKey = String(conversationId);
    const room = activeGroupCalls.get(convKey);
    if (!room) return;

    const userKey = String(leavingUserId);
    if (!room.participants.has(userKey)) return;
    room.participants.delete(userKey);

    // Notify remaining call participants so they close the peer connection
    room.participants.forEach((peer) => {
      const sockId = onlineUsers.get(String(peer.userId));
      if (sockId) {
        io.to(sockId).emit("group_call_peer_left", {
          conversationId: convKey,
          callId: room.callId,
          userId: userKey,
          participantCount: room.participants.size,
        });
      }
    });

    if (room.participants.size === 0) {
      activeGroupCalls.delete(convKey);
      const duration = Math.max(1, Math.round((Date.now() - room.startedAt) / 1000));
      const label = room.callType === "audio" ? "voice" : "video";

      broadcastGroupCallStatus(room, "group_call_ended", {
        conversationId: convKey,
        callId: room.callId,
      });

      await logGroupCallSystemMessage({
        io,
        onlineUsers,
        conversationId: convKey,
        actorId: room.hostId,
        text: `Group ${label} call ended · ${formatCallDuration(duration)}`,
        memberIds: room.memberIds,
      });
    } else {
      // Update ongoing call badge count for all group members
      broadcastGroupCallStatus(room, "group_call_updated", {
        conversationId: convKey,
        callId: room.callId,
        callType: room.callType,
        groupName: room.groupName,
        groupAvatar: room.groupAvatar,
        participantCount: room.participants.size,
      });
    }
  };

  // Query if a group currently has an ongoing call
  socket.on("get_ongoing_group_call", ({ conversationId }, callback) => {
    if (typeof callback !== "function") return;
    const room = activeGroupCalls.get(String(conversationId || ""));
    if (!room) {
      callback({ active: false });
      return;
    }
    callback({
      active: true,
      conversationId: room.conversationId,
      callId: room.callId,
      callType: room.callType,
      groupName: room.groupName,
      groupAvatar: room.groupAvatar,
      participantCount: room.participants.size,
    });
  });

  // Start (or join if already live) a group voice/video call
  socket.on("group_call_start", async ({ conversationId, callType = "video", userInfo }) => {
    const starterId = socket.userId;
    if (!starterId || !conversationId) return;

    try {
      const convKey = String(conversationId);
      const group = await Conversation.findById(convKey)
        .select("isGroup groupName groupAvatar participants")
        .lean();
      if (!group || !group.isGroup) return;

      const memberIds = (group.participants || []).map((p) => String(p));
      if (!memberIds.includes(String(starterId))) return;

      const starterEntry = {
        userId: String(starterId),
        username: userInfo?.username || "Member",
        profilePicture: userInfo?.profilePicture || "",
      };

      // If a call is already active on this group, seamlessly join it instead
      let room = activeGroupCalls.get(convKey);
      if (room) {
        const existingPeers = Array.from(room.participants.values()).filter(
          (p) => p.userId !== String(starterId),
        );
        room.participants.set(String(starterId), starterEntry);
        room.memberIds = memberIds;

        socket.emit("group_call_joined", {
          conversationId: convKey,
          callId: room.callId,
          callType: room.callType,
          groupName: room.groupName,
          groupAvatar: room.groupAvatar,
          hostId: room.hostId,
          peers: existingPeers,
        });

        existingPeers.forEach((peer) => {
          const sockId = onlineUsers.get(peer.userId);
          if (sockId) {
            io.to(sockId).emit("group_call_peer_joined", {
              conversationId: convKey,
              callId: room.callId,
              peer: starterEntry,
              participantCount: room.participants.size,
            });
          }
        });

        broadcastGroupCallStatus(room, "group_call_updated", {
          conversationId: convKey,
          callId: room.callId,
          callType: room.callType,
          groupName: room.groupName,
          groupAvatar: room.groupAvatar,
          participantCount: room.participants.size,
        });
        return;
      }

      const callId = `grp-${convKey}-${Date.now()}`;
      room = {
        callId,
        conversationId: convKey,
        groupName: group.groupName || "Group Call",
        groupAvatar: group.groupAvatar || "",
        callType: callType === "audio" ? "audio" : "video",
        hostId: String(starterId),
        startedAt: Date.now(),
        memberIds,
        participants: new Map([[String(starterId), starterEntry]]),
      };
      activeGroupCalls.set(convKey, room);

      socket.emit("group_call_joined", {
        conversationId: convKey,
        callId,
        callType: room.callType,
        groupName: room.groupName,
        groupAvatar: room.groupAvatar,
        hostId: room.hostId,
        peers: [],
      });

      // Ring all other online group members
      broadcastGroupCallStatus(
        room,
        "incoming_group_call",
        {
          conversationId: convKey,
          callId,
          callType: room.callType,
          groupName: room.groupName,
          groupAvatar: room.groupAvatar,
          callerId: String(starterId),
          callerName: starterEntry.username,
          callerAvatar: starterEntry.profilePicture,
          participantCount: room.participants.size,
        },
        starterId,
      );

      // Log start pill in group timeline
      await logGroupCallSystemMessage({
        io,
        onlineUsers,
        conversationId: convKey,
        actorId: starterId,
        text: `${starterEntry.username} started a group ${
          room.callType === "audio" ? "voice" : "video"
        } call`,
        memberIds,
      });
    } catch (error) {
      console.error("Group call start error:", error);
    }
  });

  // Join an existing group call
  socket.on("group_call_join", ({ conversationId, userInfo }) => {
    const joinerId = socket.userId;
    if (!joinerId || !conversationId) return;

    const convKey = String(conversationId);
    const room = activeGroupCalls.get(convKey);
    if (!room) {
      socket.emit("group_call_ended", { conversationId: convKey });
      return;
    }

    const joinerEntry = {
      userId: String(joinerId),
      username: userInfo?.username || "Member",
      profilePicture: userInfo?.profilePicture || "",
    };

    const existingPeers = Array.from(room.participants.values()).filter(
      (p) => p.userId !== String(joinerId),
    );
    room.participants.set(String(joinerId), joinerEntry);

    socket.emit("group_call_joined", {
      conversationId: convKey,
      callId: room.callId,
      callType: room.callType,
      groupName: room.groupName,
      groupAvatar: room.groupAvatar,
      hostId: room.hostId,
      peers: existingPeers,
    });

    existingPeers.forEach((peer) => {
      const sockId = onlineUsers.get(peer.userId);
      if (sockId) {
        io.to(sockId).emit("group_call_peer_joined", {
          conversationId: convKey,
          callId: room.callId,
          peer: joinerEntry,
          participantCount: room.participants.size,
        });
      }
    });

    broadcastGroupCallStatus(room, "group_call_updated", {
      conversationId: convKey,
      callId: room.callId,
      callType: room.callType,
      groupName: room.groupName,
      groupAvatar: room.groupAvatar,
      participantCount: room.participants.size,
    });
  });

  // Leave a group call
  socket.on("group_call_leave", async ({ conversationId }) => {
    if (!socket.userId || !conversationId) return;
    await removeParticipantFromGroupCall(conversationId, socket.userId);
  });

  // N-Way Group WebRTC Signaling Relay
  socket.on("group_webrtc_offer", ({ conversationId, targetUserId, offer, senderInfo }) => {
    if (!socket.userId || !targetUserId || !offer) return;
    const targetSocketId = onlineUsers.get(String(targetUserId));
    if (targetSocketId) {
      io.to(targetSocketId).emit("group_webrtc_offer", {
        conversationId: String(conversationId),
        fromUserId: String(socket.userId),
        senderInfo,
        offer,
      });
    }
  });

  socket.on("group_webrtc_answer", ({ conversationId, targetUserId, answer }) => {
    if (!socket.userId || !targetUserId || !answer) return;
    const targetSocketId = onlineUsers.get(String(targetUserId));
    if (targetSocketId) {
      io.to(targetSocketId).emit("group_webrtc_answer", {
        conversationId: String(conversationId),
        fromUserId: String(socket.userId),
        answer,
      });
    }
  });

  socket.on("group_webrtc_ice_candidate", ({ conversationId, targetUserId, candidate }) => {
    if (!socket.userId || !targetUserId || !candidate) return;
    const targetSocketId = onlineUsers.get(String(targetUserId));
    if (targetSocketId) {
      io.to(targetSocketId).emit("group_webrtc_ice_candidate", {
        conversationId: String(conversationId),
        fromUserId: String(socket.userId),
        candidate,
      });
    }
  });

  // Clean up any active 1-on-1 or group call if a participant disconnects mid-call
  socket.on("disconnect", async () => {
    const disconnectedUserId = socket.userId;
    if (!disconnectedUserId) return;

    // 1. Leave any active group calls
    for (const [convKey, room] of activeGroupCalls.entries()) {
      if (room.participants.has(String(disconnectedUserId))) {
        await removeParticipantFromGroupCall(convKey, disconnectedUserId);
      }
    }

    // 2. End any active 1-on-1 calls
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
