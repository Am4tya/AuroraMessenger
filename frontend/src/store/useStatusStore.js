import { create } from "zustand";
import { getSocket } from "../services/chat.service";
import axiosInstance from "../services/url.service";

const useStatusStore = create((set, get) => ({
  // State
  statuses: [],
  loading: false,
  error: null,
  activeStoryUserId: null,
  activeStoryIndex: 0,

  // Actions
  setStatuses: (statuses) => set({ statuses }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),

  // Initialize socket listeners
  initializeSocket: () => {
    const socket = getSocket();
    if (!socket) return;

    // Prevent duplicate listeners
    socket.off("new_status");
    socket.off("status_deleted");
    socket.off("status_viewed");
    socket.off("status_reacted");

    // Real-time status events
    socket.on("new_status", (newStatus) => {
      set((state) => ({
        statuses: state.statuses.some((s) => s._id === newStatus._id)
          ? state.statuses
          : [newStatus, ...state.statuses],
      }));
    });

    socket.on("status_deleted", (statusId) => {
      set((state) => ({
        statuses: state.statuses.filter((s) => s._id !== statusId),
      }));
    });

    socket.on("status_viewed", ({ statusId, viewers }) => {
      set((state) => ({
        statuses: state.statuses.map((status) =>
          status._id === statusId ? { ...status, viewers } : status,
        ),
      }));
    });

    socket.on("status_reacted", ({ statusId, reactions, viewers }) => {
      set((state) => ({
        statuses: state.statuses.map((status) =>
          status._id === statusId
            ? {
                ...status,
                reactions: reactions || status.reactions,
                viewers: viewers || status.viewers,
              }
            : status,
        ),
      }));
    });
  },

  cleanupSocket: () => {
    const socket = getSocket();
    if (socket) {
      socket.off("new_status");
      socket.off("status_deleted");
      socket.off("status_viewed");
      socket.off("status_reacted");
    }
  },

  // Fetch statuses
  fetchStatuses: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await axiosInstance.get("/status");
      set({ statuses: data.data || [], loading: false });
    } catch (error) {
      console.error("Error fetching status", error);
      set({
        error: error?.response?.data?.message || error.message,
        loading: false,
      });
    }
  },

  // Create status
  createStatus: async (statusData) => {
    set({ loading: true, error: null });
    try {
      const formData = new FormData();

      if (statusData.file) {
        formData.append("media", statusData.file);
      }

      if (statusData.content?.trim()) {
        formData.append("content", statusData.content);
      }

      const { data } = await axiosInstance.post("/status", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      // Add to status in local state
      if (data.data) {
        set((state) => ({
          statuses: state.statuses.some((s) => s._id === data.data._id)
            ? state.statuses
            : [data.data, ...state.statuses],
          loading: false,
        }));
      } else {
        set({ loading: false });
      }

      return data.data;
    } catch (error) {
      console.error("Error creating status", error);
      set({
        error: error?.response?.data?.message || error.message,
        loading: false,
      });
      throw error;
    }
  },

  // View status (and optimistically mark viewed locally so story rings update immediately)
  viewStatus: async (statusId, viewerId = null) => {
    if (!statusId) return;
    if (viewerId) {
      set((state) => ({
        statuses: state.statuses.map((s) => {
          if (s._id !== statusId) return s;
          const already = (s.viewers || []).some(
            (v) => String(v?._id || v) === String(viewerId),
          );
          if (already) return s;
          return { ...s, viewers: [...(s.viewers || []), { _id: viewerId }] };
        }),
      }));
    }
    try {
      await axiosInstance.put(`/status/${statusId}/view`);
    } catch (error) {
      set({ error: error?.response?.data?.message || error.message });
    }
  },

  // React to a story with an emoji
  reactToStatus: async (statusId, emoji, currentUser = null) => {
    if (!statusId || !emoji) return;
    if (currentUser?._id) {
      set((state) => ({
        statuses: state.statuses.map((s) => {
          if (s._id !== statusId) return s;
          const existing = s.reactions || [];
          const idx = existing.findIndex(
            (r) => String(r.user?._id || r.user) === String(currentUser._id),
          );
          const entry = {
            user: {
              _id: currentUser._id,
              username: currentUser.username,
              profilePicture: currentUser.profilePicture,
            },
            emoji,
            createdAt: new Date().toISOString(),
          };
          const nextReactions =
            idx > -1
              ? existing.map((r, i) => (i === idx ? entry : r))
              : [...existing, entry];
          return { ...s, reactions: nextReactions };
        }),
      }));
    }
    try {
      const { data } = await axiosInstance.post(`/status/${statusId}/react`, {
        emoji,
      });
      if (data?.data?.reactions) {
        set((state) => ({
          statuses: state.statuses.map((s) =>
            s._id === statusId ? { ...s, reactions: data.data.reactions } : s,
          ),
        }));
      }
    } catch (error) {
      set({ error: error?.response?.data?.message || error.message });
    }
  },

  // Delete status
  deleteStatus: async (statusId) => {
    set({ loading: true, error: null });
    try {
      await axiosInstance.delete(`/status/${statusId}`);
      set((state) => ({
        statuses: state.statuses.filter((s) => s._id !== statusId),
        loading: false,
      }));
    } catch (error) {
      console.error("Error deleting status", error);
      set({
        error: error?.response?.data?.message || error.message,
        loading: false,
      });
      throw error;
    }
  },

  // Get status viewers
  getStatusViewers: async (statusId) => {
    try {
      const { data } = await axiosInstance.get(`/status/${statusId}/viewers`);
      return data.data;
    } catch (error) {
      console.error("Error getting status viewers", error);
      set({
        error: error?.response?.data?.message || error.message,
        loading: false,
      });
      throw error;
    }
  },

  // Helper function for grouped status
  getGroupedStatus: () => {
    const { statuses } = get();
    return statuses.reduce((acc, status) => {
      const statusUserId = status.user?._id;
      if (!statusUserId) return acc;

      if (!acc[statusUserId]) {
        acc[statusUserId] = {
          id: statusUserId,
          name: status?.user?.username,
          avatar: status?.user?.profilePicture,
          statuses: [],
        };
      }

      acc[statusUserId].statuses.push({
        id: status._id,
        media: status.content,
        contentType: status.contentType,
        timestamp: status.createdAt,
        viewers: status.viewers || [],
        reactions: status.reactions || [],
      });
      return acc;
    }, {});
  },

  getUserStatuses: (userId) => {
    const groupedStatus = get().getGroupedStatus();
    return userId ? groupedStatus[userId] : null;
  },

  getOtherStatuses: (userId) => {
    const groupedStatus = get().getGroupedStatus();
    return Object.values(groupedStatus).filter(
      (contact) => contact.id !== userId,
    );
  },

  getContactStoryMeta: (contactId, currentUserId) => {
    if (!contactId) {
      return { hasStory: false, hasUnviewed: false, count: 0, grouped: null };
    }
    const grouped = get().getGroupedStatus()[contactId] || null;
    if (!grouped || !grouped.statuses?.length) {
      return { hasStory: false, hasUnviewed: false, count: 0, grouped: null };
    }
    const hasUnviewed = grouped.statuses.some(
      (st) =>
        !(st.viewers || []).some(
          (v) => String(v?._id || v) === String(currentUserId),
        ),
    );
    return {
      hasStory: true,
      hasUnviewed,
      count: grouped.statuses.length,
      grouped,
    };
  },

  openStoryViewer: (contactId, currentUserId = null) => {
    const grouped = get().getGroupedStatus()[contactId];
    if (!grouped || !grouped.statuses?.length) return;
    // Jump to first unviewed story if available, otherwise start from 0
    const firstUnviewedIdx = currentUserId
      ? grouped.statuses.findIndex(
          (st) =>
            !(st.viewers || []).some(
              (v) => String(v?._id || v) === String(currentUserId),
            ),
        )
      : 0;
    const startIdx = firstUnviewedIdx >= 0 ? firstUnviewedIdx : 0;
    set({ activeStoryUserId: contactId, activeStoryIndex: startIdx });
    const firstStory = grouped.statuses[startIdx];
    if (firstStory?.id) {
      get().viewStatus(firstStory.id, currentUserId);
    }
  },

  closeStoryViewer: () =>
    set({ activeStoryUserId: null, activeStoryIndex: 0 }),

  nextStory: (currentUserId = null) => {
    const { activeStoryUserId, activeStoryIndex } = get();
    if (!activeStoryUserId) return;
    const grouped = get().getGroupedStatus()[activeStoryUserId];
    if (!grouped || activeStoryIndex >= grouped.statuses.length - 1) {
      set({ activeStoryUserId: null, activeStoryIndex: 0 });
      return;
    }
    const nextIdx = activeStoryIndex + 1;
    set({ activeStoryIndex: nextIdx });
    const nextItem = grouped.statuses[nextIdx];
    if (nextItem?.id) {
      get().viewStatus(nextItem.id, currentUserId);
    }
  },

  prevStory: () => {
    const { activeStoryIndex } = get();
    if (activeStoryIndex > 0) {
      set({ activeStoryIndex: activeStoryIndex - 1 });
    }
  },

  // Clear error
  clearError: () => set({ error: null }),

  // Reset store
  reset: () =>
    set({
      statuses: [],
      loading: false,
      error: null,
      activeStoryUserId: null,
      activeStoryIndex: 0,
    }),
}));

export default useStatusStore;
