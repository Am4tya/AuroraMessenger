import { io } from "socket.io-client";
import useUserStore from "../store/useUserStore";
import { resolveBackendBaseUrl } from "./url.service";

let socket = null;

export const initializeSocket = () => {
  const user = useUserStore.getState().user;

  if (socket) {
    if (socket.connected && user?._id) {
      socket.emit("user_connected", user._id);
    } else if (!socket.connected) {
      socket.connect();
    }
    return socket;
  }

  const backendBaseUrl = resolveBackendBaseUrl();
  const socketTarget =
    backendBaseUrl ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:8000");

  socket = io(socketTarget, {
    path: "/socket.io",
    withCredentials: true,
    // Dynamically include the logged-in userId on every connect & reconnect handshake
    auth: (cb) => {
      const currentUser = useUserStore.getState().user;
      cb({ userId: currentUser?._id || null });
    },
    transports: ["polling", "websocket"],
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  const syncUserPresence = () => {
    const currentUser = useUserStore.getState().user;
    if (currentUser?._id && socket?.connected) {
      socket.emit("user_connected", currentUser._id);
    }
  };

  socket.on("connect", syncUserPresence);
  socket.io.on("reconnect", syncUserPresence);

  socket.on("connect_error", (error) => {
    console.warn("Socket connection error:", error.message);
  });

  return socket;
};

export const getSocket = () => {
  if (!socket) {
    return initializeSocket();
  }
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
