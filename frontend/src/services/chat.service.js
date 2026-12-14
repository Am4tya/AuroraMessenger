import { io } from "socket.io-client";
import useUserStore from "../store/useUserStore";

let socket = null;

export const initializeSocket = () => {
  const user = useUserStore.getState().user;

  if (socket) {
    if (socket.connected && user?._id) {
      socket.emit("user_connected", user._id);
    }
    return socket;
  }

  const BACKEND_URL = (
    process.env.REACT_APP_API_URL || "http://localhost:8000"
  )
    .trim()
    .replace(/\/+$/, "");

  socket = io(BACKEND_URL, {
    withCredentials: true,
    transports: ["websocket", "polling"],
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on("connect", () => {
    const currentUser = useUserStore.getState().user;
    if (currentUser?._id) {
      socket.emit("user_connected", currentUser._id);
    }
  });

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
