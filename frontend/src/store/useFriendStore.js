import { create } from "zustand";
import { toast } from "react-toastify";
import { getSocket } from "../services/chat.service";
import useSettingsStore from "./useSettingsStore";
import {
  acceptFriendRequestApi,
  declineFriendRequestApi,
  getAllUsers,
  getFriendsOverviewApi,
  removeFriendApi,
  searchUsersApi,
  sendFriendRequestApi,
} from "../services/user.service";

const useFriendStore = create((set, get) => ({
  contacts: [],
  friends: [],
  incomingRequests: [],
  sentRequests: [],
  searchResults: [],
  loading: false,
  searching: false,
  isFriendsModalOpen: false,
  activeModalTab: "discover", // discover | requests | friends

  openFriendsModal: (tab = "discover") =>
    set({ isFriendsModalOpen: true, activeModalTab: tab }),
  closeFriendsModal: () => set({ isFriendsModalOpen: false }),
  setActiveModalTab: (tab) => set({ activeModalTab: tab }),

  fetchContacts: async () => {
    try {
      const result = await getAllUsers();
      if (result.status === "success") {
        set({ contacts: result.data || [] });
      }
    } catch (error) {
      console.error("Failed to fetch contacts", error);
    }
  },

  clearConversationUnread: (conversationId) => {
    if (!conversationId) return;
    set((state) => ({
      contacts: state.contacts.map((contact) => {
        const convId =
          contact?.conversation?._id || (contact?.isGroup ? contact._id : null);
        if (String(convId) !== String(conversationId)) return contact;
        if (!contact.conversation) return contact;
        return {
          ...contact,
          conversation: {
            ...contact.conversation,
            unreadCount: 0,
          },
        };
      }),
    }));
  },

  fetchFriendsOverview: async () => {
    set({ loading: true });
    try {
      const result = await getFriendsOverviewApi();
      if (result.status === "success") {
        set({
          friends: result.data?.friends || [],
          incomingRequests: result.data?.incomingRequests || [],
          sentRequests: result.data?.sentRequests || [],
          loading: false,
        });
      } else {
        set({ loading: false });
      }
    } catch (error) {
      console.error("Failed to fetch friends overview", error);
      set({ loading: false });
    }
  },

  searchUsers: async (query = "") => {
    set({ searching: true });
    try {
      const result = await searchUsersApi(query);
      if (result.status === "success") {
        set({ searchResults: result.data || [], searching: false });
      } else {
        set({ searching: false });
      }
    } catch (error) {
      console.error("Failed to search users", error);
      set({ searching: false });
    }
  },

  sendFriendRequest: async (targetUserId) => {
    try {
      const result = await sendFriendRequestApi(targetUserId);
      const newRel = result.data?.relationship || "request_sent";
      set((state) => ({
        searchResults: state.searchResults.map((u) =>
          u._id === targetUserId ? { ...u, relationship: newRel } : u,
        ),
      }));
      toast.success(result.message || "Friend request sent");
      await get().fetchFriendsOverview();
      if (newRel === "friend") {
        await get().fetchContacts();
      }
    } catch (error) {
      toast.error(error?.message || "Failed to send friend request");
    }
  },

  acceptFriendRequest: async (requesterId) => {
    try {
      const result = await acceptFriendRequestApi(requesterId);
      set((state) => ({
        incomingRequests: state.incomingRequests.filter(
          (r) => r._id !== requesterId,
        ),
        searchResults: state.searchResults.map((u) =>
          u._id === requesterId ? { ...u, relationship: "friend" } : u,
        ),
      }));
      toast.success(result.message || "Friend request accepted");
      await Promise.all([get().fetchFriendsOverview(), get().fetchContacts()]);
    } catch (error) {
      toast.error(error?.message || "Failed to accept request");
    }
  },

  declineFriendRequest: async (targetUserId) => {
    try {
      await declineFriendRequestApi(targetUserId);
      set((state) => ({
        incomingRequests: state.incomingRequests.filter(
          (r) => r._id !== targetUserId,
        ),
        sentRequests: state.sentRequests.filter((r) => r._id !== targetUserId),
        searchResults: state.searchResults.map((u) =>
          u._id === targetUserId ? { ...u, relationship: "none" } : u,
        ),
      }));
      toast.info("Friend request removed");
    } catch (error) {
      toast.error(error?.message || "Failed to remove request");
    }
  },

  removeFriend: async (friendId) => {
    try {
      await removeFriendApi(friendId);
      set((state) => ({
        friends: state.friends.filter((f) => f._id !== friendId),
        searchResults: state.searchResults.map((u) =>
          u._id === friendId ? { ...u, relationship: "none" } : u,
        ),
      }));
      toast.info("Friend removed");
      await get().fetchContacts();
    } catch (error) {
      toast.error(error?.message || "Failed to remove friend");
    }
  },

  initFriendSocketListeners: () => {
    const socket = getSocket();
    if (!socket) return;

    socket.off("friend_request_received");
    socket.off("friend_request_accepted");

    socket.on("friend_request_received", ({ from, requestedAt }) => {
      if (!from?._id) return;
      set((state) => {
        const exists = state.incomingRequests.some((r) => r._id === from._id);
        return {
          incomingRequests: exists
            ? state.incomingRequests
            : [{ ...from, requestedAt }, ...state.incomingRequests],
          searchResults: state.searchResults.map((u) =>
            u._id === from._id ? { ...u, relationship: "request_received" } : u,
          ),
        };
      });
      if (useSettingsStore.getState().friendAlerts) {
        toast.info(`${from.username || "Someone"} sent you a friend request`);
      }
    });

    socket.on("friend_request_accepted", ({ user }) => {
      if (!user?._id) return;
      if (useSettingsStore.getState().friendAlerts) {
        toast.success(`${user.username || "Your friend"} accepted your request!`);
      }
      get().fetchFriendsOverview();
      get().fetchContacts();
      set((state) => ({
        searchResults: state.searchResults.map((u) =>
          u._id === user._id ? { ...u, relationship: "friend" } : u,
        ),
      }));
    });
  },

  cleanupFriends: () => {
    const socket = getSocket();
    if (socket) {
      socket.off("friend_request_received");
      socket.off("friend_request_accepted");
    }
    set({
      contacts: [],
      friends: [],
      incomingRequests: [],
      sentRequests: [],
      searchResults: [],
      isFriendsModalOpen: false,
    });
  },
}));

export default useFriendStore;
