import React, { useEffect, useState } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { ProtectedRoute, PublicRoute } from "./Protected";
import Login from "./pages/user-login/Login";
import HomePage from "./components/HomePage";
import UserDetails from "./components/UserDetails";
import Status from "./pages/StatusSection/Status";
import Calls from "./pages/CallsSection/Calls";
import AuroraAi from "./pages/AiSection/AuroraAi";
import Setting from "./pages/SettingSection/Setting";
import VideoCallManager from "./pages/VideoCall/VideoCallManager";
import GroupCallModal from "./pages/VideoCall/GroupCallModal";
import StatusPreview from "./pages/StatusSection/StatusPreview";
import CookieNotice from "./components/CookieNotice";
import useUserStore from "./store/useUserStore";
import { useChatStore } from "./store/chatStore";
import useFriendStore from "./store/useFriendStore";
import useStatusStore from "./store/useStatusStore";
import useThemeStore from "./store/themeStore";
import { disconnectSocket, initializeSocket } from "./services/chat.service";

function App() {
  const { user } = useUserStore();
  const { theme } = useThemeStore();
  const [activeSocket, setActiveSocket] = useState(null);
  const { setCurrentUser, initE2EE, initsocketListners, cleanup } =
    useChatStore();
  const {
    initFriendSocketListeners,
    fetchFriendsOverview,
    cleanupFriends,
  } = useFriendStore();
  const {
    statuses,
    loading: statusLoading,
    activeStoryUserId,
    activeStoryIndex,
    fetchStatuses,
    initializeSocket: initStatusSocket,
    cleanupSocket: cleanupStatusSocket,
    reset: resetStatuses,
    getGroupedStatus,
    closeStoryViewer,
    nextStory,
    prevStory,
    deleteStatus,
  } = useStatusStore();

  const userId = user?._id || null;

  // Keep chatStore.currentUser synced when profile/privacy updates without reconnecting socket
  useEffect(() => {
    if (user?._id) {
      setCurrentUser(user);
    }
  }, [user, setCurrentUser]);

  // Only initialize/teardown Socket.IO & E2EE when the logged-in userId changes
  useEffect(() => {
    if (userId) {
      const socket = initializeSocket();
      setActiveSocket(socket || null);

      if (socket) {
        const currentUser = useUserStore.getState().user;
        setCurrentUser(currentUser);
        initE2EE(currentUser);
        initsocketListners();
        initFriendSocketListeners();
        initStatusSocket();
        fetchFriendsOverview();
        fetchStatuses();
      }
    } else {
      setActiveSocket(null);
    }
    return () => {
      cleanup();
      cleanupFriends();
      cleanupStatusSocket();
      resetStatuses();
      disconnectSocket();
      setActiveSocket(null);
    };
  }, [
    userId,
    setCurrentUser,
    initE2EE,
    initsocketListners,
    initFriendSocketListeners,
    initStatusSocket,
    fetchFriendsOverview,
    fetchStatuses,
    cleanup,
    cleanupFriends,
    cleanupStatusSocket,
    resetStatuses,
  ]);

  const activeStoryContact = activeStoryUserId
    ? getGroupedStatus()[activeStoryUserId] || null
    : null;
  // Keep activeStoryContact reactive when statuses update
  void statuses;

  return (
    <>
      <ToastContainer
        position="top-right"
        autoClose={3000}
        theme={theme === "dark" ? "dark" : "light"}
      />
      <Router>
        <Routes>
          <Route element={<PublicRoute />}>
            <Route path="/user-login" element={<Login />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/ai" element={<AuroraAi />} />
            <Route path="/calls" element={<Calls />} />
            <Route path="/user-profile" element={<UserDetails />} />
            <Route path="/status" element={<Status />} />
            <Route path="/setting" element={<Setting />} />
          </Route>
        </Routes>
      </Router>
      {user?._id && activeSocket && <VideoCallManager socket={activeSocket} />}
      {user?._id && activeSocket && <GroupCallModal socket={activeSocket} />}
      {activeStoryContact && (
        <StatusPreview
          contact={activeStoryContact}
          currentIndex={activeStoryIndex}
          onClose={closeStoryViewer}
          onNext={() => nextStory(user?._id)}
          onPrev={prevStory}
          onDelete={deleteStatus}
          theme={theme}
          currentUser={user}
          loading={statusLoading}
        />
      )}
      <CookieNotice />
    </>
  );
}

export default App;
