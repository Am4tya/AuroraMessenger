import { create } from "zustand";
import { persist } from "zustand/middleware";

const useLayoutStore = create(
  persist(
    (set) => ({
      activeTab: "chats",
      selectedContact: null,
      setSelectedContact: (contact) => set({ selectedContact: contact }),
      setActiveTab: (tab) => set({ activeTab: tab }),
    }),
    {
      name: "layout-storage",
      getStorage: () => localStorage,
      partialize: (state) => ({ activeTab: state.activeTab }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        activeTab: persistedState?.activeTab ?? currentState.activeTab,
      }),
    },
  ),
);

export default useLayoutStore;
