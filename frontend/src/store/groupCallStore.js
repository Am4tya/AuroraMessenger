import { create } from "zustand";

const useGroupCallStore = create((set) => ({
  activeGroupCall: null, // { conversationId, callId, groupName, groupAvatar, callType, hostId }
  incomingGroupCall: null, // { conversationId, callId, groupName, groupAvatar, callType, callerName, callerAvatar }
  ongoingGroupCalls: {}, // { [conversationId]: { conversationId, callId, callType, groupName, groupAvatar, participantCount } }

  // Action hooks registered by mounted GroupCallModal
  startGroupCall: null,
  joinGroupCall: null,

  setActiveGroupCall: (activeGroupCall) => set({ activeGroupCall }),
  setIncomingGroupCall: (incomingGroupCall) => set({ incomingGroupCall }),
  dismissIncomingGroupCall: () => set({ incomingGroupCall: null }),

  setOngoingGroupCall: (conversationId, info) =>
    set((state) => {
      if (!conversationId) return state;
      const next = { ...state.ongoingGroupCalls };
      if (!info) {
        delete next[String(conversationId)];
      } else {
        next[String(conversationId)] = info;
      }
      return { ongoingGroupCalls: next };
    }),

  registerGroupCallHandlers: ({ startGroupCall, joinGroupCall }) =>
    set({ startGroupCall, joinGroupCall }),

  clearGroupCalls: () =>
    set({
      activeGroupCall: null,
      incomingGroupCall: null,
      ongoingGroupCalls: {},
    }),
}));

export default useGroupCallStore;
