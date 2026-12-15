import { useState } from "react";
import { ROLE_META } from "../lib/roles";
import ForgotPassword from "./ForgotPassword";
import { Icon, Logo } from "./ui";

const ROLE_ROWS = ["Faculty", "Coordinator", "HOD", "Admin", "Maintenance"];
const DEMO_ENABLED = import.meta.env.VITE_ENABLE_DEMO !== "false";
const ROLE_ICON = {
  Faculty: "calendar",
  Coordinator: "clipboard",
  HOD: "check",
  Admin: "shield",
  Maintenance: "wrench",
};
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function Auth({ app }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    departmentId: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) =>
    setForm((f) => ({ ...f, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
  };

  async function submit(e) {
    e.preventDefault();
    setError("");

    const emailTrimmed = form.email.trim();
    if (!emailTrimmed || (mode === "register" && !EMAIL_REGEX.test(emailTrimmed))) {
      return setError("Enter a valid email address (e.g., name@college.edu).");
    }

    if (mode === "register") {
      if (!form.fullName.trim()) return setError("Enter your full name.");
      if (form.password.length < 8) return setError("Use a password with at least 8 characters.");
      if (form.password !== form.confirmPassword) return setError("Password and Confirm Password must match.");
    }

    setBusy(true);
    try {
      if (mode === "login") await app.signIn({ ...form, remember: true });
      else await app.signUp(form);
    } catch (err) {
      setError(err.message || "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="auth-side">
        <div className="auth-brand">
          <Logo />
          <div>
            <span>CampusSync</span>
            <small>College Event &amp; Meeting Suite</small>
          </div>
        </div>

        <div className="auth-pitch">
          <span className="auth-kicker">
            <Icon name="sparkles" size={14} /> Role-Based Academic Operations
          </span>
          <h1>Every campus event, meeting &amp; venue in sync.</h1>
          <p>
            Real-time approvals, venue clash prevention, maintenance task routing, and role-based
            in-app &amp; email notifications.
          </p>

          <ul className="role-list">
            {ROLE_ROWS.map((r) => (
              <li key={r}>
                <span className={`role-ico ${ROLE_META[r].tone}`}>
                  <Icon name={ROLE_ICON[r]} size={16} />
                </span>
                <div>
                  <strong>{ROLE_META[r].label}</strong>
                  <span>{ROLE_META[r].summary}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="auth-foot">
          <span>Multi-Stage Approval Workflow · Persistent In-App &amp; Email Notifications</span>
        </div>
      </section>

      <section className="auth-main">
        <div className="auth-card">
          <div className="auth-mobile-brand">
            <Logo />
            <span>CampusSync</span>
          </div>

          {mode === "forgot" ? (
            <ForgotPassword
              initialEmail={form.email}
              onBack={(returnedEmail) => {
                if (returnedEmail) setForm((f) => ({ ...f, email: returnedEmail, password: "" }));
                switchMode("login");
              }}
            />
          ) : (
            <>
              <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "login"}
                  className={mode === "login" ? "active" : ""}
                  onClick={() => switchMode("login")}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "register"}
                  className={mode === "register" ? "active" : ""}
                  onClick={() => switchMode("register")}
                >
                  Create Account
                </button>
              </div>

              <h2>{mode === "login" ? "Sign in with your email" : "Register your account"}</h2>
              <p className="auth-sub">
                {mode === "login"
                  ? "Use your registered email to access live events, meetings, and notifications."
                  : "Use your real email address to receive workflow and event notifications."}
              </p>

              <form onSubmit={submit} noValidate={false}>
                {mode === "register" && (
                  <label className="field">
                    <span>Full name</span>
                    <input
                      value={form.fullName}
                      onChange={set("fullName")}
                      placeholder="Enter your full name"
                      autoComplete="name"
                      required
                    />
                  </label>
                )}

                <label className="field">
                  <span>Email address</span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={set("email")}
                    placeholder="name@college.edu"
                    autoComplete="email"
                    required
                  />
                </label>

                <label className="field">
                  <span>Password</span>
                  <span className="password-wrap">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={form.password}
                      onChange={set("password")}
                      placeholder={mode === "register" ? "Minimum 8 characters" : "Enter your password"}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      required
                    />
                    <button type="button" className="link-btn" onClick={() => setShowPassword(!showPassword)}>
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </span>
                </label>

                {mode === "login" && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -8, marginBottom: 14 }}>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => switchMode("forgot")}
                    >
                      Forgot Password?
                    </button>
                  </div>
                )}

                {mode === "register" && (
                  <>
                    <label className="field">
                      <span>Confirm Password</span>
                      <input
                        type={showPassword ? "text" : "password"}
                        value={form.confirmPassword}
                        onChange={set("confirmPassword")}
                        placeholder="Re-enter your password"
                        autoComplete="new-password"
                        required
                      />
                    </label>
                    <label className="field">
                      <span>Department (optional)</span>
                      <select value={form.departmentId} onChange={set("departmentId")}>
                        <option value="">Not listed</option>
                        {app.departments.map((d) => (
                          <option key={d.department_id} value={d.department_id}>
                            {d.department_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="hint">
                      All public registrations start with the Faculty role. An Admin can assign Coordinator, HOD, Maintenance, or Admin roles after registration.
                    </p>
                  </>
                )}

                {error && (
                  <div className="form-error" role="alert">
                    {error}
                  </div>
                )}

                <button type="submit" className="btn primary block" disabled={busy}>
                  {busy ? "Please wait…" : mode === "login" ? "Login" : "Create Account"}
                </button>
              </form>
            </>
          )}

          {DEMO_ENABLED && app.api === "offline" && (
            <div className="demo-box offline-highlight">
              <div className="demo-head">
                <strong>Backend Server Unreachable</strong>
                <span className="api-pill offline">
                  <i /> Offline
                </span>
              </div>
              <p>
                Local UI preview only — does not read or modify production database records:
              </p>
              <div className="demo-roles">
                {ROLE_ROWS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="btn small demo-role-btn"
                    onClick={() => app.enterDemo(r)}
                  >
                    <Icon name={ROLE_ICON[r]} size={14} />
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}

          {DEMO_ENABLED && app.api !== "offline" && (
            <details className="demo-box">
              <summary className="demo-head" style={{ cursor: "pointer" }}>
                <strong>Optional Demo Preview</strong>
                <span className="api-pill online">
                  <i /> Isolated
                </span>
              </summary>
              <p>
                Preview any role workspace locally without touching live Neon database records.
              </p>
              <div className="demo-roles">
                {ROLE_ROWS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className="btn small demo-role-btn"
                    onClick={() => app.enterDemo(r)}
                  >
                    <Icon name={ROLE_ICON[r]} size={14} />
                    {r}
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      </section>
    </main>
  );
}
