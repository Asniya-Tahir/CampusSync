import { useMemo, useState } from "react";
import { initials } from "../lib/utils";
import { Empty, Icon, Modal, PageHeader, RolePill, Stat } from "./ui";

const ALL_ROLES = ["Faculty", "Coordinator", "HOD", "Maintenance", "Admin"];
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function UserManagementPage({ app }) {
  const [localSearch, setLocalSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [deptFilter, setDeptFilter] = useState("All");
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [createForm, setCreateForm] = useState({
    full_name: "",
    email: "",
    password: "",
    confirm_password: "",
    role: "Faculty",
    department_id: "",
  });
  const [createError, setCreateError] = useState("");
  const [creating, setCreating] = useState(false);

  const [editForm, setEditForm] = useState({
    full_name: "",
    role: "Faculty",
    department_id: "",
    is_active: true,
  });
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const users = useMemo(() => app.peopleList || [], [app.peopleList]);
  const isAdmin = app.role === "Admin" && !app.demo;

  const counts = useMemo(
    () => ({
      total: users.length,
      Faculty: users.filter((u) => u.role === "Faculty").length,
      Coordinator: users.filter((u) => u.role === "Coordinator").length,
      HOD: users.filter((u) => u.role === "HOD").length,
      Maintenance: users.filter((u) => u.role === "Maintenance").length,
      Admin: users.filter((u) => u.role === "Admin").length,
    }),
    [users]
  );

  const filtered = useMemo(() => {
    const q = (localSearch || app.search || "").trim().toLowerCase();
    return users
      .filter((u) => roleFilter === "All" || u.role === roleFilter)
      .filter((u) => {
        if (deptFilter === "All") return true;
        if (deptFilter === "Unassigned") return !u.department_id;
        return String(u.department_id || "") === String(deptFilter);
      })
      .filter(
        (u) =>
          !q ||
          `${u.full_name || ""} ${u.email || ""} ${u.department_name || ""} ${u.role || ""}`
            .toLowerCase()
            .includes(q)
      );
  }, [users, localSearch, app.search, roleFilter, deptFilter]);

  if (app.role !== "Admin") {
    return (
      <Empty title="Administrator Access Required" icon="shield">
        User Management is restricted to authorized CampusSync Administrators.
      </Empty>
    );
  }

  async function submitCreate(e) {
    e.preventDefault();
    setCreateError("");
    const name = createForm.full_name.trim();
    const email = createForm.email.trim();
    if (!name || !EMAIL_REGEX.test(email)) {
      return setCreateError("Enter a full name and valid college email address.");
    }
    if (createForm.password.length < 8) {
      return setCreateError("Password must be at least 8 characters.");
    }
    if (createForm.password !== createForm.confirm_password) {
      return setCreateError("Password and Confirm Password do not match.");
    }

    setCreating(true);
    try {
      await app.provisionUser({
        full_name: name,
        email,
        password: createForm.password,
        confirm_password: createForm.confirm_password,
        role: createForm.role,
        department_id: createForm.department_id ? Number(createForm.department_id) : null,
      });
      setShowCreate(false);
      setCreateForm({
        full_name: "",
        email: "",
        password: "",
        confirm_password: "",
        role: "Faculty",
        department_id: "",
      });
    } catch (err) {
      setCreateError(err.message || "Failed to create staff account.");
    } finally {
      setCreating(false);
    }
  }

  function openEdit(u) {
    setEditError("");
    setEditTarget(u);
    setEditForm({
      full_name: u.full_name || "",
      role: u.role || "Faculty",
      department_id: u.department_id ? String(u.department_id) : "",
      is_active: u.is_active !== false,
    });
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError("");
    if (!editForm.full_name.trim()) {
      return setEditError("Full name is required.");
    }
    setSavingEdit(true);
    try {
      await app.updateUser(editTarget.user_id, {
        full_name: editForm.full_name.trim(),
        role: editForm.role,
        department_id: editForm.department_id ? Number(editForm.department_id) : null,
        is_active: editForm.is_active,
      });
      setEditTarget(null);
    } catch (err) {
      setEditError(err.message || "Failed to update user.");
    } finally {
      setSavingEdit(false);
    }
  }

  function toggleStatus(u) {
    const nextActive = u.is_active === false;
    app.ask({
      title: nextActive ? "Reactivate Account" : "Deactivate Account",
      body: nextActive
        ? `Reactivate ${u.full_name} (${u.email}) so they can sign in again?`
        : `Deactivate ${u.full_name} (${u.email})? They will be blocked from signing in until reactivated.`,
      confirmLabel: nextActive ? "Reactivate" : "Deactivate",
      danger: !nextActive,
      onConfirm: async () => {
        setBusyId(u.user_id);
        try {
          await app.updateUser(u.user_id, { is_active: nextActive });
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  return (
    <>
      <PageHeader
        title="User Management"
        subtitle="Manage CampusSync accounts, create staff logins across all five roles, and assign departments."
        actions={
          isAdmin && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setCreateError("");
                setShowCreate(true);
              }}
            >
              <Icon name="plus" size={16} /> Create Staff Account
            </button>
          )
        }
      />

      <div className="stats six">
        <Stat label="Total Users" value={counts.total} note="All registered" tone="indigo" icon="users" />
        <Stat label="Faculty" value={counts.Faculty} note="Teaching & events" tone="blue" icon="user" />
        <Stat label="Coordinators" value={counts.Coordinator} note="Screening & clashes" tone="amber" icon="clipboard" />
        <Stat label="HODs" value={counts.HOD} note="Department heads" tone="violet" icon="check" />
        <Stat label="Maintenance" value={counts.Maintenance} note="Venue operations" tone="cyan" icon="wrench" />
        <Stat label="Admins" value={counts.Admin} note="System governance" tone="green" icon="shield" />
      </div>

      <div className="toolbar">
        <input
          type="search"
          value={localSearch}
          onChange={(e) => setLocalSearch(e.target.value)}
          placeholder="Search by name or email…"
          aria-label="Search users by name or email"
          style={{ minWidth: 220 }}
        />
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
          <option value="All">All roles</option>
          {ALL_ROLES.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          aria-label="Filter by department"
        >
          <option value="All">All departments</option>
          <option value="Unassigned">Administration / Unassigned</option>
          {app.departments.map((d) => (
            <option key={d.department_id} value={d.department_id}>
              {d.department_name}
            </option>
          ))}
        </select>
        <span className="count">{filtered.length} users</span>
      </div>

      {filtered.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Full Name</th>
                <th>Email Address</th>
                <th>Role</th>
                <th>Department</th>
                <th>Account Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const isSelf = Number(app.user?.user_id) === Number(u.user_id);
                const active = u.is_active !== false;
                const rowBusy = busyId === u.user_id;
                return (
                  <tr key={u.user_id}>
                    <td>
                      <div className="table-person">
                        <span className="avatar sm">{initials(u.full_name)}</span>
                        <div>
                          <strong>{u.full_name}</strong>
                          {u.is_demo && (
                            <small style={{ display: "block", color: "var(--muted)" }}>Demo account</small>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <RolePill role={u.role || "Faculty"} />
                    </td>
                    <td>{u.department_name || "Administration"}</td>
                    <td>
                      <span className={`pill ${active ? "green" : "red"}`}>
                        <i className="pill-dot" />
                        {active ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td>
                      {isAdmin ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => openEdit(u)}
                            disabled={rowBusy}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`btn small ${active ? "danger-outline" : ""}`}
                            disabled={rowBusy || isSelf}
                            title={isSelf ? "You cannot deactivate your own Admin account" : undefined}
                            onClick={() => toggleStatus(u)}
                          >
                            {active ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      ) : (
                        <span className="muted">Preview only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No matching users" icon="users">
          Try clearing filters or create a new staff account.
        </Empty>
      )}

      {showCreate && (
        <Modal
          title="Create Staff Account"
          subtitle="Provision a CampusSync user with a verified role and department."
          onClose={() => !creating && setShowCreate(false)}
          busy={creating}
        >
          <form onSubmit={submitCreate}>
            <div className="modal-body">
              <label className="field">
                <span>Full Name</span>
                <input
                  value={createForm.full_name}
                  onChange={(e) => setCreateForm((p) => ({ ...p, full_name: e.target.value }))}
                  placeholder="Enter full name"
                  required
                />
              </label>
              <label className="field">
                <span>Email Address</span>
                <input
                  type="email"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="name@college.edu"
                  required
                />
              </label>
              <div className="field-row">
                <label className="field">
                  <span>Password</span>
                  <input
                    type="password"
                    value={createForm.password}
                    onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    required
                  />
                </label>
                <label className="field">
                  <span>Confirm Password</span>
                  <input
                    type="password"
                    value={createForm.confirm_password}
                    onChange={(e) => setCreateForm((p) => ({ ...p, confirm_password: e.target.value }))}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    required
                  />
                </label>
              </div>
              <div className="field-row">
                <label className="field">
                  <span>Role</span>
                  <select
                    value={createForm.role}
                    onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Department</span>
                  <select
                    value={createForm.department_id}
                    onChange={(e) => setCreateForm((p) => ({ ...p, department_id: e.target.value }))}
                  >
                    <option value="">Administration / Unassigned</option>
                    {app.departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {createError && (
                <div className="form-error" role="alert">
                  {createError}
                </div>
              )}
            </div>
            <footer className="modal-foot">
              <button
                type="button"
                className="btn"
                onClick={() => setShowCreate(false)}
                disabled={creating}
              >
                Cancel
              </button>
              <button type="submit" className="btn primary" disabled={creating}>
                {creating ? "Creating…" : "Create Account"}
              </button>
            </footer>
          </form>
        </Modal>
      )}

      {editTarget && (
        <Modal
          title="Edit User Account"
          subtitle={editTarget.email}
          onClose={() => !savingEdit && setEditTarget(null)}
          busy={savingEdit}
        >
          <form onSubmit={submitEdit}>
            <div className="modal-body">
              <label className="field">
                <span>Full Name</span>
                <input
                  value={editForm.full_name}
                  onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))}
                  required
                />
              </label>
              <div className="field-row">
                <label className="field">
                  <span>Role</span>
                  <select
                    value={editForm.role}
                    disabled={Number(editTarget.user_id) === Number(app.user?.user_id)}
                    onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value }))}
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Department</span>
                  <select
                    value={editForm.department_id}
                    onChange={(e) => setEditForm((p) => ({ ...p, department_id: e.target.value }))}
                  >
                    <option value="">Administration / Unassigned</option>
                    {app.departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={editForm.is_active}
                  disabled={Number(editTarget.user_id) === Number(app.user?.user_id)}
                  onChange={(e) => setEditForm((p) => ({ ...p, is_active: e.target.checked }))}
                />
                <span>Account active (can sign in)</span>
              </label>
              {Number(editTarget.user_id) === Number(app.user?.user_id) && (
                <p className="hint">You cannot demote or deactivate your own Administrator account.</p>
              )}
              {editError && (
                <div className="form-error" role="alert">
                  {editError}
                </div>
              )}
            </div>
            <footer className="modal-foot">
              <button
                type="button"
                className="btn"
                onClick={() => setEditTarget(null)}
                disabled={savingEdit}
              >
                Cancel
              </button>
              <button type="submit" className="btn primary" disabled={savingEdit}>
                {savingEdit ? "Saving…" : "Save Changes"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
