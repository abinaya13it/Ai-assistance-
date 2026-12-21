
async function sendMail({ to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;

  if (!apiKey || !from) {
    console.error("Resend configuration is missing.");
    return { delivered: false };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        html,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const result = await response.json();

    if (!response.ok) {
      console.error("Resend API error:", result);

      return {
        delivered: false,
        error: result.message || "Email sending failed",
      };
    }

    console.log("Email accepted by Resend:", result.id);

    return {
      delivered: true,
      id: result.id,
    };
  } catch (error) {
    console.error("Mailer error:", error.message);

    return {
      delivered: false,
      error: error.message,
    };
  }
}

async function sendVerificationEmail(to, verificationUrl) {
  return sendMail({
    to,
    subject: "Verify your MockInterview AI account",
    text: `Please verify your email using this link: ${verificationUrl}`,
    html: `
      <div style="font-family: Arial, sans-serif; padding: 20px;">
        <h2>Welcome to MockInterview AI!</h2>
        <p>Please verify your email address.</p>
        <a href="${verificationUrl}"
           style="background:#2563eb;color:white;padding:12px 20px;text-decoration:none;border-radius:6px;">
          Verify Email
        </a>
        <p>If you did not create this account, ignore this email.</p>
      </div>
    `,
  });
}

async function sendPasswordResetEmail(to, resetUrl) {
  return sendMail({
    to,
    subject: "Reset your MockInterview AI password",
    text: `Reset your password using this link: ${resetUrl}`,
    html: `
      <h2>Password Reset</h2>
      <p>Click below to reset your password.</p>
      <a href="${resetUrl}">Reset Password</a>
    `,
  });
}

async function sendSecurityAlertEmail(to, title, message) {
  return sendMail({
    to,
    subject: `Security Alert: ${title}`,
    text: `${title}\n\n${message}`,
    html: `<h2>${title}</h2><p>${message}</p>`,
  });
}

module.exports = {
  sendMail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendSecurityAlertEmail,
};
