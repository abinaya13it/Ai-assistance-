const nodemailer = require("nodemailer");

let cachedTransporter = null;

function isSmtpConfigured() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  return Boolean(
    host &&
      user &&
      pass &&
      !host.includes("example.com") &&
      !user.includes("your-email") &&
      !pass.includes("your-app-password"),
  );
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;
  if (!isSmtpConfigured()) return null;

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return cachedTransporter;
}

async function sendMail({ to, subject, text, html }) {
  const from = process.env.MAIL_FROM || "MockInterview AI <no-reply@mockinterview.local>";
  const transporter = getTransporter();

  if (!transporter) {
    if (process.env.NODE_ENV !== "test") {
      console.info(`[Mailer:dev] Skipped SMTP send to ${to} — "${subject}"`);
    }
    return { delivered: false, skipped: true };
  }

  try {
    await transporter.sendMail({ from, to, subject, text, html });
    return { delivered: true };
  } catch (err) {
    console.error("Mailer send error:", err.message);
    return { delivered: false, error: err.message };
  }
}

async function sendVerificationEmail(to, verificationUrl) {
  return sendMail({
    to,
    subject: "Verify your MockInterview AI email address",
    text: `Verify your account by visiting: ${verificationUrl} (valid for 24 hours).`,
    html: `<p>Welcome to <strong>MockInterview AI</strong>.</p><p>Verify your email address by clicking <a href="${verificationUrl}">here</a>. This link expires in 24 hours.</p>`,
  });
}

async function sendPasswordResetEmail(to, resetUrl) {
  return sendMail({
    to,
    subject: "Reset your MockInterview AI password",
    text: `Reset your password using this 15-minute link: ${resetUrl}`,
    html: `<p>A password reset was requested for your <strong>MockInterview AI</strong> account.</p><p><a href="${resetUrl}">Reset Password</a> (expires in 15 minutes).</p>`,
  });
}

async function sendSecurityAlertEmail(to, title, message) {
  return sendMail({
    to,
    subject: `Security Alert: ${title}`,
    text: `${title}\n\n${message}`,
    html: `<p><strong>${title}</strong></p><p>${message}</p>`,
  });
}

module.exports = {
  sendMail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendSecurityAlertEmail,
};
