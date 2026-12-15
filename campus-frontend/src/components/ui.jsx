import { useEffect, useState } from "react";
import { MEETING_TONE, STATUS } from "../lib/events";
import { ROLE_META } from "../lib/roles";

const PATHS = {
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  calendar: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  users: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14a6.5 6.5 0 013.5 6",
  building: "M4 21V5a1 1 0 011-1h9a1 1 0 011 1v16M15 9h4a1 1 0 011 1v11M3 21h18M8 8h3M8 12h3M8 16h3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  checkCircle: "M12 22a10 10 0 100-20 10 10 0 000 20zM9 12l2 2 4-4",
  xCircle: "M12 22a10 10 0 100-20 10 10 0 000 20zM15 9l-6 6M9 9l6 6",
  clipboard: "M9 4h6a1 1 0 011 1v1H8V5a1 1 0 011-1zM8 6H6a1 1 0 00-1 1v13a1 1 0 001 1h12a1 1 0 001-1V7a1 1 0 00-1-1h-2M9 14l2 2 4-4",
  bell: "M6 16v-5a6 6 0 1112 0v5l1.5 2h-15zM10 20a2 2 0 004 0",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  moon: "M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z",
  sun: "M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  logout: "M10 4H6a1 1 0 00-1 1v14a1 1 0 001 1h4M15 8l4 4-4 4M19 12H9",
  pin: "M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
  wrench: "M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z",
  menu: "M4 7h16M4 12h16M4 17h16",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  alert: "M12 4l9 16H3zM12 10v4M12 17.5v.01",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
  activity: "M22 12h-4l-3 9L9 3l-3 9H2",
  layers: "M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5",
  sparkles: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM5 18l.8 2.2L8 21l-2.2.8L5 24l-.8-2.2L2 21l2.2-.8L5 18z",
  trending: "M23 6l-9.5 9.5-5-5L1 18M17 6h6v6",
  refresh: "M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15",
  sliders: "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
  mail: "M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2zM22 6l-10 7L2 6",
  info: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 16v-4M12 8h.01",
  table: "M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5zM3 9h18M9 21V9",
};

export function Icon({ name, size = 18 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name] || PATHS.grid} />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="brand-mark">
      <img src="/campussync-mark.png" alt="CampusSync logo" />
    </div>
  );
}

export function StatusPill({ status }) {
  const s = STATUS[status] || STATUS.coordinator_review;
  return (
    <span className={`pill ${s.tone}`}>
      <i className="pill-dot" />
      {s.label}
    </span>
  );
}

export function MeetingPill({ status }) {
  return (
    <span className={`pill ${MEETING_TONE[status] || "grey"}`}>
      <i className="pill-dot" />
      {status}
    </span>
  );
}

export function RolePill({ role }) {
  const meta = ROLE_META[role] || ROLE_META.Faculty;
  return <span className={`pill ${meta.tone}`}>{meta.label}</span>;
}

export function ApprovalStepper({ status }) {
  const rejected = status === "rejected" || status === "cancelled";
  const currentStep = STATUS[status]?.step ?? 1;
  const steps = ["Submitted", "Coordinator", "HOD", "Confirmed"];

  return (
    <div className={`stepper ${rejected ? "rejected" : ""}`} aria-label="Approval progress">
      {steps.map((label, idx) => {
        const done = !rejected && currentStep > idx;
        const active = !rejected && currentStep === idx;
        const failed = rejected && idx === 1;
        return (
          <div
            key={label}
            className={`step-node ${done ? "done" : ""} ${active ? "active" : ""} ${failed ? "failed" : ""}`}
          >
            <span className="step-dot">
              {done ? <Icon name="check" size={11} /> : failed ? <Icon name="close" size={11} /> : idx + 1}
            </span>
            <span className="step-label">
              {failed ? (status === "cancelled" ? "Cancelled" : "Rejected") : active && status === "changes_requested" ? "Correction" : label}
            </span>
            {idx < steps.length - 1 && <span className="step-line" />}
          </div>
        );
      })}
    </div>
  );
}

export function ProgressBar({ value = 0, max = 100, tone = "indigo" }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`progress-fill ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function PageHeader({ title, subtitle, badge, actions }) {
  return (
    <div className="page-header">
      <div>
        <div className="page-title-row">
          <h1>{title}</h1>
          {badge}
        </div>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Panel({ title, note, action, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <header className="panel-head">
          <div>
            <h2>{title}</h2>
            {note && <p>{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, note, tone = "indigo", icon }) {
  return (
    <div className={`stat ${tone}`}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon && (
          <span className={`stat-icon ${tone}`}>
            <Icon name={icon} size={17} />
          </span>
        )}
      </div>
      <strong className="stat-value">{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

export function Empty({ title, children, action, icon = "calendar" }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={22} />
      </div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Modal({ title, subtitle, onClose, wide, busy = false, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  return (
    <div
      className="backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <section
        className={`modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        aria-describedby={subtitle ? "modal-subtitle" : undefined}
      >
        <header className="modal-head">
          <div>
            <h2 id="modal-title">{title}</h2>
            {subtitle && <p id="modal-subtitle">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

/** Confirmation dialog, with an optional required reason (used for rejections). */
export function ConfirmDialog({ dialog, onClose }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const needsReason = Boolean(dialog.reasonLabel);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await dialog.onConfirm(reason);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={dialog.title} subtitle={dialog.body} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        {needsReason && (
          <div className="modal-body">
            <label className="field">
              <span>{dialog.reasonLabel}</span>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={dialog.reasonPlaceholder}
                disabled={busy}
                autoFocus
                required
              />
            </label>
          </div>
        )}
        <footer className="modal-foot">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className={`btn ${dialog.danger ? "danger" : "primary"}`}
            disabled={busy || (needsReason && !reason.trim())}
            autoFocus={!needsReason}
          >
            {busy ? "Please wait…" : dialog.confirmLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className={`toast ${toast.tone}`} role="status" aria-live="polite">
      <Icon name={toast.tone === "warn" ? "alert" : "checkCircle"} size={18} />
      <span>{toast.message}</span>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Dismiss message">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
