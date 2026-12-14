import axios from "axios";
import useUserStore from "../store/useUserStore";

const apiUrl = `${(process.env.REACT_APP_API_URL || "http://localhost:8000")
  .trim()
  .replace(/\/+$/, "")}/api`;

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
