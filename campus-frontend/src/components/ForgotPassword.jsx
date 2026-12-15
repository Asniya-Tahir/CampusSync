import { useEffect, useState } from "react";
import { request } from "../lib/api";
import { Icon } from "./ui";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function ForgotPassword({ initialEmail = "", onBack }) {
  const [step, setStep] = useState("request"); // "request" | "verify" | "reset" | "success"
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function sendOtp(e) {
    if (e) e.preventDefault();
    setError("");
    setInfo("");
    const normalized = email.trim();
    if (!EMAIL_REGEX.test(normalized)) {
      return setError("Enter a valid registered email address.");
    }

    setBusy(true);
    try {
      const data = await request("/api/auth/forgot-password", {
        method: "POST",
        body: { email: normalized },
      });
      setCooldown(Number(data?.cooldownSeconds || 60));
      setInfo(data?.message || "If an active account exists, a 6-digit verification code has been sent.");
      setStep("verify");
    } catch (err) {
      if (err?.data?.retryAfterSeconds) {
        setCooldown(Number(err.data.retryAfterSeconds));
      }
      setError(err.message || "Unable to send verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    const code = otp.trim();
    if (!/^\d{6}$/.test(code)) {
      return setError("Enter the 6-digit numeric verification code sent to your email.");
    }

    setBusy(true);
    try {
      const data = await request("/api/auth/verify-reset-otp", {
        method: "POST",
        body: { email: email.trim(), otp: code },
      });
      setResetToken(data.resetToken || "");
      setStep("reset");
    } catch (err) {
      setError(err.message || "Invalid or expired verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function submitNewPassword(e) {
    e.preventDefault();
    setError("");
    if (newPassword.length < 8) {
      return setError("New password must be at least 8 characters.");
    }
    if (newPassword !== confirmPassword) {
      return setError("New Password and Confirm Password must match.");
    }

    setBusy(true);
    try {
      await request("/api/auth/reset-password", {
        method: "POST",
        body: {
          email: email.trim(),
          resetToken,
          newPassword,
          confirmPassword,
        },
      });
      setStep("success");
    } catch (err) {
      setError(err.message || "Failed to reset password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="forgot-flow">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <button type="button" className="link-btn" onClick={() => onBack(email.trim())} disabled={busy}>
          ← Back to Login
        </button>
        <span className="pill grey">
          {step === "request" && "Step 1 of 3"}
          {step === "verify" && "Step 2 of 3"}
          {step === "reset" && "Step 3 of 3"}
          {step === "success" && "Completed"}
        </span>
      </div>

      {step === "request" && (
        <>
          <h2>Forgot Password</h2>
          <p className="auth-sub">
            Enter your registered CampusSync email address to receive a 6-digit verification code.
          </p>
          <form onSubmit={sendOtp} noValidate={false}>
            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@college.edu"
                autoComplete="email"
                required
              />
            </label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button type="submit" className="btn primary block" disabled={busy}>
              {busy ? "Sending code…" : "Send Verification Code"}
            </button>
          </form>
        </>
      )}

      {step === "verify" && (
        <>
          <h2>Verify Email OTP</h2>
          <p className="auth-sub">
            Enter the 6-digit code sent to <strong>{email.trim()}</strong>. Codes expire in 10 minutes.
          </p>
          {info && (
            <p className="hint" role="status" style={{ marginBottom: 12 }}>
              {info}
            </p>
          )}
          <form onSubmit={verifyOtp} noValidate={false}>
            <label className="field">
              <span>6-Digit Verification Code</span>
              <input
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                autoComplete="one-time-code"
                required
              />
            </label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button type="submit" className="btn primary block" disabled={busy}>
              {busy ? "Verifying…" : "Verify Email OTP"}
            </button>
          </form>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14 }}>
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setError("");
                setInfo("");
                setOtp("");
                setStep("request");
              }}
              disabled={busy}
            >
              Use different email
            </button>
            <button
              type="button"
              className="btn small"
              onClick={() => sendOtp()}
              disabled={busy || cooldown > 0}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend Code"}
            </button>
          </div>
        </>
      )}

      {step === "reset" && (
        <>
          <h2>Reset Password</h2>
          <p className="auth-sub">
            Create a strong new password for <strong>{email.trim()}</strong>. All older login sessions will be signed out.
          </p>
          <form onSubmit={submitNewPassword} noValidate={false}>
            <label className="field">
              <span>New Password</span>
              <span className="password-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </span>
            </label>
            <label className="field">
              <span>Confirm Password</span>
              <input
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
                required
              />
            </label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button type="submit" className="btn primary block" disabled={busy}>
              {busy ? "Updating Password…" : "Reset Password"}
            </button>
          </form>
        </>
      )}

      {step === "success" && (
        <div style={{ textAlign: "center", padding: "14px 4px" }}>
          <div style={{ display: "inline-flex", padding: 12, borderRadius: "999px", background: "var(--green-bg)", color: "var(--green)", marginBottom: 12 }}>
            <Icon name="checkCircle" size={28} />
          </div>
          <h2>Password Reset Successful</h2>
          <p className="auth-sub">
            Your password has been updated and previous login sessions were invalidated. Log in with your new password.
          </p>
          <button
            type="button"
            className="btn primary block"
            onClick={() => onBack(email.trim())}
          >
            Back to Login
          </button>
        </div>
      )}
    </div>
  );
}
