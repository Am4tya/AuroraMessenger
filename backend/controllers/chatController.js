const { uploadFileToCloudinary } = require("../config/CloudinaryConfig");
const twilio = require("twilio");
const Conversation = require("../models/Conversation");
const response = require("../utils/responseHandler");
const Message = require("../models/Message");
const User = require("../models/User");

const safeParseJson = (val) => {
  if (!val) return null;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
};

const emitToConversationParticipants = (
  req,
  conversation,
  eventName,
  payload,
  excludeUserId = null,
) => {
  if (!req.io || !req.socketUserMap || !conversation?.participants) return;
  const sentSockets = new Set();
  conversation.participants.forEach((p) => {
    const pId = (p?._id || p).toString();
    if (excludeUserId && pId === excludeUserId.toString()) return;
    const sockId = req.socketUserMap.get(pId);
    if (sockId && !sentSockets.has(sockId)) {
      sentSockets.add(sockId);
      req.io.to(sockId).emit(eventName, payload);
    }
  });
};

// Persist and broadcast a centered chat timeline system notice (e.g. member added/removed, disappearing timer)
const createAndEmitSystemMessage = async (
  req,
  conversation,
  actorUserId,
  text,
) => {
  if (!conversation?._id || !actorUserId || !text) return null;
  try {
    const sysMsg = new Message({
      conversation: conversation._id,
      sender: actorUserId,
      receiver: null,
      content: text,
      contentType: "system",
      isEncrypted: false,
      messageStatus: "read",
    });
    await sysMsg.save();

    await Conversation.findByIdAndUpdate(conversation._id, {
      $set: { lastMessage: sysMsg._id },
    });

    const populated = await Message.findById(sysMsg._id)
      .populate("sender", "username profilePicture")
      .lean();

    emitToConversationParticipants(req, conversation, "receive_message", populated);
    return populated;
  } catch (err) {
    console.warn("Could not create system message:", err.message);
    return null;
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const senderId = req.user.userId;
    const {
      receiverId,
      conversationId: requestedConversationId,
      content,
      messageStatus,
      replyTo,
      contentType: requestedType,
      poll: rawPoll,
      event: rawEvent,
      sharedContact: rawContact,
      sticker: rawSticker,
      isViewOnce: rawIsViewOnce,
      isEncrypted: rawIsEncrypted,
      encryptionMeta: rawEncryptionMeta,
    } = req.body;
    const file = req.file;

    let conversation = null;

    if (requestedConversationId) {
      conversation = await Conversation.findById(requestedConversationId);
      if (!conversation) {
        return response(res, 404, "Conversation not found");
      }
      if (
        !conversation.participants.some(
          (p) => p.toString() === senderId.toString(),
        )
      ) {
        return response(res, 403, "You are not a member of this conversation");
      }
    } else {
      // 1-on-1 message: enforce block list in both directions
      const [senderDoc, receiverDoc] = await Promise.all([
        User.findById(senderId).select("blockedUsers").lean(),
        User.findById(receiverId).select("blockedUsers").lean(),
      ]);

      const senderBlockedReceiver = senderDoc?.blockedUsers?.some(
        (id) => id.toString() === receiverId.toString(),
      );
      const receiverBlockedSender = receiverDoc?.blockedUsers?.some(
        (id) => id.toString() === senderId.toString(),
      );

      if (senderBlockedReceiver) {
        return response(
          res,
          403,
          "You blocked this contact. Unblock them in Settings to send messages.",
        );
      }
      if (receiverBlockedSender) {
        return response(res, 403, "Unable to send message to this user.");
      }

      const participants = [senderId, receiverId].sort();
      conversation = await Conversation.findOne({
        isGroup: { $ne: true },
        participants: { $all: participants, $size: 2 },
      });

      if (!conversation) {
        conversation = new Conversation({ participants, isGroup: false });
        await conversation.save();
      }
    }

    let imageOrVideoUrl = null;
    let contentType = null;
    let fileName = null;
    let fileSize = null;
    let mimeType = null;
    let pollData = null;
    let eventData = null;
    let sharedContactData = null;
    let stickerData = null;
    let finalContent = content;

    const isEncrypted =
      rawIsEncrypted === true || rawIsEncrypted === "true";
    const parsedEncryptionMeta = isEncrypted
      ? safeParseJson(rawEncryptionMeta)
      : undefined;

    if (file) {
      const uploadFile = await uploadFileToCloudinary(file);
      if (!uploadFile?.secure_url) {
        return response(res, 400, "Failed to upload media");
      }
      imageOrVideoUrl = uploadFile.secure_url;

      // For client-side AES-256-GCM encrypted media (.aenc), preserve logical contentType & original metadata
      if (isEncrypted && parsedEncryptionMeta?.isMediaEncrypted) {
        fileName = parsedEncryptionMeta.originalFileName || file.originalname;
        fileSize = file.size;
        mimeType = parsedEncryptionMeta.originalMimeType || file.mimetype;
        const allowedMediaTypes = ["image", "video", "audio", "document"];
        contentType = allowedMediaTypes.includes(requestedType)
          ? requestedType
          : mimeType.startsWith("image")
            ? "image"
            : mimeType.startsWith("video")
              ? "video"
              : mimeType.startsWith("audio")
                ? "audio"
                : "document";
      } else {
        fileName = file.originalname;
        fileSize = file.size;
        mimeType = file.mimetype;

        if (file.mimetype.startsWith("image")) {
          contentType = "image";
        } else if (file.mimetype.startsWith("video")) {
          contentType = "video";
        } else if (file.mimetype.startsWith("audio")) {
          contentType = "audio";
        } else {
          contentType = "document";
        }
      }
    } else if (requestedType === "poll") {
      const parsed = safeParseJson(rawPoll);
      if (
        !parsed?.question?.trim() ||
        !Array.isArray(parsed.options) ||
        parsed.options.length < 2
      ) {
        return response(
          res,
          400,
          "Poll requires a question and at least 2 options",
        );
      }
      contentType = "poll";
      pollData = {
        question: parsed.question.trim(),
        options: parsed.options
          .map((opt) => (typeof opt === "string" ? opt : opt?.text || ""))
          .filter((t) => t.trim())
          .map((t) => ({ text: t.trim(), votes: [] })),
      };
      finalContent = `Poll: ${pollData.question}`;
    } else if (requestedType === "event") {
      const parsed = safeParseJson(rawEvent);
      if (!parsed?.title?.trim() || !parsed?.dateTime) {
        return response(res, 400, "Event requires a title and date/time");
      }
      contentType = "event";
      eventData = {
        title: parsed.title.trim(),
        dateTime: parsed.dateTime,
        location: parsed.location?.trim() || "",
        description: parsed.description?.trim() || "",
        attendees: [{ user: senderId, status: "going" }],
      };
      finalContent = `Event: ${eventData.title}`;
    } else if (requestedType === "contact") {
      const parsed = safeParseJson(rawContact);
      if (!parsed?.username) {
        return response(res, 400, "Contact details are required");
      }
      contentType = "contact";
      sharedContactData = {
        userId: parsed.userId || parsed._id,
        username: parsed.username,
        profilePicture: parsed.profilePicture,
        email: parsed.email,
        phoneNumber: parsed.phoneNumber,
        phoneSuffix: parsed.phoneSuffix,
        about: parsed.about,
      };
      finalContent = `Contact: ${sharedContactData.username}`;
    } else if (requestedType === "sticker") {
      const parsed = safeParseJson(rawSticker);
      if (!parsed?.emoji) {
        return response(res, 400, "Sticker data is required");
      }
      contentType = "sticker";
      stickerData = {
        emoji: parsed.emoji,
        label: parsed.label || "",
        gradient: parsed.gradient || "from-indigo-500 to-violet-500",
      };
      finalContent = parsed.label || parsed.emoji;
    } else if (content?.trim()) {
      contentType = "text";
    } else {
      return response(res, 400, "Message content is required");
    }

    // Apply disappearing message timer if enabled on this conversation
    const expiresAt =
      conversation.disappearingDuration > 0
        ? new Date(Date.now() + conversation.disappearingDuration * 1000)
        : null;

    const isViewOnce =
      (rawIsViewOnce === true || rawIsViewOnce === "true") &&
      ["image", "video"].includes(contentType);

    const message = new Message({
      conversation: conversation._id,
      sender: senderId,
      receiver: conversation.isGroup ? null : receiverId || null,
      content: finalContent,
      contentType,
      imageOrVideoUrl,
      fileName,
      fileSize,
      mimeType,
      poll: pollData || undefined,
      event: eventData || undefined,
      sharedContact: sharedContactData || undefined,
      sticker: stickerData || undefined,
      replyTo: replyTo || null,
      isViewOnce,
      isEncrypted,
      encryptionMeta: parsedEncryptionMeta || undefined,
      expiresAt,
      messageStatus: messageStatus || "send",
    });

    await message.save();

    conversation.lastMessage = message._id;
    conversation.unreadCount += 1;
    await conversation.save();

    const populatedMessage = await Message.findById(message._id)
      .populate("sender", "username profilePicture")
      .populate("receiver", "username profilePicture")
      .populate({
        path: "replyTo",
        select: "content contentType imageOrVideoUrl sender",
        populate: { path: "sender", select: "username" },
      });

    // Broadcast to all other participants in the conversation (1-on-1 or Group)
    emitToConversationParticipants(
      req,
      conversation,
      "receive_message",
      populatedMessage,
      senderId,
    );

    if (!conversation.isGroup && receiverId && req.socketUserMap?.get(receiverId)) {
      message.messageStatus = "delivered";
      await message.save();
    }

    return response(res, 201, "Message sent successfully", populatedMessage);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Create a Group Chat
exports.createGroup = async (req, res) => {
  const creatorId = req.user.userId;
  try {
    const { groupName, groupDescription, memberIds: rawMembers } = req.body;
    const parsedMembers = safeParseJson(rawMembers) || [];

    if (!groupName || !groupName.trim()) {
      return response(res, 400, "Group name is required");
    }

    const participantSet = new Set([
      creatorId.toString(),
      ...(Array.isArray(parsedMembers) ? parsedMembers.map(String) : []),
    ]);

    if (participantSet.size < 2) {
      return response(
        res,
        400,
        "Select at least 1 other member to create a group",
      );
    }

    let groupAvatar = `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(
      groupName.trim(),
    )}&backgroundColor=6366f1,8b5cf6,14b8a6`;

    if (req.file) {
      const uploadResult = await uploadFileToCloudinary(req.file);
      if (uploadResult?.secure_url) {
        groupAvatar = uploadResult.secure_url;
      }
    }

    const group = new Conversation({
      isGroup: true,
      groupName: groupName.trim(),
      groupDescription: groupDescription?.trim() || "Aurora Group Chat",
      groupAvatar,
      participants: Array.from(participantSet),
      admins: [creatorId],
    });

    await group.save();

    const populatedGroup = await Conversation.findById(group._id)
      .populate(
        "participants",
        "username profilePicture isOnline lastSeen about publicKey keyFingerprint",
      )
      .populate("admins", "username profilePicture")
      .lean();

    emitToConversationParticipants(
      req,
      populatedGroup,
      "group_updated",
      populatedGroup,
    );

    return response(res, 201, "Group created successfully", populatedGroup);
  } catch (error) {
    console.error("Create group error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Update group info, add/remove members, or leave group
exports.updateGroup = async (req, res) => {
  const userId = req.user.userId;
  const { conversationId } = req.params;
  const { action, groupName, groupDescription, memberId, memberIds } = req.body;

  try {
    const group = await Conversation.findById(conversationId);
    if (!group || !group.isGroup) {
      return response(res, 404, "Group not found");
    }

    const isMember = group.participants.some(
      (p) => p.toString() === userId.toString(),
    );
    if (!isMember) {
      return response(res, 403, "You are not a member of this group");
    }

    const isAdmin = group.admins.some(
      (a) => a.toString() === userId.toString(),
    );

    const actorUser = await User.findById(userId).select("username").lean();
    const actorName = actorUser?.username || "Someone";
    const systemNotices = [];

    if (action === "leave") {
      group.participants = group.participants.filter(
        (p) => p.toString() !== userId.toString(),
      );
      group.admins = group.admins.filter(
        (a) => a.toString() !== userId.toString(),
      );
      if (group.admins.length === 0 && group.participants.length > 0) {
        group.admins.push(group.participants[0]);
      }
      await group.save();
      systemNotices.push(`${actorName} left the group`);
    } else if (action === "add_members") {
      if (!isAdmin) return response(res, 403, "Only group admins can add members");
      const toAdd = Array.isArray(memberIds)
        ? memberIds
        : memberId
          ? [memberId]
          : [];
      const existingBefore = new Set(group.participants.map((p) => p.toString()));
      const newlyAddedIds = toAdd
        .map(String)
        .filter((id) => id && !existingBefore.has(id));
      newlyAddedIds.forEach((id) => group.participants.addToSet(id));
      await group.save();

      if (newlyAddedIds.length > 0) {
        const addedUsers = await User.find({ _id: { $in: newlyAddedIds } })
          .select("username")
          .lean();
        const names = addedUsers.map((u) => u.username).filter(Boolean);
        if (names.length === 1) {
          systemNotices.push(`${actorName} added ${names[0]} to the group`);
        } else if (names.length === 2) {
          systemNotices.push(
            `${actorName} added ${names[0]} and ${names[1]} to the group`,
          );
        } else if (names.length > 2) {
          systemNotices.push(
            `${actorName} added ${names[0]} and ${names.length - 1} others to the group`,
          );
        } else {
          systemNotices.push(`${actorName} added new members to the group`);
        }
      }
    } else if (action === "remove_member") {
      if (!isAdmin)
        return response(res, 403, "Only group admins can remove members");
      const removedUser = await User.findById(memberId)
        .select("username")
        .lean();
      group.participants = group.participants.filter(
        (p) => p.toString() !== String(memberId),
      );
      group.admins = group.admins.filter(
        (a) => a.toString() !== String(memberId),
      );
      await group.save();
      systemNotices.push(
        `${actorName} removed ${removedUser?.username || "a member"} from the group`,
      );
    } else {
      if (!isAdmin)
        return response(res, 403, "Only group admins can edit group details");
      const prevName = group.groupName;
      if (groupName?.trim() && groupName.trim() !== prevName) {
        group.groupName = groupName.trim();
        systemNotices.push(
          `${actorName} changed the group name to "${group.groupName}"`,
        );
      }
      if (groupDescription !== undefined) {
        group.groupDescription = groupDescription.trim();
      }
      if (req.file) {
        const uploadResult = await uploadFileToCloudinary(req.file);
        if (uploadResult?.secure_url) {
          group.groupAvatar = uploadResult.secure_url;
          systemNotices.push(`${actorName} updated the group photo`);
        }
      }
      await group.save();
    }

    const populatedGroup = await Conversation.findById(group._id)
      .populate(
        "participants",
        "username profilePicture isOnline lastSeen about publicKey keyFingerprint",
      )
      .populate("admins", "username profilePicture")
      .lean();

    emitToConversationParticipants(
      req,
      populatedGroup,
      "group_updated",
      populatedGroup,
    );

    for (const notice of systemNotices) {
      await createAndEmitSystemMessage(req, populatedGroup, userId, notice);
    }

    return response(res, 200, "Group updated successfully", populatedGroup);
  } catch (error) {
    console.error("Update group error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Store or merge ECDH+HKDF wrapped AES-256-GCM group key envelopes
exports.saveGroupKeys = async (req, res) => {
  const userId = req.user.userId;
  const { conversationId } = req.params;
  const { encryptedGroupKeys, keyVersion } = req.body;

  try {
    const group = await Conversation.findById(conversationId);
    if (!group || !group.isGroup) {
      return response(res, 404, "Group not found");
    }

    const isMember = group.participants.some(
      (p) => p.toString() === userId.toString(),
    );
    if (!isMember) {
      return response(res, 403, "Only group members can manage group keys");
    }

    if (!Array.isArray(encryptedGroupKeys) || encryptedGroupKeys.length === 0) {
      return response(res, 400, "Encrypted group key envelopes are required");
    }

    const targetVersion = Number(keyVersion) || group.groupKeyVersion || 1;
    const existingMap = new Map();
    (group.encryptedGroupKeys || []).forEach((entry) => {
      existingMap.set(
        `${entry.user.toString()}:${entry.keyVersion || 1}`,
        entry,
      );
    });

    encryptedGroupKeys.forEach((env) => {
      if (env?.user && env?.encryptedKey && env?.iv && env?.senderPublicKey) {
        const ver = Number(env.keyVersion) || targetVersion;
        existingMap.set(`${env.user.toString()}:${ver}`, {
          user: env.user,
          encryptedKey: env.encryptedKey,
          iv: env.iv,
          salt: env.salt || "",
          senderPublicKey: env.senderPublicKey,
          keyVersion: ver,
        });
      }
    });

    group.encryptedGroupKeys = Array.from(existingMap.values());
    if (targetVersion > (group.groupKeyVersion || 1)) {
      group.groupKeyVersion = targetVersion;
    }
    await group.save();

    const populatedGroup = await Conversation.findById(group._id)
      .populate(
        "participants",
        "username profilePicture isOnline lastSeen about publicKey keyFingerprint",
      )
      .populate("admins", "username profilePicture")
      .lean();

    emitToConversationParticipants(
      req,
      populatedGroup,
      "group_updated",
      populatedGroup,
    );

    return response(res, 200, "Group E2EE keys synced", populatedGroup);
  } catch (error) {
    console.error("Save group keys error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Pin / Mute / Archive a conversation for the current user
exports.updateConversationPreferences = async (req, res) => {
  const userId = req.user.userId;
  const { conversationId } = req.params;
  const { pin, mute, archive } = req.body;

  try {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return response(res, 404, "Conversation not found");
    }

    const toggleInArray = (arr, shouldInclude) => {
      const exists = arr.some((id) => id.toString() === userId.toString());
      if (shouldInclude && !exists) arr.push(userId);
      if (!shouldInclude && exists) {
        return arr.filter((id) => id.toString() !== userId.toString());
      }
      return arr;
    };

    if (typeof pin === "boolean") {
      conversation.pinnedBy = toggleInArray(conversation.pinnedBy, pin);
    }
    if (typeof mute === "boolean") {
      conversation.mutedBy = toggleInArray(conversation.mutedBy, mute);
    }
    if (typeof archive === "boolean") {
      conversation.archivedBy = toggleInArray(conversation.archivedBy, archive);
    }

    await conversation.save();
    return response(res, 200, "Chat preferences updated", conversation);
  } catch (error) {
    console.error("Conversation preferences error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Set disappearing messages timer on a conversation
exports.updateDisappearingTimer = async (req, res) => {
  const userId = req.user.userId;
  const { conversationId } = req.params;
  const { duration } = req.body; // 0 | 86400 | 604800

  try {
    const allowed = [0, 86400, 604800];
    const parsedDuration = Number(duration);
    if (!allowed.includes(parsedDuration)) {
      return response(res, 400, "Invalid disappearing timer duration");
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return response(res, 404, "Conversation not found");
    }
    if (
      !conversation.participants.some((p) => p.toString() === userId.toString())
    ) {
      return response(res, 403, "Not authorized");
    }

    conversation.disappearingDuration = parsedDuration;
    await conversation.save();

    emitToConversationParticipants(req, conversation, "disappearing_updated", {
      conversationId: conversation._id,
      disappearingDuration: parsedDuration,
    });

    const actorUser = await User.findById(userId).select("username").lean();
    const actorName = actorUser?.username || "Someone";
    const disappearingText =
      parsedDuration === 86400
        ? `${actorName} turned on disappearing messages (24 hours)`
        : parsedDuration === 604800
          ? `${actorName} turned on disappearing messages (7 days)`
          : `${actorName} turned off disappearing messages`;

    await createAndEmitSystemMessage(req, conversation, userId, disappearingText);

    return response(res, 200, "Disappearing messages timer updated", {
      conversationId: conversation._id,
      disappearingDuration: parsedDuration,
    });
  } catch (error) {
    console.error("Disappearing timer error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Pin or Unpin a message inside its conversation
exports.togglePinMessage = async (req, res) => {
  const { messageId } = req.params;
  const userId = req.user.userId;

  try {
    const message = await Message.findById(messageId);
    if (!message) {
      return response(res, 404, "Message not found");
    }

    const conversation = await Conversation.findById(message.conversation);
    if (
      !conversation ||
      !conversation.participants.some((p) => p.toString() === userId.toString())
    ) {
      return response(res, 403, "Not authorized");
    }

    message.isPinned = !message.isPinned;
    await message.save();

    const payload = {
      messageId: message._id,
      conversationId: message.conversation,
      isPinned: message.isPinned,
    };

    emitToConversationParticipants(req, conversation, "message_pinned", payload);

    return response(
      res,
      200,
      message.isPinned ? "Message pinned" : "Message unpinned",
      payload,
    );
  } catch (error) {
    console.error("Pin message error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Star or Unstar (bookmark) a message for the current user
exports.toggleStarMessage = async (req, res) => {
  const { messageId } = req.params;
  const userId = req.user.userId;

  try {
    const message = await Message.findById(messageId);
    if (!message) {
      return response(res, 404, "Message not found");
    }

    const alreadyStarred = message.starredBy.some(
      (id) => id.toString() === userId.toString(),
    );

    if (alreadyStarred) {
      message.starredBy = message.starredBy.filter(
        (id) => id.toString() !== userId.toString(),
      );
    } else {
      message.starredBy.push(userId);
    }

    await message.save();
    return response(
      res,
      200,
      alreadyStarred ? "Removed from starred" : "Message starred",
      {
        messageId: message._id,
        starredBy: message.starredBy,
        isStarred: !alreadyStarred,
      },
    );
  } catch (error) {
    console.error("Star message error:", error);
    return response(res, 500, "Internal server error");
  }
};

// WebRTC STUN + Ephemeral TURN ICE Server Provider (Custom TURN -> Twilio NTS -> Google STUN fallback)
const FALLBACK_STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];
let cachedTwilioIce = null; // { iceServers, expiresAt }

const getCustomTurnServers = () => {
  const rawUrls = (process.env.TURN_URLS || process.env.TURN_URL || "").trim();
  if (!rawUrls) return [];
  const urls = rawUrls
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  if (urls.length === 0) return [];
  const entry = { urls: urls.length === 1 ? urls[0] : urls };
  if (process.env.TURN_USERNAME) entry.username = process.env.TURN_USERNAME.trim();
  if (process.env.TURN_CREDENTIAL) {
    entry.credential = process.env.TURN_CREDENTIAL.trim();
  }
  return [entry];
};

exports.getIceServers = async (req, res) => {
  try {
    // 1. Custom TURN server from env (Coturn, Metered, Cloudflare TURN, etc.)
    const customTurn = getCustomTurnServers();
    if (customTurn.length > 0) {
      return response(res, 200, "WebRTC ICE servers retrieved", {
        iceServers: [...FALLBACK_STUN_SERVERS, ...customTurn],
        hasTurn: true,
        provider: "custom-turn",
        ttl: 3600,
      });
    }

    // 2. Twilio Network Traversal Service (ephemeral time-limited TURN credentials)
    const sid = (process.env.TWILLO_ACCOUNT_SID || "").trim();
    const token = (process.env.TWILLO_AUTH_TOKEN || "").trim();
    if (sid && token) {
      const now = Date.now();
      if (cachedTwilioIce && cachedTwilioIce.expiresAt > now) {
        return response(res, 200, "WebRTC ICE servers retrieved (cached)", {
          iceServers: cachedTwilioIce.iceServers,
          hasTurn: true,
          provider: "twilio-nts",
          ttl: Math.max(60, Math.round((cachedTwilioIce.expiresAt - now) / 1000)),
        });
      }

      try {
        const client = twilio(sid, token);
        const twilioToken = await client.tokens.create({ ttl: 3600 });
        const twilioServers = (twilioToken.iceServers || []).map((srv) => {
          const normalized = { urls: srv.urls || srv.url };
          if (srv.username) normalized.username = srv.username;
          if (srv.credential) normalized.credential = srv.credential;
          return normalized;
        });

        const hasTurn = twilioServers.some((s) =>
          String(Array.isArray(s.urls) ? s.urls.join(",") : s.urls)
            .toLowerCase()
            .includes("turn:"),
        );

        const combined = [...FALLBACK_STUN_SERVERS, ...twilioServers];
        // Cache for 45 minutes (safely below the 60-minute Twilio TTL)
        cachedTwilioIce = {
          iceServers: combined,
          expiresAt: now + 45 * 60 * 1000,
        };

        return response(res, 200, "WebRTC ICE servers retrieved", {
          iceServers: combined,
          hasTurn,
          provider: "twilio-nts",
          ttl: 3600,
        });
      } catch (twilioErr) {
        console.warn("Twilio NTS TURN fetch failed, falling back to STUN:", twilioErr.message);
      }
    }

    // 3. Graceful STUN fallback if no TURN credentials are available
    return response(res, 200, "WebRTC STUN fallback servers retrieved", {
      iceServers: FALLBACK_STUN_SERVERS,
      hasTurn: false,
      provider: "stun-only",
      ttl: 3600,
    });
  } catch (error) {
    console.error("Get ICE servers error:", error);
    return response(res, 200, "WebRTC STUN fallback servers retrieved", {
      iceServers: FALLBACK_STUN_SERVERS,
      hasTurn: false,
      provider: "stun-only",
      ttl: 3600,
    });
  }
};

// Get all call history entries for the current user
exports.getCallHistory = async (req, res) => {
  const userId = req.user.userId;
  try {
    const calls = await Message.find({
      contentType: "call",
      $or: [{ sender: userId }, { receiver: userId }],
    })
      .populate(
        "sender",
        "username profilePicture isOnline lastSeen email phoneNumber phoneSuffix about",
      )
      .populate(
        "receiver",
        "username profilePicture isOnline lastSeen email phoneNumber phoneSuffix about",
      )
      .sort({ createdAt: -1 })
      .limit(150)
      .lean();

    const formatted = calls.map((call) => {
      const isOutgoing = String(call.sender?._id || call.sender) === String(userId);
      const peer = isOutgoing ? call.receiver : call.sender;
      return {
        _id: call._id,
        conversation: call.conversation,
        direction: isOutgoing ? "outgoing" : "incoming",
        callType: call.callLog?.callType || "video",
        status: call.callLog?.status || "missed",
        duration: call.callLog?.duration || 0,
        createdAt: call.createdAt,
        peer: peer || null,
      };
    });

    return response(res, 200, "Call history retrieved", formatted);
  } catch (error) {
    console.error("Get call history error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Get all starred messages for current user
exports.getStarredMessages = async (req, res) => {
  const userId = req.user.userId;
  try {
    const starred = await Message.find({
      starredBy: userId,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    })
      .populate("sender", "username profilePicture")
      .populate("receiver", "username profilePicture")
      .populate("conversation", "isGroup groupName groupAvatar")
      .sort({ createdAt: -1 })
      .limit(100);

    return response(res, 200, "Starred messages retrieved", starred);
  } catch (error) {
    console.error("Get starred messages error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Forward a message to one or more targets (users or group conversations)
exports.forwardMessage = async (req, res) => {
  const senderId = req.user.userId;
  const { messageId } = req.params;
  const { targets, forwardedContent } = req.body; // [{ type: "user" | "group", id: "..." }]

  try {
    if (!Array.isArray(targets) || targets.length === 0) {
      return response(res, 400, "Select at least one recipient to forward to");
    }

    const original = await Message.findById(messageId).lean();
    if (!original) {
      return response(res, 404, "Original message not found");
    }

    const createdMessages = [];

    for (const target of targets) {
      let conversation = null;
      let receiverId = null;

      if (target.type === "group") {
        conversation = await Conversation.findById(target.id);
        if (
          !conversation ||
          !conversation.participants.some(
            (p) => p.toString() === senderId.toString(),
          )
        ) {
          continue;
        }
      } else {
        receiverId = target.id;
        const participants = [senderId.toString(), receiverId.toString()].sort();
        conversation = await Conversation.findOne({
          isGroup: { $ne: true },
          participants: { $all: participants, $size: 2 },
        });
        if (!conversation) {
          conversation = new Conversation({ participants, isGroup: false });
          await conversation.save();
        }
      }

      const expiresAt =
        conversation.disappearingDuration > 0
          ? new Date(Date.now() + conversation.disappearingDuration * 1000)
          : null;

      const forwarded = new Message({
        conversation: conversation._id,
        sender: senderId,
        receiver: conversation.isGroup ? null : receiverId,
        content:
          typeof forwardedContent === "string" && forwardedContent.trim()
            ? forwardedContent.trim()
            : original.content,
        contentType: original.contentType,
        imageOrVideoUrl: original.imageOrVideoUrl,
        fileName: original.fileName,
        fileSize: original.fileSize,
        mimeType: original.mimeType,
        sharedContact: original.sharedContact,
        sticker: original.sticker,
        isForwarded: true,
        isEncrypted: false,
        expiresAt,
        messageStatus: "send",
      });

      await forwarded.save();
      conversation.lastMessage = forwarded._id;
      conversation.unreadCount += 1;
      await conversation.save();

      const populated = await Message.findById(forwarded._id)
        .populate("sender", "username profilePicture")
        .populate("receiver", "username profilePicture");

      emitToConversationParticipants(
        req,
        conversation,
        "receive_message",
        populated,
        senderId,
      );

      createdMessages.push(populated);
    }

    return response(
      res,
      201,
      `Forwarded to ${createdMessages.length} chat${
        createdMessages.length > 1 ? "s" : ""
      }`,
      createdMessages,
    );
  } catch (error) {
    console.error("Forward message error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Vote on an interactive poll
exports.votePoll = async (req, res) => {
  const { messageId } = req.params;
  const { optionIndex } = req.body;
  const userId = req.user.userId;

  try {
    const message = await Message.findById(messageId);
    if (!message || message.contentType !== "poll" || !message.poll) {
      return response(res, 404, "Poll not found");
    }

    const idx = Number(optionIndex);
    if (
      Number.isNaN(idx) ||
      idx < 0 ||
      idx >= message.poll.options.length
    ) {
      return response(res, 400, "Invalid poll option");
    }

    const alreadyVoted = message.poll.options[idx].votes.some(
      (id) => id.toString() === userId.toString(),
    );

    message.poll.options.forEach((opt) => {
      opt.votes = opt.votes.filter((id) => id.toString() !== userId.toString());
    });

    if (!alreadyVoted) {
      message.poll.options[idx].votes.push(userId);
    }

    await message.save();

    const conversation = await Conversation.findById(message.conversation);
    const payload = { messageId: message._id, poll: message.poll };

    emitToConversationParticipants(req, conversation, "poll_updated", payload);

    return response(res, 200, "Vote updated", payload);
  } catch (error) {
    console.error("Poll vote error:", error);
    return response(res, 500, "Internal server error");
  }
};

// RSVP to an Event message
exports.rsvpEvent = async (req, res) => {
  const { messageId } = req.params;
  const { status } = req.body;
  const userId = req.user.userId;

  try {
    if (!["going", "maybe"].includes(status)) {
      return response(res, 400, "Invalid RSVP status");
    }

    const message = await Message.findById(messageId);
    if (!message || message.contentType !== "event" || !message.event) {
      return response(res, 404, "Event not found");
    }

    const existingIdx = message.event.attendees.findIndex(
      (a) => a.user.toString() === userId.toString(),
    );

    if (existingIdx > -1) {
      if (message.event.attendees[existingIdx].status === status) {
        message.event.attendees.splice(existingIdx, 1);
      } else {
        message.event.attendees[existingIdx].status = status;
      }
    } else {
      message.event.attendees.push({ user: userId, status });
    }

    await message.save();

    const conversation = await Conversation.findById(message.conversation);
    const payload = { messageId: message._id, event: message.event };

    emitToConversationParticipants(req, conversation, "event_updated", payload);

    return response(res, 200, "RSVP updated", payload);
  } catch (error) {
    console.error("Event RSVP error:", error);
    return response(res, 500, "Internal server error");
  }
};

// Get all conversations
exports.getConversation = async (req, res) => {
  const userId = req.user.userId;
  try {
    let conversation = await Conversation.find({
      participants: userId,
    })
      .populate(
        "participants",
        "username profilePicture isOnline lastSeen about publicKey keyFingerprint",
      )
      .populate("admins", "username profilePicture")
      .populate({
        path: "lastMessage",
        populate: {
          path: "sender receiver",
          select: "username profilePicture",
        },
      })
      .sort({ updatedAt: -1 });

    return response(
      res,
      200,
      "Conversations retrieved successfully",
      conversation,
    );
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Get messages of specific conversation (excludes expired disappearing messages)
exports.getMessages = async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.userId;
  try {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return response(res, 404, "Conversation not found");
    }

    if (
      !conversation.participants.some(
        (p) => p.toString() === userId.toString(),
      )
    ) {
      return response(res, 403, "Not authorized to view this conversation");
    }

    const messages = await Message.find({
      conversation: conversationId,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    })
      .populate("sender", "username profilePicture")
      .populate("receiver", "username profilePicture")
      .populate({
        path: "replyTo",
        select: "content contentType imageOrVideoUrl sender",
        populate: { path: "sender", select: "username" },
      })
      .sort("createdAt");

    await Message.updateMany(
      {
        conversation: conversationId,
        receiver: userId,
        messageStatus: { $in: ["send", "delivered"] },
      },
      { $set: { messageStatus: "read" } },
    );

    conversation.unreadCount = 0;
    await conversation.save();

    // Protect burned View-Once media: never return imageOrVideoUrl if already opened by this user (or if viewer is sender)
    const sanitizedMessages = messages.map((doc) => {
      const m = doc.toObject ? doc.toObject() : doc;
      if (m.isViewOnce) {
        const senderStr = String(m.sender?._id || m.sender || "");
        const alreadyOpened = (m.viewedOnceBy || []).some(
          (id) => String(id) === String(userId),
        );
        if (alreadyOpened || senderStr === String(userId)) {
          return { ...m, imageOrVideoUrl: null };
        }
      }
      return m;
    });

    return response(res, 200, "Messages retrieved", sanitizedMessages);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Burn a View-Once photo/video after the recipient views it
exports.markViewOnceOpened = async (req, res) => {
  const { messageId } = req.params;
  const userId = req.user.userId;

  try {
    const message = await Message.findById(messageId);
    if (!message || !message.isViewOnce) {
      return response(res, 404, "View-once message not found");
    }

    const conversation = await Conversation.findById(message.conversation);
    if (
      !conversation ||
      !conversation.participants.some((p) => p.toString() === userId.toString())
    ) {
      return response(res, 403, "Not authorized");
    }

    // Sender cannot burn their own view-once media before recipient views it
    if (message.sender.toString() === userId.toString()) {
      return response(res, 200, "View-once status unchanged for sender", {
        messageId: message._id,
        viewedOnceBy: message.viewedOnceBy,
        viewedOnceAt: message.viewedOnceAt,
      });
    }

    const alreadyOpened = (message.viewedOnceBy || []).some(
      (id) => id.toString() === userId.toString(),
    );

    if (!alreadyOpened) {
      message.viewedOnceBy.push(userId);
      message.viewedOnceAt = new Date();
    }

    // Burn URL permanently once viewed in 1-on-1 (or once all non-sender group members viewed)
    const nonSenderCount = Math.max(1, conversation.participants.length - 1);
    if (!conversation.isGroup || message.viewedOnceBy.length >= nonSenderCount) {
      message.imageOrVideoUrl = null;
    }

    await message.save();

    const payload = {
      messageId: message._id,
      conversationId: message.conversation,
      viewedOnceBy: message.viewedOnceBy,
      viewedOnceAt: message.viewedOnceAt,
      burned: !message.imageOrVideoUrl,
    };

    emitToConversationParticipants(req, conversation, "view_once_opened", payload);

    return response(res, 200, "View-once media marked as opened", payload);
  } catch (error) {
    console.error("Mark view-once opened error:", error);
    return response(res, 500, "Internal server error");
  }
};

exports.markAsRead = async (req, res) => {
  const { messageIds } = req.body;
  const userId = req.user.userId;

  try {
    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      return response(res, 200, "No messages to mark as read", []);
    }

    const messages = await Message.find({
      _id: { $in: messageIds },
      receiver: userId,
    })
      .select("_id conversation")
      .lean();

    await Message.updateMany(
      { _id: { $in: messageIds }, receiver: userId },
      { $set: { messageStatus: "read" } },
    );

    const convIds = Array.from(
      new Set(messages.map((m) => m.conversation?.toString()).filter(Boolean)),
    );
    if (convIds.length > 0) {
      await Conversation.updateMany(
        { _id: { $in: convIds } },
        { $set: { unreadCount: 0 } },
      );
    }

    return response(res, 200, "Messages marked as read", messages);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Edit a text message sent by the user
exports.editMessage = async (req, res) => {
  const { messageId } = req.params;
  const { content, isEncrypted, encryptionMeta } = req.body;
  const userId = req.user.userId;

  try {
    if (!content || !content.trim()) {
      return response(res, 400, "Message content cannot be empty");
    }

    const message = await Message.findById(messageId);
    if (!message) {
      return response(res, 404, "Message not found");
    }

    if (message.sender.toString() !== userId.toString()) {
      return response(res, 403, "Not authorized to edit this message");
    }

    message.content = content.trim();
    message.isEdited = true;
    if (typeof isEncrypted === "boolean") {
      message.isEncrypted = isEncrypted;
      message.encryptionMeta = isEncrypted ? encryptionMeta : undefined;
    }
    await message.save();

    const conversation = await Conversation.findById(message.conversation);
    const payload = {
      messageId: message._id,
      content: message.content,
      isEdited: true,
      isEncrypted: message.isEncrypted,
      encryptionMeta: message.encryptionMeta,
    };

    emitToConversationParticipants(req, conversation, "message_edited", payload);

    return response(res, 200, "Message updated successfully", payload);
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Fetch OpenGraph metadata for Rich Link Previews (with SSRF protection & caching)
const linkPreviewCache = new Map(); // url -> { data, expiresAt }
const LINK_CACHE_TTL_MS = 15 * 60 * 1000;

const isPrivateOrUnsafeHost = (hostname = "") => {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !h ||
    h === "localhost" ||
    h === "::1" ||
    h === "0.0.0.0" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".localhost")
  ) {
    return true;
  }
  // Block private IPv4 ranges
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    ) {
      return true;
    }
  }
  return false;
};

const decodeHtmlEntities = (str = "") =>
  str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const extractMetaTag = (html, keys) => {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      "i",
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i",
    );
    const match = html.match(re1) || html.match(re2);
    if (match?.[1]) return decodeHtmlEntities(match[1]);
  }
  return "";
};

exports.getLinkPreview = async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    if (!rawUrl || rawUrl.length > 1000) {
      return response(res, 400, "Valid URL is required");
    }

    let parsed;
    try {
      parsed = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
    } catch {
      return response(res, 400, "Invalid URL format");
    }

    if (!["http:", "https:"].includes(parsed.protocol)) {
      return response(res, 400, "Only HTTP(S) URLs are supported");
    }
    if (isPrivateOrUnsafeHost(parsed.hostname)) {
      return response(res, 403, "Private or local URLs cannot be previewed");
    }

    const normalizedUrl = parsed.toString();
    const cached = linkPreviewCache.get(normalizedUrl);
    if (cached && cached.expiresAt > Date.now()) {
      return response(res, 200, "Link preview retrieved", cached.data);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let html = "";
    try {
      const fetchRes = await fetch(normalizedUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": "AuroraMessengerBot/1.0 (+https://aurora.local)",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (!fetchRes.ok) {
        return response(res, 200, "No preview available", null);
      }

      const contentType = fetchRes.headers.get("content-type") || "";
      if (!contentType.includes("text/html")) {
        return response(res, 200, "Non-HTML resource", null);
      }

      // Stream only the first ~80KB to stay fast & memory-safe
      const reader = fetchRes.body?.getReader?.();
      if (reader) {
        const decoder = new TextDecoder("utf-8");
        let totalBytes = 0;
        while (totalBytes < 81920) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          html += decoder.decode(value, { stream: true });
          if (html.includes("</head>")) break;
        }
        try {
          reader.cancel();
        } catch {
          // ignore
        }
      } else {
        html = (await fetchRes.text()).slice(0, 81920);
      }
    } catch {
      return response(res, 200, "Preview unavailable", null);
    } finally {
      clearTimeout(timer);
    }

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title =
      extractMetaTag(html, ["og:title", "twitter:title"]) ||
      (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : "");
    const description = extractMetaTag(html, [
      "og:description",
      "twitter:description",
      "description",
    ]);
    const rawImage = extractMetaTag(html, ["og:image", "twitter:image"]);
    const siteName =
      extractMetaTag(html, ["og:site_name"]) ||
      parsed.hostname.replace(/^www\./, "");

    let image = "";
    if (rawImage) {
      try {
        const imgUrl = new URL(rawImage, normalizedUrl);
        if (["http:", "https:"].includes(imgUrl.protocol)) {
          image = imgUrl.toString();
        }
      } catch {
        image = "";
      }
    }

    if (!title && !description && !image) {
      return response(res, 200, "No metadata found", null);
    }

    const previewData = {
      url: normalizedUrl,
      domain: parsed.hostname.replace(/^www\./, ""),
      siteName: siteName.slice(0, 60),
      title: title.slice(0, 140),
      description: description.slice(0, 220),
      image,
      favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
        parsed.hostname,
      )}&sz=32`,
    };

    if (linkPreviewCache.size >= 200) {
      const firstKey = linkPreviewCache.keys().next().value;
      if (firstKey) linkPreviewCache.delete(firstKey);
    }
    linkPreviewCache.set(normalizedUrl, {
      data: previewData,
      expiresAt: Date.now() + LINK_CACHE_TTL_MS,
    });

    return response(res, 200, "Link preview retrieved", previewData);
  } catch (error) {
    console.error("Link preview error:", error);
    return response(res, 200, "Preview unavailable", null);
  }
};

// Translate a message using MyMemory free translation API (server-side proxy avoids CORS)
exports.translateMessage = async (req, res) => {
  const { text, targetLang = "en" } = req.body;
  try {
    if (!text || !text.trim()) {
      return response(res, 400, "Text is required for translation");
    }

    const cleanedText = text.trim().slice(0, 500);
    const safeTarget = String(targetLang).trim() || "en";
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      cleanedText,
    )}&langpair=autodetect|${encodeURIComponent(safeTarget)}`;

    const apiRes = await fetch(url);
    if (!apiRes.ok) {
      throw new Error("Translation service unavailable");
    }
    const json = await apiRes.json();
    const translatedText = json?.responseData?.translatedText || cleanedText;

    return response(res, 200, "Message translated", {
      translatedText,
      targetLang: safeTarget,
      detectedLang: json?.responseData?.detectedLanguage || "auto",
    });
  } catch (error) {
    console.error("Translate error:", error);
    return response(
      res,
      502,
      "Translation service is temporarily unavailable. Please try again.",
    );
  }
};

exports.deleteMessage = async (req, res) => {
  const { messageId } = req.params;
  const userId = req.user.userId;
  try {
    const message = await Message.findById(messageId);
    if (!message) {
      return response(res, 404, "Message not found");
    }

    if (message.sender.toString() !== userId.toString()) {
      return response(res, 403, "Not authorized to delete this message");
    }

    const conversation = await Conversation.findById(message.conversation);
    await message.deleteOne();

    emitToConversationParticipants(
      req,
      conversation,
      "message_deleted",
      { deletedMessageId: messageId },
      userId,
    );

    return response(res, 200, "Message deleted successfully");
  } catch (error) {
    console.error(error);
    return response(res, 500, "Internal server error");
  }
};

// Delete a conversation and its messages (for groups, non-admins leave; admins or 1-on-1 delete all messages & conversation)
exports.deleteConversation = async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.userId;

  try {
    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      return response(res, 404, "Conversation not found");
    }

    const isParticipant = conversation.participants.some(
      (p) => p.toString() === userId.toString(),
    );
    if (!isParticipant) {
      return response(res, 403, "Not authorized to delete this conversation");
    }

    if (conversation.isGroup) {
      const isAdmin = conversation.admins.some(
        (a) => a.toString() === userId.toString(),
      );
      if (!isAdmin) {
        // Non-admin removes themselves from the group
        conversation.participants = conversation.participants.filter(
          (p) => p.toString() !== userId.toString(),
        );
        await conversation.save();
        const populated = await Conversation.findById(conversation._id)
          .populate(
            "participants",
            "username profilePicture isOnline lastSeen about publicKey keyFingerprint",
          )
          .populate("admins", "username profilePicture")
          .lean();
        emitToConversationParticipants(req, populated, "group_updated", populated);
        return response(res, 200, "Removed from group conversation");
      }
    }

    const participantsCopy = [...conversation.participants];
    await Message.deleteMany({ conversation: conversation._id });
    await conversation.deleteOne();

    emitToConversationParticipants(
      req,
      { participants: participantsCopy },
      "conversation_deleted",
      { conversationId },
    );

    return response(res, 200, "Conversation deleted successfully", {
      conversationId,
    });
  } catch (error) {
    console.error("Delete conversation error:", error);
    return response(res, 500, "Internal server error");
  }
};
