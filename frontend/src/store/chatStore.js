import { create } from "zustand";
import axiosInstance from "../services/url.service";
import { getSocket } from "../services/chat.service";
import useSettingsStore, {
  playAuroraChime,
  triggerDesktopNotification,
} from "./useSettingsStore";
import useLayoutStore from "./LayoutStore";
import useFriendStore from "./useFriendStore";
import {
  saveGroupKeysApi,
  savePublicKeyApi,
} from "../services/user.service";
import {
  clearCryptoCaches,
  decryptMessageObject,
  encryptFileBinary,
  encryptTextForGroup,
  encryptTextForPeer,
  ensureUserKeyPair,
  generateGroupAesKey,
  isWebCryptoAvailable,
  MAX_ENCRYPTED_MEDIA_BYTES,
  rotateUserKeyPair,
  unwrapGroupKeyForConversation,
  wrapGroupKeyForMembers,
} from "../utils/e2ee";

export const useChatStore = create((set, get) => ({
  conversations: [],
  currentConversation: null,
  currentUser: null,
  messages: [],
  loading: false,
  error: null,
  onlineUsers: new Map(),
  typingUsers: new Map(),
  recordingUsers: new Map(),
  e2eeReady: false,
  myPublicKey: null,
  myKeyFingerprint: null,

  initE2EE: async (user) => {
    if (!user?._id || !isWebCryptoAvailable()) return null;
    try {
      const keyPair = await ensureUserKeyPair(user._id);
      if (!keyPair) return null;

      set({
        e2eeReady: true,
        myPublicKey: keyPair.publicKeyJwk,
        myKeyFingerprint: keyPair.fingerprint,
      });

      if (
        !user.publicKey ||
        user.publicKey !== keyPair.publicKeyJwk ||
        user.keyFingerprint !== keyPair.fingerprint
      ) {
        await savePublicKeyApi({
          publicKey: keyPair.publicKeyJwk,
          keyFingerprint: keyPair.fingerprint,
        });
      }
      return keyPair;
    } catch (error) {
      console.error("Failed to initialize E2EE keys:", error);
      return null;
    }
  },

  rotateIdentityKeys: async () => {
    const user = get().currentUser;
    if (!user?._id || !isWebCryptoAvailable()) return null;
    const rotated = await rotateUserKeyPair(user._id);
    if (!rotated) return null;
    await savePublicKeyApi({
      publicKey: rotated.publicKeyJwk,
      keyFingerprint: rotated.fingerprint,
    });
    set({
      e2eeReady: true,
      myPublicKey: rotated.publicKeyJwk,
      myKeyFingerprint: rotated.fingerprint,
    });
    return rotated;
  },

  refreshAfterKeyRestore: async () => {
    const user = get().currentUser;
    if (!user?._id) return;
    const keyPair = await ensureUserKeyPair(user._id);
    if (keyPair) {
      await savePublicKeyApi({
        publicKey: keyPair.publicKeyJwk,
        keyFingerprint: keyPair.fingerprint,
      });
      set({
        e2eeReady: true,
        myPublicKey: keyPair.publicKeyJwk,
        myKeyFingerprint: keyPair.fingerprint,
      });
    }
    const convId = get().currentConversation;
    if (convId) {
      await get().fetchMassages(convId);
    }
  },

  // Resolve, unwrap, or initialize the AES-256-GCM group key for a group conversation
  ensureGroupKey: async (conversationObj) => {
    const currentUserId = get().currentUser?._id;
    if (!conversationObj?._id || !conversationObj.isGroup || !currentUserId || !isWebCryptoAvailable()) {
      return null;
    }

    const participants = conversationObj.participants || [];
    const existingEnvelopes = conversationObj.encryptedGroupKeys || [];
    const version = conversationObj.groupKeyVersion || 1;

    // 1. Try to unwrap our own existing group key envelope
    let groupKeyEntry = await unwrapGroupKeyForConversation(
      conversationObj,
      currentUserId,
      version,
    );

    if (groupKeyEntry) {
      // Check if any member with a publicKey is missing an envelope (e.g., newly added member)
      const coveredUserIds = new Set(
        existingEnvelopes
          .filter((e) => (e.keyVersion || 1) === version)
          .map((e) => String(e.user?._id || e.user)),
      );
      const missingMembers = participants.filter(
        (p) =>
          p?.publicKey && !coveredUserIds.has(String(p._id || p)),
      );
      if (missingMembers.length > 0 && groupKeyEntry.rawBytes) {
        try {
          const newEnvelopes = await wrapGroupKeyForMembers(
            groupKeyEntry.rawBytes,
            currentUserId,
            missingMembers,
            version,
          );
          if (newEnvelopes.length > 0) {
            await saveGroupKeysApi(conversationObj._id, newEnvelopes, version);
          }
        } catch (err) {
          console.warn("Could not wrap group key for new members:", err);
        }
      }
      return groupKeyEntry;
    }

    // 2. If NO envelopes exist at all on this group yet, initialize a fresh Group AES-256-GCM Key
    if (existingEnvelopes.length === 0) {
      try {
        const { key, rawBytes } = await generateGroupAesKey();
        const envelopes = await wrapGroupKeyForMembers(
          rawBytes,
          currentUserId,
          participants,
          version,
        );
        if (envelopes.length > 0) {
          const saved = await saveGroupKeysApi(
            conversationObj._id,
            envelopes,
            version,
          );
          if (saved?.data) {
            await get().fetchConversations();
            useFriendStore.getState().fetchContacts();
          }
          return { key, rawBytes, keyVersion: version };
        }
      } catch (err) {
        console.warn("Could not initialize group E2EE key:", err);
      }
    }

    return null;
  },

  // Socket event listeners setup
  initsocketListners: () => {
    const socket = getSocket();
    if (!socket) return;

    // Remove existing listeners to prevent duplicate handlers
    socket.off("receive_message");
    socket.off("user_typing");
    socket.off("user_status");
    socket.off("message_send");
    socket.off("message_error");
    socket.off("message_deleted");
    socket.off("message_edited");
    socket.off("message_pinned");
    socket.off("view_once_opened");
    socket.off("poll_updated");
    socket.off("event_updated");
    socket.off("group_updated");
    socket.off("disappearing_updated");
    socket.off("conversation_deleted");
    socket.off("user_public_key_updated");
    socket.off("message_status_update");
    socket.off("reaction_update");

    // Listen for incoming messages
    socket.on("receive_message", (message) => {
      get().receiveMessage(message);
    });

    // Confirm message delivery
    socket.on("message_send", (message) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === message._id ? { ...msg } : msg,
        ),
      }));
    });

    // Update message status
    socket.on("message_status_update", ({ messageId, messageStatus }) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, messageStatus } : msg,
        ),
      }));
    });

    // Handle reaction on message
    socket.on("reaction_update", ({ messageId, reactions }) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, reactions } : msg,
        ),
      }));
    });

    // Handle edited message in real time (decrypts if E2EE)
    socket.on(
      "message_edited",
      async ({ messageId, content, isEdited, isEncrypted, encryptionMeta }) => {
        const existing = get().messages.find((m) => m._id === messageId);
        let finalContent = content;
        let rawCiphertext = existing?.rawCiphertext;
        let decryptedOk = existing?.decryptedOk;

        if (isEncrypted && existing) {
          let groupKeyEntry = null;
          if (encryptionMeta?.isGroup) {
            const groupConv =
              get().conversations?.data?.find(
                (c) => c._id === existing.conversation,
              ) ||
              useFriendStore
                .getState()
                .contacts.find(
                  (c) => c.isGroup && c._id === existing.conversation,
                )?.conversation ||
              null;
            if (groupConv) {
              groupKeyEntry = await get().ensureGroupKey(groupConv);
            }
          }
          const decrypted = await decryptMessageObject(
            {
              ...existing,
              content,
              isEncrypted,
              encryptionMeta,
            },
            get().currentUser?._id,
            groupKeyEntry,
          );
          finalContent = decrypted.content;
          rawCiphertext = decrypted.rawCiphertext;
          decryptedOk = decrypted.decryptedOk;
        }

        set((state) => ({
          messages: state.messages.map((msg) =>
            msg._id === messageId
              ? {
                  ...msg,
                  content: finalContent,
                  isEdited,
                  isEncrypted: isEncrypted ?? msg.isEncrypted,
                  encryptionMeta: encryptionMeta ?? msg.encryptionMeta,
                  rawCiphertext,
                  decryptedOk,
                }
              : msg,
          ),
        }));
      },
    );

    // Refresh peer public keys when another user generates/publishes E2EE keys
    socket.on("user_public_key_updated", () => {
      useFriendStore.getState().fetchContacts();
    });

    // Clear conversation locally when deleted in real time
    socket.on("conversation_deleted", ({ conversationId }) => {
      set((state) => {
        const isCurrent = state.currentConversation === conversationId;
        return {
          messages: isCurrent ? [] : state.messages,
          currentConversation: isCurrent ? null : state.currentConversation,
          conversations: {
            ...state.conversations,
            data: state.conversations?.data?.filter(
              (c) => c._id !== conversationId,
            ),
          },
        };
      });
      const selected = useLayoutStore.getState().selectedContact;
      if (
        selected?.conversation?._id === conversationId ||
        selected?._id === conversationId
      ) {
        if (selected?.isGroup) {
          useLayoutStore.getState().setSelectedContact(null);
        } else {
          useLayoutStore
            .getState()
            .setSelectedContact({ ...selected, conversation: null });
        }
      }
      useFriendStore.getState().fetchContacts();
    });

    // Handle live poll vote updates
    socket.on("poll_updated", ({ messageId, poll }) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, poll } : msg,
        ),
      }));
    });

    // Handle live event RSVP updates
    socket.on("event_updated", ({ messageId, event }) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, event } : msg,
        ),
      }));
    });

    // Handle pinned/unpinned message in real time
    socket.on("message_pinned", ({ messageId, isPinned }) => {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId ? { ...msg, isPinned } : msg,
        ),
      }));
    });

    // Handle View-Once photo/video opened & burned in real time
    socket.on(
      "view_once_opened",
      ({ messageId, viewedOnceBy, viewedOnceAt, burned }) => {
        set((state) => ({
          messages: state.messages.map((msg) =>
            String(msg._id) === String(messageId)
              ? {
                  ...msg,
                  viewedOnceBy: viewedOnceBy || msg.viewedOnceBy || [],
                  viewedOnceAt: viewedOnceAt || new Date().toISOString(),
                  imageOrVideoUrl: burned ? null : msg.imageOrVideoUrl,
                  decryptedMediaUrl: burned ? null : msg.decryptedMediaUrl,
                }
              : msg,
          ),
        }));
      },
    );

    // Handle group created or updated in real time
    socket.on("group_updated", (updatedGroup) => {
      useFriendStore.getState().fetchContacts();
      get().fetchConversations();
      const selected = useLayoutStore.getState().selectedContact;
      if (selected?.isGroup && selected._id === updatedGroup?._id) {
        const currentUserId = get().currentUser?._id;
        const stillMember = updatedGroup.participants?.some(
          (p) => (p?._id || p) === currentUserId,
        );
        if (!stillMember) {
          useLayoutStore.getState().setSelectedContact(null);
        } else {
          useLayoutStore.getState().setSelectedContact({
            ...selected,
            username: updatedGroup.groupName,
            profilePicture: updatedGroup.groupAvatar,
            about: updatedGroup.groupDescription,
            participants: updatedGroup.participants,
            admins: updatedGroup.admins,
            conversation: updatedGroup,
          });
        }
      }
    });

    // Handle disappearing timer updated in real time
    socket.on(
      "disappearing_updated",
      ({ conversationId, disappearingDuration }) => {
        set((state) => ({
          conversations: {
            ...state.conversations,
            data: state.conversations?.data?.map((conv) =>
              conv._id === conversationId
                ? { ...conv, disappearingDuration }
                : conv,
            ),
          },
        }));
        const selected = useLayoutStore.getState().selectedContact;
        if (selected?.conversation?._id === conversationId) {
          useLayoutStore.getState().setSelectedContact({
            ...selected,
            conversation: {
              ...selected.conversation,
              disappearingDuration,
            },
          });
        }
      },
    );

    // Handle remove message from local state
    socket.on("message_deleted", (payload) => {
      const deletedMessageId =
        typeof payload === "string" ? payload : payload?.deletedMessageId;
      set((state) => ({
        messages: state.messages.filter((msg) => msg._id !== deletedMessageId),
      }));
    });

    // Handle any message sending error
    socket.on("message_error", (error) => {
      console.error("message error", error);
    });

    // Listener for typing & voice-recording users
    socket.on(
      "user_typing",
      ({ userId, conversationId, isTyping, activity = "typing" }) => {
        set((state) => {
          const newTypingUsers = new Map(state.typingUsers);
          const newRecordingUsers = new Map(state.recordingUsers);

          if (!newTypingUsers.has(conversationId)) {
            newTypingUsers.set(conversationId, new Set());
          }
          if (!newRecordingUsers.has(conversationId)) {
            newRecordingUsers.set(conversationId, new Set());
          }

          const typingSet = new Set(newTypingUsers.get(conversationId));
          const recordingSet = new Set(newRecordingUsers.get(conversationId));

          if (isTyping) {
            if (activity === "recording") {
              recordingSet.add(userId);
              typingSet.delete(userId);
            } else {
              typingSet.add(userId);
              recordingSet.delete(userId);
            }
          } else {
            typingSet.delete(userId);
            recordingSet.delete(userId);
          }

          newTypingUsers.set(conversationId, typingSet);
          newRecordingUsers.set(conversationId, recordingSet);

          return {
            typingUsers: newTypingUsers,
            recordingUsers: newRecordingUsers,
          };
        });
      },
    );

    // Track user's online/offline status
    socket.on("user_status", ({ userId, isOnline, lastSeen }) => {
      set((state) => {
        const newOnlineUsers = new Map(state.onlineUsers);
        newOnlineUsers.set(userId, { isOnline, lastSeen });
        return { onlineUsers: newOnlineUsers };
      });
    });

    // Emit status check for all users in conversation list
    const { conversations } = get();
    if (conversations?.data?.length > 0) {
      conversations.data.forEach((conv) => {
        const otherUser = conv.participants.find(
          (p) => p._id !== get().currentUser?._id,
        );

        if (otherUser?._id) {
          socket.emit("get_user_status", otherUser._id, (status) => {
            set((state) => {
              const newOnlineUsers = new Map(state.onlineUsers);
              newOnlineUsers.set(status.userId || otherUser._id, {
                isOnline: status.isOnline,
                lastSeen: status.lastSeen,
              });
              return { onlineUsers: newOnlineUsers };
            });
          });
        }
      });
    }
  },

  checkUserStatus: (userId) => {
    const socket = getSocket();
    if (!socket || !userId) return;
    socket.emit("get_user_status", userId, (status) => {
      set((state) => {
        const newOnlineUsers = new Map(state.onlineUsers);
        newOnlineUsers.set(status.userId || userId, {
          isOnline: status.isOnline,
          lastSeen: status.lastSeen,
        });
        return { onlineUsers: newOnlineUsers };
      });
    });
  },

  setCurrentUser: (user) => set({ currentUser: user }),

  fetchConversations: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await axiosInstance.get("/chats/conversations");
      set({ conversations: data, loading: false });

      get().initsocketListners();
      return data;
    } catch (error) {
      set({
        error: error?.response?.data?.message || error?.message,
        loading: false,
      });
      return null;
    }
  },

  // Fetch messages for a conversation
  fetchMassages: async (conversationId) => {
    if (!conversationId) {
      set({ messages: [], currentConversation: null });
      return [];
    }

    set({ loading: true, error: null });
    try {
      const { data } = await axiosInstance.get(
        `/chats/conversations/${conversationId}/messages`,
      );

      const rawMessages = data.data || data || [];
      const currentUserId = get().currentUser?._id;

      // Resolve group key if this is a group conversation
      const convObj =
        get().conversations?.data?.find((c) => c._id === conversationId) ||
        useFriendStore
          .getState()
          .contacts.find((c) => c.isGroup && c._id === conversationId)
          ?.conversation ||
        null;

      const groupKeyEntry = convObj?.isGroup
        ? await get().ensureGroupKey(convObj)
        : null;

      const messageArray = await Promise.all(
        rawMessages.map((msg) =>
          decryptMessageObject(msg, currentUserId, groupKeyEntry),
        ),
      );
      set((state) => ({
        messages: messageArray,
        currentConversation: conversationId,
        loading: false,
        conversations: state.conversations?.data
          ? {
              ...state.conversations,
              data: state.conversations.data.map((conv) =>
                String(conv._id) === String(conversationId)
                  ? { ...conv, unreadCount: 0 }
                  : conv,
              ),
            }
          : state.conversations,
      }));

      // Immediately clear unread badge in contacts sidebar as well
      useFriendStore.getState().clearConversationUnread(conversationId);

      // Mark unread messages as read
      const { maskMessagesAsRead } = get();
      await maskMessagesAsRead();

      return messageArray;
    } catch (error) {
      set({
        error: error?.response?.data?.message || error?.message,
        loading: false,
      });
      return [];
    }
  },

  clearActiveMessages: () => set({ messages: [], currentConversation: null }),

  // Send message in real time (supports optional optimistic extra fields)
  sendMessage: async (formData, replyToPreview = null, extraMeta = {}) => {
    const senderId = formData.get("senderId");
    const receiverId = formData.get("receiverId");
    const explicitConversationId = formData.get("conversationId");
    const media = formData.get("media");
    const content = formData.get("content");
    const messageStatus = formData.get("messageStatus");
    const requestedType = formData.get("contentType");

    const { conversations } = get();
    let conversationId = explicitConversationId || null;
    if (!conversationId && conversations?.data?.length > 0 && receiverId) {
      const conversation = conversations.data.find(
        (conv) =>
          !conv.isGroup &&
          conv.participants.some((p) => p._id === senderId) &&
          conv.participants.some((p) => p._id === receiverId),
      );
      if (conversation) {
        conversationId = conversation._id;
        set({ currentConversation: conversationId });
      }
    }

    let resolvedType = requestedType || "text";
    if (media && typeof media !== "string") {
      if (media.type?.startsWith("image")) resolvedType = "image";
      else if (media.type?.startsWith("video")) resolvedType = "video";
      else if (media.type?.startsWith("audio")) resolvedType = "audio";
      else resolvedType = "document";
    }

    // End-to-End Encryption (1-on-1 HKDF+AES-256-GCM+AAD, Group AES-256-GCM, AND Binary Media .aenc)
    let isEncrypted = false;
    let encryptionMeta = null;
    let rawCiphertext = null;
    let groupKeyEntry = null;
    let peerPublicKey = null;

    if (isWebCryptoAvailable()) {
      if (explicitConversationId) {
        const groupConv =
          conversations?.data?.find((c) => c._id === explicitConversationId) ||
          useFriendStore
            .getState()
            .contacts.find((c) => c.isGroup && c._id === explicitConversationId)
            ?.conversation ||
          null;
        if (groupConv?.isGroup) {
          groupKeyEntry = await get().ensureGroupKey(groupConv);
        }
      } else if (receiverId) {
        const selectedContact = useLayoutStore.getState().selectedContact;
        const peerContact =
          useFriendStore
            .getState()
            .contacts.find((c) => !c.isGroup && c._id === receiverId) ||
          (selectedContact?._id === receiverId ? selectedContact : null);
        peerPublicKey = peerContact?.publicKey || null;
      }

      // A. Encrypt text message or caption
      if (
        content &&
        (resolvedType === "text" ||
          (media && typeof media !== "string"))
      ) {
        try {
          const encryptedText = groupKeyEntry
            ? await encryptTextForGroup(
                content,
                explicitConversationId,
                groupKeyEntry,
              )
            : peerPublicKey
              ? await encryptTextForPeer(
                  content,
                  senderId,
                  peerPublicKey,
                  receiverId,
                )
              : null;

          if (encryptedText) {
            isEncrypted = true;
            encryptionMeta = { ...(encryptionMeta || {}), ...encryptedText.encryptionMeta };
            rawCiphertext = encryptedText.ciphertext;
            formData.set("content", encryptedText.ciphertext);
          }
        } catch (encErr) {
          console.error("Client-side E2EE text encryption error:", encErr);
        }
      }

      // B. Encrypt binary media / file attachment into .aenc before Cloudinary upload
      if (
        media &&
        typeof media !== "string" &&
        media.size <= MAX_ENCRYPTED_MEDIA_BYTES &&
        (groupKeyEntry || peerPublicKey)
      ) {
        try {
          const encMedia = await encryptFileBinary(media, {
            senderId,
            peerPublicKeyJwk: peerPublicKey,
            groupKeyEntry,
          });
          if (encMedia) {
            isEncrypted = true;
            encryptionMeta = {
              ...(encryptionMeta || {}),
              ...encMedia.mediaMeta,
            };
            formData.set(
              "media",
              encMedia.encryptedFile,
              encMedia.encryptedFile.name,
            );
            formData.set("contentType", resolvedType);
          }
        } catch (mediaEncErr) {
          console.error("Client-side E2EE media encryption error:", mediaEncErr);
        }
      }

      if (isEncrypted && encryptionMeta) {
        formData.set("isEncrypted", "true");
        formData.set("encryptionMeta", JSON.stringify(encryptionMeta));
      }
    }

    // Optimistic message before server response (keeps plaintext & local preview in memory)
    const isViewOnce =
      formData.get("isViewOnce") === "true" &&
      ["image", "video"].includes(resolvedType);
    const tempId = `temp-${Date.now()}`;
    const optimisticPreviewUrl =
      media && typeof media !== "string" && !isViewOnce
        ? URL.createObjectURL(media)
        : null;
    const optimisticMessage = {
      _id: tempId,
      sender: { _id: senderId },
      receiver: { _id: receiverId },
      conversation: conversationId,
      imageOrVideoUrl: optimisticPreviewUrl,
      decryptedMediaUrl: optimisticPreviewUrl,
      fileName: media && typeof media !== "string" ? media.name : null,
      fileSize: media && typeof media !== "string" ? media.size : null,
      content: content,
      contentType: resolvedType,
      replyTo: replyToPreview,
      isViewOnce,
      viewedOnceBy: [],
      isEncrypted,
      encryptionMeta,
      rawCiphertext,
      decryptedOk: isEncrypted ? true : undefined,
      ...extraMeta,
      createdAt: new Date().toISOString(),
      messageStatus,
    };

    set((state) => ({
      messages: [...state.messages, optimisticMessage],
    }));

    try {
      const { data } = await axiosInstance.post(
        "/chats/send-message",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      const serverMessage = data.data || data;
      const decryptedServerMessage = await decryptMessageObject(
        serverMessage,
        senderId,
        groupKeyEntry,
      );
      const messageData = optimisticPreviewUrl
        ? { ...decryptedServerMessage, decryptedMediaUrl: optimisticPreviewUrl }
        : decryptedServerMessage;

      // Replace optimistic message with real one and capture conversationId if newly created
      set((state) => ({
        currentConversation:
          messageData.conversation || state.currentConversation,
        messages: state.messages.map((msg) =>
          msg._id === tempId ? messageData : msg,
        ),
      }));

      // If this was a brand new conversation, refresh conversations list
      if (!conversationId && messageData.conversation) {
        get().fetchConversations();
      }

      return messageData;
    } catch (error) {
      console.error("Error sending message", error);
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === tempId ? { ...msg, messageStatus: "failed" } : msg,
        ),
        error: error?.response?.data?.message || error?.message,
      }));
      throw error;
    }
  },

  receiveMessage: async (rawMessage) => {
    if (!rawMessage) return;

    const { currentConversation, currentUser, messages, conversations } = get();

    const messageExists = messages.some((msg) => msg._id === rawMessage._id);
    if (messageExists) return;

    let groupKeyEntry = null;
    if (rawMessage.encryptionMeta?.isGroup) {
      const groupConv =
        conversations?.data?.find((c) => c._id === rawMessage.conversation) ||
        useFriendStore
          .getState()
          .contacts.find((c) => c.isGroup && c._id === rawMessage.conversation)
          ?.conversation ||
        null;
      if (groupConv) {
        groupKeyEntry = await get().ensureGroupKey(groupConv);
      }
    }

    // Decrypt incoming E2EE message client-side before rendering or notifying
    const message = await decryptMessageObject(
      rawMessage,
      currentUser?._id,
      groupKeyEntry,
    );

    // Trigger notification chime & desktop notification (skip system notices or muted chats)
    const isSystemMsg = message.contentType === "system";
    const isFromOther =
      !isSystemMsg &&
      (message.sender?._id || message.sender) !== currentUser?._id;
    const contactEntry = useFriendStore
      .getState()
      .contacts.find((c) => c.conversation?._id === message.conversation);
    const isMuted = Boolean(contactEntry?.isMuted);

    if (isFromOther && !isMuted) {
      const { soundEnabled, desktopNotifications } =
        useSettingsStore.getState();
      if (soundEnabled) {
        playAuroraChime();
      }
      if (desktopNotifications) {
        triggerDesktopNotification(
          message.sender?.username || "Aurora Message",
          message.content || "Sent an attachment",
          message.sender?.profilePicture,
        );
      }
    }

    const selectedContact = useLayoutStore.getState().selectedContact;
    const senderId = String(message.sender?._id || message.sender || "");
    const receiverId = String(message.receiver?._id || message.receiver || "");
    const currentUserIdStr = String(currentUser?._id || "");
    const belongsToOpenContact =
      Boolean(selectedContact?._id) &&
      (selectedContact.isGroup
        ? String(selectedContact._id) === String(message.conversation)
        : senderId === String(selectedContact._id) ||
          receiverId === String(selectedContact._id));
    const isOpenConversation =
      String(message.conversation) === String(currentConversation) ||
      belongsToOpenContact;

    if (isOpenConversation) {
      set((state) => ({
        currentConversation: message.conversation || state.currentConversation,
        messages: [...state.messages, message],
      }));

      // Automatically mark as read BEFORE refreshing contacts so DB unreadCount is already 0
      if (receiverId === currentUserIdStr) {
        await get().maskMessagesAsRead();
      }
    }

    // Update conversation preview and unread count locally
    set((state) => {
      const updateConversations = state.conversations?.data?.map((conv) => {
        if (String(conv._id) === String(message.conversation)) {
          return {
            ...conv,
            lastMessage: message,
            unreadCount:
              receiverId === currentUserIdStr && !isOpenConversation
                ? (conv.unreadCount || 0) + 1
                : isOpenConversation
                  ? 0
                  : conv.unreadCount || 0,
          };
        }
        return conv;
      });

      return {
        conversations: {
          ...state.conversations,
          data: updateConversations,
        },
      };
    });

    // Refresh contacts list AFTER markAsRead completes so unreadCount stays accurate
    await useFriendStore.getState().fetchContacts();
    if (isOpenConversation && message.conversation) {
      useFriendStore.getState().clearConversationUnread(message.conversation);
    }
  },

  // Mark messages as read (respects privacySettings.readReceipts)
  maskMessagesAsRead: async () => {
    const { messages, currentUser, currentConversation } = get();

    if (!currentUser) return;

    // Always clear local unread badge for the open conversation
    if (currentConversation) {
      useFriendStore.getState().clearConversationUnread(currentConversation);
      set((state) => ({
        conversations: state.conversations?.data
          ? {
              ...state.conversations,
              data: state.conversations.data.map((conv) =>
                String(conv._id) === String(currentConversation)
                  ? { ...conv, unreadCount: 0 }
                  : conv,
              ),
            }
          : state.conversations,
      }));
    }

    if (!messages.length) return;
    const currentUserIdStr = String(currentUser._id);
    const unreadIds = messages
      .filter(
        (msg) =>
          msg.messageStatus !== "read" &&
          String(msg.receiver?._id || msg.receiver || "") === currentUserIdStr,
      )
      .map((msg) => msg._id)
      .filter(Boolean);

    if (unreadIds.length === 0) return;

    const sendReadReceipts =
      currentUser?.privacySettings?.readReceipts !== false;

    try {
      await axiosInstance.put("/chats/messages/read", {
        messageIds: unreadIds,
      });

      set((state) => ({
        messages: state.messages.map((msg) =>
          unreadIds.includes(msg._id) ? { ...msg, messageStatus: "read" } : msg,
        ),
      }));

      if (sendReadReceipts) {
        const socket = getSocket();
        if (socket) {
          const firstUnread = messages.find((m) => unreadIds.includes(m._id));
          const senderId = firstUnread?.sender?._id || firstUnread?.sender;
          if (senderId) {
            socket.emit("message_read", {
              messageIds: unreadIds,
              senderId,
            });
          }
        }
      }
    } catch (error) {
      console.error("Failed to mark message as read", error);
    }
  },

  // Edit own text message (re-encrypts client-side for both 1-on-1 & Group E2EE)
  editMessage: async (messageId, content) => {
    try {
      const { messages, currentUser, conversations } = get();
      const existing = messages.find((m) => m._id === messageId);
      const receiverId = existing?.receiver?._id || existing?.receiver;

      let payload = { content };
      let rawCiphertext = null;

      if (isWebCryptoAvailable()) {
        if (existing?.encryptionMeta?.isGroup || (!receiverId && existing?.conversation)) {
          const groupConv =
            conversations?.data?.find((c) => c._id === existing.conversation) ||
            useFriendStore
              .getState()
              .contacts.find((c) => c.isGroup && c._id === existing.conversation)
              ?.conversation ||
            null;
          const groupKeyEntry = groupConv?.isGroup
            ? await get().ensureGroupKey(groupConv)
            : null;
          if (groupKeyEntry) {
            const encrypted = await encryptTextForGroup(
              content,
              existing.conversation,
              groupKeyEntry,
            );
            if (encrypted) {
              payload = {
                content: encrypted.ciphertext,
                isEncrypted: true,
                encryptionMeta: encrypted.encryptionMeta,
              };
              rawCiphertext = encrypted.ciphertext;
            }
          }
        } else if (receiverId) {
          const peerContact = useFriendStore
            .getState()
            .contacts.find((c) => !c.isGroup && c._id === receiverId);
          if (peerContact?.publicKey) {
            const encrypted = await encryptTextForPeer(
              content,
              currentUser?._id,
              peerContact.publicKey,
              receiverId,
            );
            if (encrypted) {
              payload = {
                content: encrypted.ciphertext,
                isEncrypted: true,
                encryptionMeta: encrypted.encryptionMeta,
              };
              rawCiphertext = encrypted.ciphertext;
            }
          }
        }
      }

      await axiosInstance.put(`/chats/messages/${messageId}`, payload);
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId
            ? {
                ...msg,
                content,
                isEdited: true,
                isEncrypted: payload.isEncrypted ?? msg.isEncrypted,
                encryptionMeta: payload.encryptionMeta ?? msg.encryptionMeta,
                rawCiphertext: rawCiphertext ?? msg.rawCiphertext,
                decryptedOk: payload.isEncrypted ? true : msg.decryptedOk,
              }
            : msg,
        ),
      }));
      return true;
    } catch (error) {
      console.error("Error editing message", error);
      set({ error: error.response?.data?.message || error.message });
      return false;
    }
  },

  // Vote on a poll message
  votePoll: async (messageId, optionIndex) => {
    try {
      const { data } = await axiosInstance.post(
        `/chats/messages/${messageId}/vote`,
        { optionIndex },
      );
      if (data.data?.poll) {
        set((state) => ({
          messages: state.messages.map((msg) =>
            msg._id === messageId ? { ...msg, poll: data.data.poll } : msg,
          ),
        }));
      }
    } catch (error) {
      console.error("Error voting on poll", error);
    }
  },

  // RSVP to an event message
  rsvpEvent: async (messageId, status) => {
    try {
      const { data } = await axiosInstance.post(
        `/chats/messages/${messageId}/rsvp`,
        { status },
      );
      if (data.data?.event) {
        set((state) => ({
          messages: state.messages.map((msg) =>
            msg._id === messageId ? { ...msg, event: data.data.event } : msg,
          ),
        }));
      }
    } catch (error) {
      console.error("Error updating RSVP", error);
    }
  },

  // Pin / Unpin message
  togglePinMessage: async (messageId) => {
    try {
      const { data } = await axiosInstance.put(
        `/chats/messages/${messageId}/pin`,
      );
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId
            ? { ...msg, isPinned: data.data?.isPinned }
            : msg,
        ),
      }));
      return data;
    } catch (error) {
      console.error("Error toggling pin", error);
      throw error;
    }
  },

  // Star / Unstar message
  toggleStarMessage: async (messageId) => {
    try {
      const { data } = await axiosInstance.put(
        `/chats/messages/${messageId}/star`,
      );
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg._id === messageId
            ? { ...msg, starredBy: data.data?.starredBy || [] }
            : msg,
        ),
      }));
      return data;
    } catch (error) {
      console.error("Error toggling star", error);
      throw error;
    }
  },

  // Fetch all starred messages (decrypts both 1-on-1 & Group E2EE messages client-side)
  fetchStarredMessages: async () => {
    try {
      const { data } = await axiosInstance.get("/chats/messages/starred");
      const rawList = data.data || [];
      const currentUserId = get().currentUser?._id;
      const allConvs = get().conversations?.data || [];
      const allContacts = useFriendStore.getState().contacts || [];

      return await Promise.all(
        rawList.map(async (msg) => {
          let groupKeyEntry = null;
          if (msg.encryptionMeta?.isGroup) {
            const convId = msg.conversation?._id || msg.conversation;
            const groupConv =
              allConvs.find((c) => c._id === convId) ||
              allContacts.find((c) => c.isGroup && c._id === convId)
                ?.conversation ||
              null;
            if (groupConv) {
              groupKeyEntry = await get().ensureGroupKey(groupConv);
            }
          }
          return decryptMessageObject(msg, currentUserId, groupKeyEntry);
        }),
      );
    } catch (error) {
      console.error("Error fetching starred messages", error);
      return [];
    }
  },

  // Forward a message to targets
  forwardMessage: async (messageId, targets, forwardedContent = undefined) => {
    const { data } = await axiosInstance.post(
      `/chats/messages/${messageId}/forward`,
      { targets, forwardedContent },
    );
    useFriendStore.getState().fetchContacts();
    return data;
  },

  // Create group chat and immediately bootstrap its Group AES-256-GCM E2EE key
  createGroup: async (formData) => {
    const { data } = await axiosInstance.post("/chats/groups", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    if (data?.data?._id) {
      await get().ensureGroupKey(data.data);
    }
    await Promise.all([
      get().fetchConversations(),
      useFriendStore.getState().fetchContacts(),
    ]);
    return data.data;
  },

  // Update group info / photo / members / leave
  updateGroup: async (conversationId, payload) => {
    const config =
      payload instanceof FormData
        ? { headers: { "Content-Type": "multipart/form-data" } }
        : undefined;
    const { data } = await axiosInstance.put(
      `/chats/groups/${conversationId}`,
      payload,
      config,
    );
    const updatedGroup = data?.data;
    if (updatedGroup?._id) {
      // Automatically wrap Group E2EE key for any newly added members
      await get().ensureGroupKey(updatedGroup);

      // Immediately sync active selectedContact so header & Group Info reflect changes
      const selected = useLayoutStore.getState().selectedContact;
      if (selected?.isGroup && String(selected._id) === String(updatedGroup._id)) {
        const currentUserId = get().currentUser?._id;
        const stillMember = updatedGroup.participants?.some(
          (p) => String(p?._id || p) === String(currentUserId),
        );
        if (stillMember) {
          useLayoutStore.getState().setSelectedContact({
            ...selected,
            username: updatedGroup.groupName,
            profilePicture: updatedGroup.groupAvatar,
            about: updatedGroup.groupDescription,
            participants: updatedGroup.participants,
            admins: updatedGroup.admins,
            conversation: updatedGroup,
          });
        }
      }
    }
    await Promise.all([
      get().fetchConversations(),
      useFriendStore.getState().fetchContacts(),
    ]);
    return updatedGroup;
  },

  // Pin / Mute / Archive conversation
  updateConversationPreferences: async (conversationId, prefs) => {
    const { data } = await axiosInstance.put(
      `/chats/conversations/${conversationId}/preferences`,
      prefs,
    );
    await useFriendStore.getState().fetchContacts();
    return data.data;
  },

  // Update disappearing messages timer
  updateDisappearingTimer: async (conversationId, duration) => {
    const { data } = await axiosInstance.put(
      `/chats/conversations/${conversationId}/disappearing`,
      { duration },
    );
    return data.data;
  },

  // Delete an entire conversation and its messages
  deleteConversation: async (conversationId) => {
    const { data } = await axiosInstance.delete(
      `/chats/conversations/${conversationId}`,
    );
    set((state) => {
      const isCurrent = state.currentConversation === conversationId;
      return {
        messages: isCurrent ? [] : state.messages,
        currentConversation: isCurrent ? null : state.currentConversation,
        conversations: {
          ...state.conversations,
          data: state.conversations?.data?.filter(
            (c) => c._id !== conversationId,
          ),
        },
      };
    });
    const selected = useLayoutStore.getState().selectedContact;
    if (
      selected?.conversation?._id === conversationId ||
      selected?._id === conversationId
    ) {
      if (selected?.isGroup) {
        useLayoutStore.getState().setSelectedContact(null);
      } else {
        useLayoutStore
          .getState()
          .setSelectedContact({ ...selected, conversation: null });
      }
    }
    await Promise.all([
      get().fetchConversations(),
      useFriendStore.getState().fetchContacts(),
    ]);
    return data;
  },

  // Mark a View-Once photo/video as opened & burned
  markViewOnceOpened: async (messageId) => {
    if (!messageId) return null;
    try {
      const { data } = await axiosInstance.post(
        `/chats/messages/${messageId}/view-once`,
      );
      const payload = data?.data || {};
      const currentUserId = get().currentUser?._id;
      set((state) => ({
        messages: state.messages.map((msg) =>
          String(msg._id) === String(messageId)
            ? {
                ...msg,
                viewedOnceBy:
                  payload.viewedOnceBy ||
                  Array.from(
                    new Set([...(msg.viewedOnceBy || []), currentUserId].filter(Boolean)),
                  ),
                viewedOnceAt: payload.viewedOnceAt || new Date().toISOString(),
                imageOrVideoUrl: null,
                decryptedMediaUrl: null,
              }
            : msg,
        ),
      }));
      return payload;
    } catch (error) {
      console.error("Failed to burn view-once message", error);
      return null;
    }
  },

  deleteMessage: async (messageId) => {
    try {
      await axiosInstance.delete(`/chats/messages/${messageId}`);

      set((state) => ({
        messages: state.messages?.filter((msg) => msg?._id !== messageId),
      }));
      return true;
    } catch (error) {
      console.log("error deleting message", error);
      set({ error: error.response?.data?.message || error.message });
      return false;
    }
  },

  // Add/change reactions
  addReaction: async (messageId, emoji) => {
    const socket = getSocket();
    const { currentUser } = get();
    if (socket && currentUser) {
      socket.emit("add_reaction", {
        messageId,
        emoji,
        userId: currentUser?._id,
      });
    }
  },

  startTyping: (receiverId) => {
    const { currentConversation, currentUser } = get();
    if (currentUser?.privacySettings?.typingIndicator === false) return;
    const socket = getSocket();
    if (socket && currentConversation) {
      socket.emit("typing_start", {
        conversationId: currentConversation,
        receiverId: receiverId || null,
        activity: "typing",
      });
    }
  },

  stopTyping: (receiverId) => {
    const { currentConversation } = get();
    const socket = getSocket();
    if (socket && currentConversation) {
      socket.emit("typing_stop", {
        conversationId: currentConversation,
        receiverId: receiverId || null,
      });
    }
  },

  startRecording: (receiverId) => {
    const { currentConversation, currentUser } = get();
    if (currentUser?.privacySettings?.typingIndicator === false) return;
    const socket = getSocket();
    if (socket && currentConversation) {
      socket.emit("typing_start", {
        conversationId: currentConversation,
        receiverId: receiverId || null,
        activity: "recording",
      });
    }
  },

  stopRecording: (receiverId) => {
    const { currentConversation } = get();
    const socket = getSocket();
    if (socket && currentConversation) {
      socket.emit("typing_stop", {
        conversationId: currentConversation,
        receiverId: receiverId || null,
      });
    }
  },

  isUserTyping: (userId) => {
    const { typingUsers, currentConversation } = get();
    if (
      !currentConversation ||
      !typingUsers.has(currentConversation) ||
      !userId
    ) {
      return false;
    }
    return typingUsers.get(currentConversation).has(userId);
  },

  isUserRecording: (userId) => {
    const { recordingUsers, currentConversation } = get();
    if (
      !currentConversation ||
      !recordingUsers.has(currentConversation) ||
      !userId
    ) {
      return false;
    }
    return recordingUsers.get(currentConversation).has(userId);
  },

  isUserOnline: (userId) => {
    if (!userId) return false;
    const { onlineUsers } = get();
    return onlineUsers.get(userId)?.isOnline || false;
  },

  getUserLastSeen: (userId) => {
    if (!userId) return null;
    const { onlineUsers } = get();
    return onlineUsers.get(userId)?.lastSeen || null;
  },

  cleanup: () => {
    clearCryptoCaches();
    set({
      conversations: [],
      currentConversation: null,
      currentUser: null,
      messages: [],
      onlineUsers: new Map(),
      typingUsers: new Map(),
      recordingUsers: new Map(),
      e2eeReady: false,
      myPublicKey: null,
      myKeyFingerprint: null,
    });
  },
}));
