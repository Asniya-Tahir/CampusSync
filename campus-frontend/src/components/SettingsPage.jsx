import { useState } from "react";
import { timeAgo } from "../lib/utils";
import { Icon, PageHeader, Panel, RolePill } from "./ui";

const PREF_ROWS = [
  {
    key: "approvals",
    title: "Approvals & Decisions",
    desc: "New requests assigned to you, coordinator forwarding, HOD approvals, rejections & correction remarks.",
    essentialInApp: true,
  },
  {
    key: "events",
    title: "Event Lifecycle",
    desc: "Status changes, rescheduling, and cancellations for events you organize or participate in.",
  },
  {
    key: "venue",
    title: "Venue & Bookings",
    desc: "Venue conflict explanations, booking status changes, and extension impacts.",
  },
  {
    key: "meetings",
    title: "Meeting Invitations & RSVPs",
    desc: "Invitations, attendee accept/decline responses, meeting rescheduling, and cancellations.",
  },
  {
    key: "setup",
    title: "Maintenance & Venue Setup",
    desc: "Assigned setup checklists, venue readiness progress, and setup completion updates.",
    essentialInApp: true,
  },
  {
    key: "reminders",
    title: "Pending & Upcoming Reminders",
    desc: "Alerts for pending approvals past threshold and reminders before approved events begin.",
  },
  {
    key: "system",
    title: "System & Account",
    desc: "Account onboarding and system-level notices.",
  },
];

export default function SettingsPage({ app }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);

  const prefs = draft ?? app.preferences ?? {};

  const toggle = (field) => {
    setDraft((p) => {
      const base = p ?? app.preferences ?? {};
      return { ...base, [field]: !base[field] };
    });
  };

  const setNum = (field, val) => {
    setDraft((p) => ({ ...(p ?? app.preferences ?? {}), [field]: val }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await app.savePreferences(prefs);
      setDraft(null);
    } finally {
      setSaving(false);
    }
  };

  const handleRuleSave = async (rule) => {
    await app.saveNotificationRule(rule.rule_key, {
      threshold_hours: rule.threshold_hours,
      repeat_interval_hours: rule.repeat_interval_hours,
      enabled: rule.enabled,
    });
  };

  const handleRunReminders = async () => {
    setRunningReminders(true);
    try {
      await app.runReminderSweep();
    } finally {
      setRunningReminders(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings & Notification Preferences"
        subtitle="Control how CampusSync delivers in-app and email notifications for your role."
      />

      <div className="settings-grid">
        <div className="stack">
          <Panel title="Account Profile" note="Verified from your authenticated CampusSync session.">
            <div className="profile-summary">
              <dl className="facts">
                <div>
                  <dt>Full Name</dt>
                  <dd>{app.user.full_name}</dd>
                </div>
                <div>
                  <dt>Registered Email</dt>
                  <dd>{app.user.email}</dd>
                </div>
                <div>
                  <dt>Role</dt>
                  <dd><RolePill role={app.role} /></dd>
                </div>
                <div>
                  <dt>Department</dt>
                  <dd>{app.userDepartment || "Institution / General"}</dd>
                </div>
              </dl>
              <div className={`smtp-banner ${app.smtpConfigured ? "ok" : "warn"}`}>
                <Icon name="mail" size={16} />
                <div>
                  <strong>
                    {app.smtpConfigured
                      ? "Email Service Active (SMTP Configured)"
                      : "Email Service Pending SMTP Configuration"}
                  </strong>
                  <p>
                    {app.smtpConfigured
                      ? `Email alerts are delivered directly to ${app.user.email} when enabled below.`
                      : "In-app notifications are fully active. Configure SMTP_HOST, SMTP_USER, and SMTP_PASS on the server to enable outbound emails."}
                  </p>
                </div>
              </div>
            </div>
          </Panel>

          <Panel
            title="Notification Preferences"
            note="In-app and email channels operate independently. Disabling optional alerts never bypasses approval rules."
          >
            {app.demo ? (
              <p className="muted pad">
                Sign in with your real email account to load and save database-backed preferences.
              </p>
            ) : (
              <form onSubmit={handleSave} className="prefs-form">
                <div className="prefs-table-wrap">
                  <table className="prefs-table">
                    <thead>
                      <tr>
                        <th>Notification Category</th>
                        <th>In-App</th>
                        <th>Email</th>
                      </tr>
                    </thead>
                    <tbody>
                      {PREF_ROWS.map((row) => {
                        const inAppCol = `in_app_${row.key}`;
                        const emailCol = `email_${row.key}`;
                        return (
                          <tr key={row.key}>
                            <td>
                              <strong>
                                {row.title}{" "}
                                {row.essentialInApp && <span className="pill grey">Workflow Core</span>}
                              </strong>
                              <small>{row.desc}</small>
                            </td>
                            <td>
                              <label className="switch">
                                <input
                                  type="checkbox"
                                  checked={Boolean(prefs[inAppCol])}
                                  onChange={() => toggle(inAppCol)}
                                />
                                <span>{prefs[inAppCol] ? "On" : "Off"}</span>
                              </label>
                            </td>
                            <td>
                              <label className="switch">
                                <input
                                  type="checkbox"
                                  checked={Boolean(prefs[emailCol])}
                                  onChange={() => toggle(emailCol)}
                                />
                                <span>{prefs[emailCol] ? "On" : "Off"}</span>
                              </label>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="prefs-timing">
                  <label className="field">
                    <span>Pending approval reminder threshold (hours)</span>
                    <input
                      type="number"
                      min="1"
                      max="168"
                      value={prefs.pending_reminder_hours ?? 24}
                      onChange={(e) => setNum("pending_reminder_hours", Number(e.target.value))}
                    />
                  </label>
                  <label className="field">
                    <span>Upcoming event reminder lead time (hours)</span>
                    <input
                      type="number"
                      min="1"
                      max="168"
                      value={prefs.event_reminder_hours ?? 24}
                      onChange={(e) => setNum("event_reminder_hours", Number(e.target.value))}
                    />
                  </label>
                </div>

                <div className="prefs-actions">
                  <button type="submit" className="btn primary" disabled={saving}>
                    {saving ? "Saving…" : "Save Preferences"}
                  </button>
                </div>
              </form>
            )}
          </Panel>
        </div>

        <div className="stack">
          {["Admin", "Coordinator", "HOD"].includes(app.role) && !app.demo && (
            <Panel
              title="Automated Reminder Rules"
              note="Configurable institution thresholds for pending approvals and upcoming events."
              action={
                <button
                  type="button"
                  className="btn small"
                  disabled={runningReminders}
                  onClick={handleRunReminders}
                >
                  <Icon name="refresh" size={14} /> {runningReminders ? "Running…" : "Run Check Now"}
                </button>
              }
            >
              <div className="rules-list">
                {app.notificationRules.map((rule) => (
                  <div key={rule.rule_key} className="rule-item">
                    <div className="rule-head">
                      <strong>{rule.label}</strong>
                      <span className={`pill ${rule.enabled ? "green" : "grey"}`}>
                        {rule.enabled ? "Enabled" : "Paused"}
                      </span>
                    </div>
                    <p className="muted">
                      Threshold: {rule.threshold_hours}h · Repeat interval: {rule.repeat_interval_hours}h
                    </p>
                    {app.role === "Admin" && (
                      <div className="rule-controls">
                        <label className="field">
                          <span>Threshold (h)</span>
                          <input
                            type="number"
                            min="1"
                            max="168"
                            defaultValue={rule.threshold_hours}
                            onBlur={(e) =>
                              handleRuleSave({ ...rule, threshold_hours: Number(e.target.value) })
                            }
                          />
                        </label>
                        <label className="field">
                          <span>Repeat (h)</span>
                          <input
                            type="number"
                            min="1"
                            max="168"
                            defaultValue={rule.repeat_interval_hours}
                            onBlur={(e) =>
                              handleRuleSave({ ...rule, repeat_interval_hours: Number(e.target.value) })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => handleRuleSave({ ...rule, enabled: !rule.enabled })}
                        >
                          {rule.enabled ? "Pause" : "Enable"}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Panel>
          )}

          {!app.demo && (
            <Panel
              title="Recent Email Delivery Audit"
              note="Tracks outbound email attempts independently of in-app alerts."
            >
              {app.emailLogs.length === 0 ? (
                <p className="muted pad">No email notifications logged yet.</p>
              ) : (
                <ul className="compact-list">
                  {app.emailLogs.slice(0, 8).map((log) => (
                    <li key={log.log_id}>
                      <div>
                        <strong>{log.subject}</strong>
                        <small>{log.recipient_email} · {log.category}</small>
                      </div>
                      <div className="audit-right">
                        <span
                          className={`pill ${
                            log.status === "sent"
                              ? "green"
                              : log.status === "failed"
                                ? "red"
                                : "amber"
                          }`}
                        >
                          {log.status.replace("_", " ")}
                        </span>
                        <time>{timeAgo(new Date(log.created_at).getTime())}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
