import { useMemo, useState } from "react";
import { Empty, Icon, Modal, PageHeader } from "./ui";

const STATUS_TONE = {
  Pending: "amber",
  Accepted: "blue",
  "In Progress": "cyan",
  Completed: "green",
  Rejected: "red",
};

const PRIORITY_TONE = {
  Low: "grey",
  Normal: "blue",
  High: "amber",
  Urgent: "red",
};

const CATEGORIES = [
  "General Maintenance",
  "AV / Projector",
  "Electrical",
  "Furniture / Seating",
  "Network / Wi-Fi",
  "AC / Ventilation",
];

const PRIORITIES = ["Low", "Normal", "High", "Urgent"];
const FILTERS = ["All", "Pending", "Accepted", "In Progress", "Completed", "Rejected"];

export default function MaintenancePage({ app }) {
  const [statusFilter, setStatusFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [form, setForm] = useState({
    venue_id: "",
    title: "",
    issue_category: "General Maintenance",
    priority: "Normal",
    description: "",
  });
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = ["Faculty", "Coordinator", "HOD", "Admin"].includes(app.role);
  const canProcess = ["Maintenance", "Admin"].includes(app.role);
  const requests = useMemo(() => app.maintenanceRequests || [], [app.maintenanceRequests]);

  const list = useMemo(() => {
    const q = (app.search || "").trim().toLowerCase();
    return requests
      .filter((r) => statusFilter === "All" || r.status === statusFilter)
      .filter(
        (r) =>
          !q ||
          `${r.title || ""} ${r.venue_name || ""} ${r.issue_category || ""} ${r.description || ""} ${r.requester_name || ""}`
            .toLowerCase()
            .includes(q)
      );
  }, [requests, statusFilter, app.search]);

  async function submitRequest(e) {
    e.preventDefault();
    setFormError("");
    if (!form.venue_id || !form.title.trim() || !form.description.trim()) {
      return setFormError("Select a venue, enter an issue title, and describe the problem.");
    }
    setSubmitting(true);
    try {
      await app.createMaintenanceRequest({
        venue_id: Number(form.venue_id),
        title: form.title.trim(),
        issue_category: form.issue_category,
        priority: form.priority,
        description: form.description.trim(),
      });
      setShowForm(false);
      setForm({
        venue_id: "",
        title: "",
        issue_category: "General Maintenance",
        priority: "Normal",
        description: "",
      });
    } catch (err) {
      setFormError(err.message || "Failed to submit maintenance request.");
    } finally {
      setSubmitting(false);
    }
  }

  async function setStatus(reqItem, status, remarks) {
    setBusyId(reqItem.request_id);
    try {
      await app.updateMaintenanceRequest(reqItem.request_id, { status, staff_remarks: remarks });
    } finally {
      setBusyId(null);
    }
  }

  function askReject(reqItem) {
    app.ask({
      title: "Reject Maintenance Request",
      body: `Provide a reason for rejecting "${reqItem.title}" (${reqItem.venue_name}).`,
      confirmLabel: "Reject Request",
      danger: true,
      reasonLabel: "Rejection Reason",
      reasonPlaceholder: "Explain why this request cannot be fulfilled or is duplicated…",
      onConfirm: (remarks) => setStatus(reqItem, "Rejected", remarks),
    });
  }

  return (
    <>
      <PageHeader
        title="Venue Maintenance Requests"
        subtitle={
          canProcess
            ? "Review reported venue issues, accept or reject requests, and update repair progress independently of event approvals."
            : "Submit venue maintenance issues and track maintenance team updates separately from event bookings."
        }
        actions={
          canSubmit && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setFormError("");
                setShowForm(true);
              }}
            >
              <Icon name="plus" size={16} /> Submit Maintenance Request
            </button>
          )
        }
      />

      <div className="chips" role="group" aria-label="Filter maintenance requests by status" style={{ marginBottom: 16 }}>
        {FILTERS.map((st) => {
          const count = st === "All" ? requests.length : requests.filter((r) => r.status === st).length;
          return (
            <button
              key={st}
              type="button"
              className={`chip ${statusFilter === st ? "on" : ""}`}
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
            >
              {st} <span>{count}</span>
            </button>
          );
        })}
      </div>

      {list.length ? (
        <div className="list">
          {list.map((r) => {
            const isOpen = expandedId === r.request_id;
            const rowBusy = busyId === r.request_id;
            const history = Array.isArray(r.history) ? r.history : [];
            return (
              <article className="row" key={r.request_id}>
                <div className="row-main">
                  <div className="row-head">
                    <strong>{r.title}</strong>
                    <span className={`pill ${STATUS_TONE[r.status] || "grey"}`}>
                      <i className="pill-dot" />
                      {r.status}
                    </span>
                    <span className={`pill ${PRIORITY_TONE[r.priority] || "grey"}`}>
                      {r.priority}
                    </span>
                  </div>
                  <p className="row-sub">
                    <span>
                      <Icon name="pin" size={14} /> {r.venue_name}
                      {r.venue_location ? ` · ${r.venue_location}` : ""}
                      {r.venue_type ? ` (${r.venue_type})` : ""}
                    </span>
                    <span>· {r.issue_category}</span>
                    <span>· Reported by {r.requester_name}</span>
                  </p>
                  <p style={{ margin: "6px 0 0", color: "var(--ink-2)" }}>{r.description}</p>
                  {r.staff_remarks && (
                    <p className="hint" style={{ marginTop: 6 }}>
                      <strong>Maintenance Note:</strong> {r.staff_remarks}
                    </p>
                  )}

                  {isOpen && history.length > 0 && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
                      <strong style={{ fontSize: 12.5 }}>Maintenance History</strong>
                      <ul className="compact-list" style={{ marginTop: 6 }}>
                        {history.map((h, idx) => (
                          <li key={idx}>
                            <div>
                              <strong>{h.action}</strong> — {h.by} ({h.role})
                              {h.note && <small>{h.note}</small>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="row-actions">
                  {history.length > 0 && (
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => setExpandedId(isOpen ? null : r.request_id)}
                    >
                      {isOpen ? "Hide History" : `History (${history.length})`}
                    </button>
                  )}

                  {canProcess && (
                    <>
                      {r.status === "Pending" && (
                        <>
                          <button
                            type="button"
                            className="btn small primary"
                            disabled={rowBusy}
                            onClick={() => setStatus(r, "Accepted")}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            className="btn small danger-outline"
                            disabled={rowBusy}
                            onClick={() => askReject(r)}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {(r.status === "Pending" || r.status === "Accepted") && (
                        <button
                          type="button"
                          className="btn small"
                          disabled={rowBusy}
                          onClick={() => setStatus(r, "In Progress")}
                        >
                          In Progress
                        </button>
                      )}
                      {(r.status === "Accepted" || r.status === "In Progress") && (
                        <button
                          type="button"
                          className="btn small primary"
                          disabled={rowBusy}
                          onClick={() => setStatus(r, "Completed")}
                        >
                          Mark Completed
                        </button>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title="No maintenance requests found"
          icon="wrench"
          action={
            canSubmit && (
              <button type="button" className="btn primary" onClick={() => setShowForm(true)}>
                Submit Maintenance Request
              </button>
            )
          }
        >
          {requests.length
            ? "Try switching status filters or clearing your search."
            : "Reported venue repairs and facility maintenance items appear here."}
        </Empty>
      )}

      {showForm && (
        <Modal
          title="Submit Venue Maintenance Request"
          subtitle="Report an issue directly to the Maintenance team (separate from event approvals)."
          onClose={() => !submitting && setShowForm(false)}
          busy={submitting}
        >
          <form onSubmit={submitRequest}>
            <div className="modal-body">
              <label className="field">
                <span>Venue / Classroom</span>
                <select
                  value={form.venue_id}
                  onChange={(e) => setForm((p) => ({ ...p, venue_id: e.target.value }))}
                  required
                >
                  <option value="">Select venue…</option>
                  {app.venues.map((v) => (
                    <option key={v.venue_id} value={v.venue_id}>
                      {v.venue_name}
                      {v.venue_type ? ` (${v.venue_type})` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Issue Title</span>
                <input
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Projector HDMI port malfunction in AB03"
                  required
                />
              </label>

              <div className="field-row">
                <label className="field">
                  <span>Category</span>
                  <select
                    value={form.issue_category}
                    onChange={(e) => setForm((p) => ({ ...p, issue_category: e.target.value }))}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Priority</span>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="field">
                <span>Problem Description</span>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe the hardware, electrical, seating, or facility issue clearly…"
                  required
                />
              </label>

              {formError && (
                <div className="form-error" role="alert">
                  {formError}
                </div>
              )}
            </div>
            <footer className="modal-foot">
              <button type="button" className="btn" onClick={() => setShowForm(false)} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" className="btn primary" disabled={submitting}>
                {submitting ? "Submitting…" : "Submit Request"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
