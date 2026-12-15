const crypto = require("crypto");

const COMMON_WEAK_PASSWORDS = new Set([
  "password",
  "password123",
  "12345678",
  "qwerty123",
  "admin123",
  "letmein",
  "welcome1",
]);

function assertSecurityEnv() {
  const missing = [];
  if (!process.env.JWT_SECRET || !String(process.env.JWT_SECRET).trim()) {
    missing.push("JWT_SECRET");
  }
  if (!process.env.ENCRYPTION_KEY || !String(process.env.ENCRYPTION_KEY).trim()) {
    missing.push("ENCRYPTION_KEY");
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing required security environment variable(s): ${missing.join(", ")}`,
    );
  }
}

function getEncryptionKey() {
  assertSecurityEnv();
  return crypto
    .createHash("sha256")
    .update(String(process.env.ENCRYPTION_KEY))
    .digest();
}

function encryptText(plainText) {
  if (plainText === null || plainText === undefined) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plainText), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decryptText(payload) {
  if (!payload || typeof payload !== "string") return "";
  const parts = payload.split(":");
  if (parts.length !== 3) return "";
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function validatePasswordStrength(password = "", email = "") {
  const value = String(password);
  const errors = [];

  if (value.length < 8) {
    errors.push("at least 8 characters");
  }
  if (!/[A-Z]/.test(value)) {
    errors.push("one uppercase letter");
  }
  if (!/[a-z]/.test(value)) {
    errors.push("one lowercase letter");
  }
  if (!/[0-9]/.test(value)) {
    errors.push("one number");
  }
  if (!/[^A-Za-z0-9]/.test(value)) {
    errors.push("one special character");
  }
  if (COMMON_WEAK_PASSWORDS.has(value.toLowerCase())) {
    errors.push("not be a common password");
  }
  if (email) {
    const localPart = String(email).split("@")[0]?.toLowerCase();
    if (localPart && localPart.length >= 3 && value.toLowerCase().includes(localPart)) {
      errors.push("not contain your email username");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    message: errors.length
      ? `Password must include ${errors.join(", ")}.`
      : "Strong password",
  };
}

function parseDeviceInfo(req) {
  const ua = String(req.headers["user-agent"] || "Unknown Device");
  const forwarded = req.headers["x-forwarded-for"];
  const ip =
    (typeof forwarded === "string" && forwarded.split(",")[0]?.trim()) ||
    req.ip ||
    req.socket?.remoteAddress ||
    "127.0.0.1";

  let browser = "Unknown Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/Postman|curl|axios|node/i.test(ua)) browser = "API Client";

  let os = "Unknown OS";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iOS/i.test(ua)) os = "iOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  const deviceLabel = `${browser} on ${os}`;
  const deviceFingerprint = crypto
    .createHash("sha256")
    .update(`${browser}|${os}|${ua.slice(0, 120)}`)
    .digest("hex")
    .slice(0, 16);

  return {
    ipAddress: ip,
    userAgent: ua.slice(0, 300),
    deviceLabel,
    deviceFingerprint,
  };
}

module.exports = {
  assertSecurityEnv,
  encryptText,
  decryptText,
  generateSecureToken,
  hashToken,
  validatePasswordStrength,
  parseDeviceInfo,
};
