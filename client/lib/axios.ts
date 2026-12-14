import axios from "axios";

const axiosInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000",
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 15000,
});

axiosInstance.interceptors.request.use(
  (config) => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("token");
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const code = error.response?.data?.code;
    const reqUrl = String(error.config?.url || "");

    const isPublicAuthCall =
      reqUrl.includes("/api/auth/login") ||
      reqUrl.includes("/api/auth/register") ||
      reqUrl.includes("/api/auth/verify-email") ||
      reqUrl.includes("/api/auth/forgot-password") ||
      reqUrl.includes("/api/auth/reset-password") ||
      reqUrl.includes("/api/auth/change-password");

    if (status === 401 && !isPublicAuthCall && typeof window !== "undefined") {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      const reason = code === "SESSION_REVOKED" ? "?reason=session_revoked" : "";
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = `/login${reason}`;
      }
    }

    if (status === 403 && code === "ACCOUNT_SUSPENDED" && typeof window !== "undefined") {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login?reason=suspended";
      }
    }

    return Promise.reject(error);
  },
);

export default axiosInstance;
