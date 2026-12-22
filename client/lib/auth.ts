const USER_KEY = "user";
const TOKEN_KEY = "auth_token";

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

export const getStoredToken = (): string | null => {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};

export const setStoredToken = (token: string): void => {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
};

export const removeStoredToken = (): void => {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
};

export const clearAuth = (): void => {
  removeStoredUser();
  removeStoredToken();
};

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
  if (
    hasAnyPermission(user, ["mentor:students_read", "mentor:feedback_write"]) ||
    user.role === "mentor"
  ) {
    return "/mentor";
  }
  return "/dashboard";
};
