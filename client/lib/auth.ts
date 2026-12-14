const TOKEN_KEY = "token";
const USER_KEY = "user";

export interface PasswordPolicyStatus {
  passwordChangedAt: string;
  passwordAgeDays: number;
  passwordMaxAgeDays: number;
  daysUntilExpiry: number;
  isExpired: boolean;
  mustChangePassword: boolean;
}

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role?: string;
  permissions?: string[];
  isEmailVerified?: boolean;
  isActive?: boolean;
  securityAlertsCount?: number;
  passwordPolicyStatus?: PasswordPolicyStatus;
}

export const getToken = (): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
};

export const setToken = (token: string): void => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const removeToken = (): void => {
  localStorage.removeItem(TOKEN_KEY);
};

export const getStoredUser = (): StoredUser | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setStoredUser = (user: StoredUser): void => {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const removeStoredUser = (): void => {
  localStorage.removeItem(USER_KEY);
};

export const clearAuth = (): void => {
  removeToken();
  removeStoredUser();
};

export const isAuthenticated = (): boolean => !!getToken();

export const hasPermission = (
  user: StoredUser | null,
  permission: string,
): boolean => {
  if (!user) return false;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
};

export const hasAnyPermission = (
  user: StoredUser | null,
  permissions: string[],
): boolean => {
  if (!user) return false;
  return permissions.some((p) => hasPermission(user, p));
};

export const hasRole = (
  user: StoredUser | null,
  roles: string[],
): boolean => {
  if (!user) return false;
  const userRole = String(user.role || "student").toLowerCase();
  return roles.map((r) => r.toLowerCase()).includes(userRole);
};

export const getDefaultRouteForUser = (user: StoredUser | null): string => {
  if (!user) return "/login";
  if (user.passwordPolicyStatus?.mustChangePassword) return "/security?policy=expired";
  if (hasPermission(user, "admin:users_manage") || user.role === "admin") {
    return "/admin";
  }
  if (hasPermission(user, "mentor:feedback_write") || user.role === "mentor") {
    return "/mentor";
  }
  return "/dashboard";
};
