import axios from "axios";
import useUserStore from "../store/useUserStore";

export const resolveBackendBaseUrl = () => {
  const configured = (process.env.REACT_APP_API_URL || "")
    .trim()
    .replace(/\/+$/, "");

  const isConfiguredLocal =
    !configured ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);

  // In CRA development, route /api and /socket.io through the same origin via setupProxy.js.
  // This makes localhost, LAN IP (mobile Wi-Fi), and VS Code Port Forwarding / Dev Tunnels
  // all work seamlessly with a single forwarded port (3000) and zero CORS/cookie issues.
  if (process.env.NODE_ENV === "development" && isConfiguredLocal) {
    return "";
  }

  // If a production build is opened via LAN IP while REACT_APP_API_URL was left on localhost,
  // swap localhost for the active page hostname so mobile devices reach the host machine.
  if (typeof window !== "undefined" && isConfiguredLocal && configured) {
    const pageHost = window.location.hostname;
    if (pageHost && pageHost !== "localhost" && pageHost !== "127.0.0.1") {
      try {
        const parsed = new URL(configured);
        parsed.hostname = pageHost;
        return parsed.toString().replace(/\/+$/, "");
      } catch {
        return "";
      }
    }
  }

  return configured || "http://localhost:8000";
};

const backendBaseUrl = resolveBackendBaseUrl();
const apiUrl = `${backendBaseUrl}/api`;

const axiosInstance = axios.create({
  baseURL: apiUrl,
  withCredentials: true,
  timeout: 30000,
});

// Gracefully handle revoked or expired session cookies across all API calls
axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl = error?.config?.url || "";
    const isAuthEntryRoute =
      reqUrl.includes("/auth/login") ||
      reqUrl.includes("/auth/signup") ||
      reqUrl.includes("/auth/verify-otp") ||
      reqUrl.includes("/auth/check-auth");

    if (status === 401 && !isAuthEntryRoute) {
      const { isAuthenticated, clearUser } = useUserStore.getState();
      if (isAuthenticated) {
        clearUser();
      }
    }
    return Promise.reject(error);
  },
);

export default axiosInstance;
