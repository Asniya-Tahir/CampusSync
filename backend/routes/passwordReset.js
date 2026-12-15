const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../db/pool");
const { sendEmailNotification } = require("../services/emailService");
const { notifyUsers } = require("../services/notificationService");

const router = express.Router();

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const OTP_REGEX = /^\d{6}$/;

const OTP_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;
const RATE_WINDOW_MINUTES = 15;
const MAX_REQUESTS_PER_EMAIL = 5;
const MAX_REQUESTS_PER_IP = 10;
const MAX_VERIFY_PER_EMAIL = 10;
const MAX_VERIFY_PER_IP = 20;

const GENERIC_OTP_SENT_MSG =
  "If an active account exists with that email address, a 6-digit verification code has been sent.";

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim().slice(0, 90);
  }
  return String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 90);
}

function hashSecret(value, salt = "") {
  const hmacKey = `${process.env.JWT_SECRET || "campussync-fallback"}:${salt}`;
  return crypto.createHmac("sha256", hmacKey).update(String(value)).digest("hex");
}

function constantTimeMatch(aHex, bHex) {
  if (!aHex || !bHex) return false;
  const a = Buffer.from(String(aHex), "hex");
  const b = Buffer.from(String(bHex), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function checkAndRecordRateLimit(bucketKey, actionType, maxCount) {
  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS cnt
     FROM public.otp_rate_limits
     WHERE bucket_key = $1
       AND action_type = $2
       AND created_at > NOW() - ($3 || ' minutes')::interval`,
    [bucketKey, actionType, RATE_WINDOW_MINUTES]
  );
  if ((countRes.rows[0]?.cnt || 0) >= maxCount) {
    return false;
  }
  await pool.query(
    `INSERT INTO public.otp_rate_limits (bucket_key, action_type) VALUES ($1, $2)`,
    [bucketKey, actionType]
  );
  return true;
}

router.post("/auth/forgot-password", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ message: "Please enter a valid email address." });
    }

    const clientIp = getClientIp(req);
    const ipOk = await checkAndRecordRateLimit(`ip:${clientIp}`, "request", MAX_REQUESTS_PER_IP);
    const emailOk = await checkAndRecordRateLimit(`email:${email}`, "request", MAX_REQUESTS_PER_EMAIL);
    if (!ipOk || !emailOk) {
      return res.status(429).json({
        message: "Too many verification code requests. Please try again after 15 minutes.",
      });
    }

    const userRes = await pool.query(
      `SELECT user_id, full_name, email, role, is_demo, COALESCE(is_active, true) AS is_active
       FROM public.users
       WHERE LOWER(email) = $1`,
      [email]
    );
    const user = userRes.rows[0];

    // Never reveal whether an email exists or is active/demo
    if (!user || user.is_demo || user.is_active === false) {
      return res.json({
        message: GENERIC_OTP_SENT_MSG,
        cooldownSeconds: RESEND_COOLDOWN_SECONDS,
        expiresMinutes: OTP_EXPIRY_MINUTES,
      });
    }

    const cooldownRes = await pool.query(
      `SELECT GREATEST(0, CEIL(EXTRACT(EPOCH FROM (resend_available_at - CURRENT_TIMESTAMP))))::int AS wait_sec
       FROM public.password_reset_otps
       WHERE user_id = $1 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP
       ORDER BY otp_id DESC
       LIMIT 1`,
      [user.user_id]
    );
    const waitSec = cooldownRes.rows[0]?.wait_sec || 0;
    if (waitSec > 0) {
      return res.status(429).json({
        message: `Please wait ${waitSec}s before requesting a new verification code.`,
        retryAfterSeconds: waitSec,
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString("hex");
    const otpHash = hashSecret(otp, salt);

    await pool.query(
      `UPDATE public.password_reset_otps
       SET used_at = CURRENT_TIMESTAMP
       WHERE user_id = $1 AND used_at IS NULL`,
      [user.user_id]
    );

    await pool.query(
      `INSERT INTO public.password_reset_otps
        (user_id, email, otp_hash, otp_salt, max_attempts, expires_at, resend_available_at, request_ip)
       VALUES (
         $1,
         $2,
         $3,
         $4,
         $5,
         CURRENT_TIMESTAMP + ($6 || ' minutes')::interval,
         CURRENT_TIMESTAMP + ($7 || ' seconds')::interval,
         $8
       )`,
      [
        user.user_id,
        user.email,
        otpHash,
        salt,
        MAX_OTP_ATTEMPTS,
        OTP_EXPIRY_MINUTES,
        RESEND_COOLDOWN_SECONDS,
        clientIp,
      ]
    );

    await sendEmailNotification({
      to: user.email,
      recipientName: user.full_name,
      subject: "Password Reset Verification Code",
      category: "Security",
      triggerStatus: "6-Digit OTP",
      description:
        "Use the one-time verification code below to reset your CampusSync password. If you did not request this reset, you can safely ignore this email.",
      details: [
        { label: "Verification Code", value: otp },
        { label: "Valid For", value: `${OTP_EXPIRY_MINUTES} minutes` },
        { label: "Account Role", value: user.role },
      ],
      actionUrl: "/",
      actionLabel: "Return to CampusSync",
    });

    return res.json({
      message: GENERIC_OTP_SENT_MSG,
      cooldownSeconds: RESEND_COOLDOWN_SECONDS,
      expiresMinutes: OTP_EXPIRY_MINUTES,
    });
  } catch (err) {
    console.error("Forgot password OTP error:", err.message);
    return res.status(500).json({ message: "Unable to process password reset request right now." });
  }
});

router.post("/auth/verify-reset-otp", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const otp = String(req.body?.otp || "").trim();

    if (!EMAIL_REGEX.test(email) || !OTP_REGEX.test(otp)) {
      return res.status(400).json({
        message: "Enter a valid email address and 6-digit verification code.",
      });
    }

    const clientIp = getClientIp(req);
    const ipOk = await checkAndRecordRateLimit(`ip:${clientIp}`, "verify", MAX_VERIFY_PER_IP);
    const emailOk = await checkAndRecordRateLimit(`email:${email}`, "verify", MAX_VERIFY_PER_EMAIL);
    if (!ipOk || !emailOk) {
      return res.status(429).json({
        message: "Too many verification attempts. Please wait 15 minutes and try again.",
      });
    }

    const otpRes = await pool.query(
      `SELECT *,
              (expires_at <= CURRENT_TIMESTAMP) AS is_expired
       FROM public.password_reset_otps
       WHERE LOWER(email) = $1
       ORDER BY otp_id DESC
       LIMIT 1`,
      [email]
    );
    const record = otpRes.rows[0];

    if (!record || record.used_at !== null) {
      return res.status(400).json({
        message: "Invalid or already-used verification code. Please request a new code.",
      });
    }
    if (record.is_expired) {
      return res.status(400).json({
        message: "Verification code has expired. Please request a new code.",
      });
    }
    if (record.attempts >= record.max_attempts) {
      await pool.query(
        `UPDATE public.password_reset_otps SET used_at = CURRENT_TIMESTAMP WHERE otp_id = $1 AND used_at IS NULL`,
        [record.otp_id]
      );
      return res.status(429).json({
        message: "Too many incorrect attempts. Please request a new verification code.",
      });
    }

    const candidateHash = hashSecret(otp, record.otp_salt);
    if (!constantTimeMatch(candidateHash, record.otp_hash)) {
      const nextAttempts = record.attempts + 1;
      const locked = nextAttempts >= record.max_attempts;
      await pool.query(
        `UPDATE public.password_reset_otps
         SET attempts = $1,
             used_at = CASE WHEN $2 THEN CURRENT_TIMESTAMP ELSE used_at END
         WHERE otp_id = $3`,
        [nextAttempts, locked, record.otp_id]
      );
      const remaining = Math.max(0, record.max_attempts - nextAttempts);
      return res.status(locked ? 429 : 400).json({
        message: locked
          ? "Maximum verification attempts exceeded. Please request a new verification code."
          : `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
      });
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenHash = hashSecret(resetToken, record.otp_salt);

    const consumeRes = await pool.query(
      `UPDATE public.password_reset_otps
       SET used_at = CURRENT_TIMESTAMP,
           reset_token_hash = $1,
           reset_token_expires_at = CURRENT_TIMESTAMP + INTERVAL '10 minutes'
       WHERE otp_id = $2
         AND used_at IS NULL
         AND expires_at > CURRENT_TIMESTAMP
       RETURNING otp_id`,
      [resetTokenHash, record.otp_id]
    );
    if (consumeRes.rows.length === 0) {
      return res.status(400).json({
        message: "Verification code is no longer valid. Please request a new code.",
      });
    }

    return res.json({
      message: "Email verified successfully. Enter your new password.",
      resetToken,
    });
  } catch (err) {
    console.error("Verify OTP error:", err.message);
    return res.status(500).json({ message: "Unable to verify code. Please try again." });
  }
});

router.post("/auth/reset-password", async (req, res) => {
  const client = await pool.connect();
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const resetToken = String(req.body?.resetToken || "").trim();
    const newPassword = String(req.body?.newPassword || "");
    const confirmPassword = String(req.body?.confirmPassword || "");

    if (!EMAIL_REGEX.test(email) || !resetToken) {
      return res.status(400).json({ message: "Valid reset verification session is required." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: "New password must be at least 8 characters." });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: "New Password and Confirm Password must match." });
    }

    const clientIp = getClientIp(req);
    const ipOk = await checkAndRecordRateLimit(`ip:${clientIp}`, "reset", MAX_VERIFY_PER_IP);
    const emailOk = await checkAndRecordRateLimit(`email:${email}`, "reset", MAX_VERIFY_PER_EMAIL);
    if (!ipOk || !emailOk) {
      return res.status(429).json({
        message: "Too many reset attempts. Please try again later.",
      });
    }

    await client.query("BEGIN");

    const latestRes = await client.query(
      `SELECT otp_id, user_id, otp_salt, reset_token_hash, reset_token_expires_at, reset_used_at,
              (reset_token_expires_at <= CURRENT_TIMESTAMP) AS is_reset_expired
       FROM public.password_reset_otps
       WHERE LOWER(email) = $1
         AND used_at IS NOT NULL
         AND reset_token_hash IS NOT NULL
       ORDER BY otp_id DESC
       LIMIT 1
       FOR UPDATE`,
      [email]
    );
    const rec = latestRes.rows[0];
    if (
      !rec ||
      rec.reset_used_at !== null ||
      !rec.reset_token_expires_at ||
      rec.is_reset_expired
    ) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        message: "Reset session has expired or was already used. Please verify a new code.",
      });
    }

    const expectedHash = hashSecret(resetToken, rec.otp_salt);
    if (!constantTimeMatch(expectedHash, rec.reset_token_hash)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: "Invalid password reset session." });
    }

    const userRes = await client.query(
      `SELECT user_id, full_name, email, role, is_demo, COALESCE(is_active, true) AS is_active
       FROM public.users
       WHERE user_id = $1`,
      [rec.user_id]
    );
    const user = userRes.rows[0];
    if (!user || user.is_demo || user.is_active === false) {
      await client.query("ROLLBACK");
      return res.status(403).json({ message: "This account is not eligible for password reset." });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await client.query(
      `UPDATE public.password_reset_otps
       SET reset_used_at = CURRENT_TIMESTAMP
       WHERE otp_id = $1`,
      [rec.otp_id]
    );

    // Update ONLY password_hash + session token_version (preserve email, role, department, status)
    await client.query(
      `UPDATE public.users
       SET password_hash = $1,
           token_version = COALESCE(token_version, 1) + 1,
           password_changed_at = CURRENT_TIMESTAMP
       WHERE user_id = $2`,
      [passwordHash, user.user_id]
    );

    await client.query("COMMIT");

    await notifyUsers({
      recipientIds: [user.user_id],
      title: "Password Changed Successfully",
      message:
        "Your CampusSync password was updated and all previous login sessions have been signed out. If this was not you, contact an Administrator immediately.",
      category: "System",
      notificationType: "System",
      actionUrl: "/",
      dedupKey: `pw-reset:${user.user_id}:${rec.otp_id}`,
      essential: true,
      emailSubject: "CampusSync Password Changed",
      emailTriggerStatus: "Password Updated",
      emailDetails: [
        { label: "Account", value: user.email },
        { label: "Role", value: user.role },
        { label: "Action", value: "Password reset verified via Email OTP" },
      ],
    });

    return res.json({
      message: "Password reset successful. Please log in with your new password.",
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Reset password error:", err.message);
    return res.status(500).json({ message: "Failed to reset password. Please try again." });
  } finally {
    client.release();
  }
});

module.exports = router;
