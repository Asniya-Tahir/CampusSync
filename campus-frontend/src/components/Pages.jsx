import { useMemo, useState } from "react";
import EventRow from "./EventRow";
import { isOwner } from "../lib/events";
import { ROLE_META } from "../lib/roles";
import { fmtDayParts, fmtLong, fmtRange, fmtShort, fmtTime, initials, shiftDay, todayISO, toMin } from "../lib/utils";
import { Empty, Icon, MeetingPill, Modal, PageHeader, ProgressBar, RolePill } from "./ui";

const includes = (haystack, q) => !q || haystack.toLowerCase().includes(q);

function Chips({ options, value, onChange }) {
  return (
    <div className="chips" role="group" aria-label="Filter">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={`chip ${value === o.id ? "on" : ""}`}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
        >
          {o.label}
          {o.count !== undefined && <span>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

const TITLES = {
  mine: ["My Events", "Events you have created and their current HOD response status."],
  all: ["All Events", "Every event scheduled across campus departments and venues."],
  department: ["Department Events", "Events and approved schedules from your department."],
};

export function EventsPage({ app, scope }) {
  const meta = ROLE_META[app.role];
  const isQueue = scope === "queue";
  const [filter, setFilter] = useState(isQueue ? "waiting" : "all");
  const q = app.search.trim().toLowerCase();
  const stage = meta.stage;

  const base = useMemo(() => {
    let list = app.events;
    if (scope === "mine") list = list.filter((e) => isOwner(app, e));
    if (scope === "department" && app.userDepartment)
      list = list.filter((e) => e.department === app.userDepartment);
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.events, app.user.user_id, app.userDepartment, scope]);

  const decidedByMe = (e) =>
    e.history.some((h) => h.by === app.user.full_name && h.role === app.role && h.action !== "Submitted for review");

  const tests = {
    all: () => true,
    waiting: (e) =>
      isQueue
        ? e.status === stage &&
          (app.role !== "HOD" || !e.requested_hod_id || Number(e.requested_hod_id) === Number(app.user.user_id))
        : ["coordinator_review", "hod_review", "changes_requested"].includes(e.status),
    decided: decidedByMe,
    approved: (e) => e.status === "approved",
    rejected: (e) => e.status === "rejected" || e.status === "cancelled",
  };

  const options = isQueue
    ? [
        { id: "waiting", label: "Waiting for me" },
        { id: "decided", label: "Decided by me" },
      ]
    : [
        { id: "all", label: "All" },
        { id: "waiting", label: "In review" },
        { id: "approved", label: "Approved" },
        { id: "rejected", label: "Rejected / Cancelled" },
      ];
  options.forEach((o) => (o.count = base.filter(tests[o.id]).length));

  const list = base
    .filter(tests[filter])
    .filter((e) => includes(`${e.title} ${e.department} ${e.venue} ${e.type} ${e.ownerName}`, q))
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));

  const [title, subtitle] = isQueue
    ? [
        app.role === "HOD" ? "Department Approvals" : "Screening Queue",
        app.role === "HOD"
          ? "Proposals assigned to you for HOD approval."
          : "Verify venue availability, capacity fit, and equipment before forwarding.",
      ]
    : TITLES[scope];

  return (
    <>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          meta.canCreateEvent && (
            <button type="button" className="btn primary" onClick={() => app.setModal({ type: "event" })}>
              <Icon name="plus" size={16} /> Create Event
            </button>
          )
        }
      />
      <Chips options={options} value={filter} onChange={setFilter} />
      <div className="list">
        {list.length ? (
          list.map((e) => (
            <EventRow
              key={e.id}
              app={app}
              event={e}
              showStepper={scope === "mine"}
              showFit={isQueue && filter === "waiting"}
            />
          ))
        ) : (
          <Empty title={isQueue && filter === "waiting" ? "Nothing is waiting for you" : "No events to show"}>
            {isQueue && filter === "waiting"
              ? "New requests appear here as soon as they are assigned to your review stage."
              : q
                ? "Try adjusting your search query."
                : scope === "mine"
                  ? "Events you request will appear here."
                  : "Events will appear here once submitted."}
          </Empty>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Meetings                                                            */
/* ------------------------------------------------------------------ */

export function MeetingsPage({ app }) {
  const meta = ROLE_META[app.role];
  const [filter, setFilter] = useState("All");
  const q = app.search.trim().toLowerCase();
  const statuses = ["All", "Pending", "Accepted", "Declined", "Cancelled"];

  const list = app.meetings
    .filter((m) => filter === "All" || m.status === filter || m.myResponse === filter)
    .filter((m) => includes(`${m.title} ${m.venue} ${m.organizerName || ""} ${m.description || ""}`, q))
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));

  return (
    <>
      <PageHeader
        title="Meetings"
        subtitle="Faculty committee meetings, room bookings, and invitee responses."
        actions={
          meta.canCreateMeeting && (
            <button type="button" className="btn primary" onClick={() => app.setModal({ type: "meeting" })}>
              <Icon name="plus" size={16} /> Schedule Meeting
            </button>
          )
        }
      />
      <Chips
        options={statuses.map((s) => ({
          id: s,
          label: s,
          count:
            s === "All"
              ? app.meetings.length
              : app.meetings.filter((m) => m.status === s || m.myResponse === s).length,
        }))}
        value={filter}
        onChange={setFilter}
      />
      <div className="list">
        {list.length ? (
          list.map((m) => {
            const { day, mon } = m.date ? fmtDayParts(m.date) : { day: "–", mon: "" };
            const isOrganizer = Number(m.organizer_id) === Number(app.user.user_id) || app.role === "Admin";
            const isInvited = Boolean(m.myResponse);
            return (
              <article className="row" key={m.id}>
                <div className="date-block">
                  <strong>{day}</strong>
                  <span>{mon}</span>
                </div>
                <div className="row-main">
                  <div className="row-title">
                    <h3>{m.title}</h3>
                    <MeetingPill status={m.status} />
                    {m.myResponse && (
                      <span className="pill indigo">My RSVP: {m.myResponse}</span>
                    )}
                  </div>
                  <p className="meta">
                    <span>
                      <Icon name="clock" size={15} />
                      {fmtRange(m.startTime, m.endTime)}
                    </span>
                    <span>
                      <Icon name="pin" size={15} />
                      {m.venue || "Venue not set"}
                    </span>
                    {m.organizerName && (
                      <span>
                        <Icon name="user" size={15} />
                        {m.organizerName}
                      </span>
                    )}
                    {Array.isArray(m.invitations) && m.invitations.length > 0 && (
                      <span>{m.invitations.length} invited</span>
                    )}
                  </p>
                  {m.description && <p className="row-note">{m.description}</p>}

                  {!app.demo && m.status !== "Cancelled" && (isInvited || isOrganizer) && (
                    <div className="row-foot">
                      <div className="row-actions">
                        {isInvited && m.myResponse !== "Accepted" && (
                          <button
                            type="button"
                            className="btn primary small"
                            onClick={() => app.respondMeeting(m.id, "Accepted")}
                          >
                            Accept Invite
                          </button>
                        )}
                        {isInvited && m.myResponse !== "Declined" && (
                          <button
                            type="button"
                            className="btn danger-outline small"
                            onClick={() => app.respondMeeting(m.id, "Declined")}
                          >
                            Decline Invite
                          </button>
                        )}
                        {isOrganizer && (
                          <>
                            <button
                              type="button"
                              className="btn small"
                              onClick={() => app.setModal({ type: "meeting", meeting: m })}
                            >
                              Reschedule
                            </button>
                            <button
                              type="button"
                              className="btn ghost small"
                              onClick={() =>
                                app.ask({
                                  title: `Cancel "${m.title}"?`,
                                  body: "All invited faculty members will be notified and the room released.",
                                  confirmLabel: "Cancel meeting",
                                  danger: true,
                                  onConfirm: () => app.updateMeeting(m.id, { status: "Cancelled" }),
                                })
                              }
                            >
                              Cancel Meeting
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        ) : (
          <Empty
            title="No meetings found"
            action={
              meta.canCreateMeeting && !q && filter === "All" ? (
                <button type="button" className="btn primary" onClick={() => app.setModal({ type: "meeting" })}>
                  Schedule first meeting
                </button>
              ) : null
            }
          >
            {q || filter !== "All" ? "Try another filter or search." : "Meetings you schedule will appear here."}
          </Empty>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Venues                                                              */
/* ------------------------------------------------------------------ */

function bookingsFor(app, venueName, date) {
  const events = app.events
    .filter((e) => !["rejected", "cancelled"].includes(e.status) && e.venue === venueName && e.date === date)
    .map((e) => ({ title: e.title, start: e.start, end: e.end, kind: "Event" }));
  const meetings = app.meetings
    .filter((m) => m.venue === venueName && m.date === date && !["Declined", "Cancelled"].includes(m.status))
    .map((m) => ({ title: m.title, start: m.startTime, end: m.endTime, kind: "Meeting" }));
  return [...events, ...meetings].sort((a, b) => toMin(a.start) - toMin(b.start));
}

function nextBooking(app, venueName) {
  const today = todayISO();
  const all = [
    ...app.events
      .filter((e) => !["rejected", "cancelled"].includes(e.status) && e.venue === venueName && e.date >= today)
      .map((e) => ({ date: e.date, start: e.start })),
    ...app.meetings
      .filter((m) => m.venue === venueName && m.date >= today && !["Declined", "Cancelled"].includes(m.status))
      .map((m) => ({ date: m.date, start: m.startTime })),
  ].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  return all[0];
}

function VenueDetail({ app, venue, onClose }) {
  const [date, setDate] = useState(todayISO());
  const bookings = bookingsFor(app, venue.venue_name, date);
  const meta = ROLE_META[app.role];

  return (
    <Modal title={venue.venue_name} subtitle={venue.location || venue.department_name} onClose={onClose}>
      <div className="modal-body">
        <dl className="facts">
          <div><dt>Type</dt><dd>{venue.venue_type || "Campus space"}</dd></div>
          <div><dt>Capacity</dt><dd>{venue.capacity ? `${venue.capacity} seats` : "Not listed"}</dd></div>
          <div><dt>Setup buffer</dt><dd>{venue.buffer_minutes != null ? `${venue.buffer_minutes} minutes` : "None"}</dd></div>
          <div><dt>Managed by</dt><dd>{venue.department_name || "Administration"}</dd></div>
        </dl>

        <label className="field">
          <span>Inspect availability by date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>

        <h3 className="mini-title">{fmtLong(date)}</h3>
        {bookings.length === 0 ? (
          <p className="form-ok">
            <Icon name="checkCircle" size={16} /> No bookings. Venue is free all day.
          </p>
        ) : (
          <ul className="booking-list">
            {bookings.map((b, i) => (
              <li key={i}>
                <span className={`kind ${b.kind.toLowerCase()}`}>{b.kind}</span>
                <strong>{b.title}</strong>
                <small>{fmtRange(b.start, b.end)}</small>
              </li>
            ))}
          </ul>
        )}
        {venue.is_available === false && (
          <p className="form-warn">This venue is currently offline for maintenance or reserved.</p>
        )}
      </div>
      <footer className="modal-foot">
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
        {meta.canCreateEvent && venue.is_available !== false && (
          <button
            type="button"
            className="btn primary"
            onClick={() => app.setModal({ type: "event", venue: venue.venue_name })}
          >
            Create event here
          </button>
        )}
      </footer>
    </Modal>
  );
}

export function VenuesPage({ app }) {
  const [type, setType] = useState("All");
  const [size, setSize] = useState("All");
  const [selected, setSelected] = useState(null);
  const q = app.search.trim().toLowerCase();
  const types = [...new Set(app.venues.map((v) => v.venue_type).filter(Boolean))];

  const list = app.venues.filter((v) => {
    const cap = Number(v.capacity || 0);
    return (
      includes(`${v.venue_name} ${v.location || ""} ${v.department_name || ""}`, q) &&
      (type === "All" || v.venue_type === type) &&
      (size === "All" ||
        (size === "S" && cap > 0 && cap <= 50) ||
        (size === "M" && cap > 50 && cap <= 150) ||
        (size === "L" && cap > 150))
    );
  });

  return (
    <>
      <PageHeader
        title="Campus Venues"
        subtitle="Inspect capacity, buffer windows, and live booking availability across halls and labs."
      />
      <div className="toolbar">
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Venue type">
          <option value="All">All types</option>
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select value={size} onChange={(e) => setSize(e.target.value)} aria-label="Capacity">
          <option value="All">Any capacity</option>
          <option value="S">Up to 50 seats</option>
          <option value="M">51 to 150 seats</option>
          <option value="L">Above 150 seats</option>
        </select>
        <span className="count">{list.length} venues</span>
      </div>

      {list.length ? (
        <div className="cards">
          {list.map((v) => {
            const next = nextBooking(app, v.venue_name);
            return (
              <article className={`venue ${v.is_available === false ? "offline" : ""}`} key={v.venue_id}>
                <header>
                  <div>
                    <span className="venue-type">{v.venue_type || "Campus Space"}</span>
                    <h3>{v.venue_name}</h3>
                  </div>
                  <span className={`pill ${v.is_available === false ? "red" : "green"}`}>
                    <i className="pill-dot" />
                    {v.is_available === false ? "Unavailable" : "Available"}
                  </span>
                </header>
                <p className="meta">
                  <span>
                    <Icon name="pin" size={15} />
                    {v.location || v.department_name || "Location not listed"}
                  </span>
                </p>
                <dl className="facts compact">
                  <div><dt>Capacity</dt><dd>{v.capacity ? `${v.capacity} seats` : "Not listed"}</dd></div>
                  <div><dt>Buffer</dt><dd>{v.buffer_minutes ? `${v.buffer_minutes} mins` : "None"}</dd></div>
                </dl>
                <footer>
                  <small>
                    {next ? `Next: ${fmtShort(next.date)} · ${fmtTime(next.start)}` : "Free upcoming"}
                  </small>
                  <div className="venue-foot-btns">
                    <button type="button" className="btn small" onClick={() => setSelected(v)}>
                      Schedule
                    </button>
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title={app.venues.length ? "No venues match" : "No venues loaded from backend"}
          action={
            !app.venues.length && (
              <button type="button" className="btn primary" onClick={app.reload}>
                Retry Backend Connection
              </button>
            )
          }
        >
          {app.venues.length
            ? "Change your filters or search terms."
            : "Make sure the backend server is reachable so venues load from PostgreSQL."}
        </Empty>
      )}
      {selected && <VenueDetail app={app} venue={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* People (administrator)                                              */
/* ------------------------------------------------------------------ */

const ALL_ROLES = ["Faculty", "Coordinator", "HOD", "Admin", "Maintenance"];

export function PeoplePage({ app }) {
  const [dept, setDept] = useState("All");
  const [roleFilter, setRoleFilter] = useState("All");
  const [busyId, setBusyId] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newUser, setNewUser] = useState({
    full_name: "",
    email: "",
    password: "",
    role: "Coordinator",
    department_id: "",
  });
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);

  const canManageRoles = app.role === "Admin" && !app.demo;
  const q = app.search.trim().toLowerCase();
  const people = app.peopleList || [];
  const depts = [...new Set(people.map((f) => f.department_name).filter(Boolean))];
  const roles = [...new Set(people.map((f) => f.role || "Faculty"))];

  const list = people
    .filter((f) => dept === "All" || f.department_name === dept)
    .filter((f) => roleFilter === "All" || (f.role || "Faculty") === roleFilter)
    .filter((f) => includes(`${f.full_name || f.name || ""} ${f.email || ""} ${f.department_name || ""}`, q));

  async function changeUser(person, nextRole, nextDeptId) {
    if (!person.user_id) return;
    setBusyId(person.user_id);
    try {
      await app.updateUserRole(person.user_id, {
        role: nextRole,
        department_id: nextDeptId === "" ? null : nextDeptId ? Number(nextDeptId) : null,
      });
    } catch (err) {
      app.toast(err.message || "Failed to update role", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function submitNewUser(e) {
    e.preventDefault();
    setFormError("");
    if (!newUser.full_name.trim() || !newUser.email.trim() || newUser.password.length < 8) {
      setFormError("Full name, valid email, and password (8+ chars) are required.");
      return;
    }
    setCreating(true);
    try {
      await app.provisionUser({
        full_name: newUser.full_name.trim(),
        email: newUser.email.trim(),
        password: newUser.password,
        role: newUser.role,
        department_id: newUser.department_id ? Number(newUser.department_id) : null,
      });
      setShowAdd(false);
      setNewUser({ full_name: "", email: "", password: "", role: "Coordinator", department_id: "" });
    } catch (err) {
      setFormError(err.message || "Failed to create account.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <PageHeader
        title="People Directory"
        subtitle={
          canManageRoles
            ? "Manage registered users, assign privileged roles, and provision department heads or staff."
            : "Faculty, coordinators, department heads, and support staff registered in CampusSync."
        }
        actions={
          canManageRoles && (
            <button type="button" className="btn primary" onClick={() => setShowAdd(true)}>
              <Icon name="plus" size={16} /> Add Staff Account
            </button>
          )
        }
      />
      <div className="toolbar">
        <select value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department">
          <option value="All">All departments</option>
          {depts.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Role">
          <option value="All">All roles</option>
          {roles.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <span className="count">{list.length} people</span>
      </div>
      {list.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Email</th>
                <th>Department</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {list.map((f, i) => {
                const name = f.full_name || f.name || "Unknown";
                const isSelf = app.user?.user_id === f.user_id;
                const rowBusy = busyId === f.user_id;
                return (
                  <tr key={f.user_id ?? f.faculty_id ?? f.id ?? i}>
                    <td>
                      <div className="table-person">
                        <span className="avatar sm">{initials(name)}</span>
                        <div>
                          <strong>{name}</strong>
                          {f.is_demo && <small style={{ display: "block", color: "var(--muted)" }}>Demo account</small>}
                        </div>
                      </div>
                    </td>
                    <td>{f.email || "Not listed"}</td>
                    <td>
                      {canManageRoles && f.user_id ? (
                        <select
                          aria-label={`Department for ${name}`}
                          value={f.department_id ?? ""}
                          disabled={rowBusy}
                          onChange={(e) => changeUser(f, f.role || "Faculty", e.target.value)}
                        >
                          <option value="">Administration / None</option>
                          {app.departments.map((d) => (
                            <option key={d.department_id} value={d.department_id}>
                              {d.department_name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        f.department_name || "Administration"
                      )}
                    </td>
                    <td>
                      {canManageRoles && f.user_id ? (
                        <select
                          aria-label={`Role for ${name}`}
                          value={f.role || "Faculty"}
                          disabled={rowBusy || isSelf}
                          title={isSelf ? "You cannot remove your own Admin role" : "Assign role"}
                          onChange={(e) => changeUser(f, e.target.value, f.department_id)}
                        >
                          {ALL_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <RolePill role={f.role || "Faculty"} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="No people found">
          {people.length ? "Try a different filter or search." : "The server returned no user records."}
        </Empty>
      )}

      {showAdd && (
        <Modal title="Provision Account" onClose={() => setShowAdd(false)}>
          <form onSubmit={submitNewUser} className="stack">
            <label className="field">
              <span>Full Name</span>
              <input
                value={newUser.full_name}
                onChange={(e) => setNewUser((p) => ({ ...p, full_name: e.target.value }))}
                placeholder="e.g. Dr. Priya Nair"
                required
              />
            </label>
            <label className="field">
              <span>College Email</span>
              <input
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                placeholder="name@college.edu"
                required
              />
            </label>
            <label className="field">
              <span>Temporary Password (min 8 chars)</span>
              <input
                type="password"
                value={newUser.password}
                onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                placeholder="At least 8 characters"
                required
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span>Role</span>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser((p) => ({ ...p, role: e.target.value }))}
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
                  value={newUser.department_id}
                  onChange={(e) => setNewUser((p) => ({ ...p, department_id: e.target.value }))}
                >
                  <option value="">Administration / None</option>
                  {app.departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.department_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {formError && <div className="form-error">{formError}</div>}
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setShowAdd(false)}>
                Cancel
              </button>
              <button type="submit" className="btn primary" disabled={creating}>
                {creating ? "Creating…" : "Create Account"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Setup tasks (maintenance)                                           */
/* ------------------------------------------------------------------ */

export function TaskGroups({ app, tasks }) {
  const today = todayISO();
  const tomorrow = shiftDay(1);

  if (!app.demo) {
    return tasks.map((t) => {
      const allDone = t.done;
      const urgency = t.date === today ? "Today" : t.date === tomorrow ? "Tomorrow" : null;
      return (
        <article className="task-group" key={t.id}>
          <header>
            <div>
              <div className="row-title">
                <h3>{t.eventTitle}</h3>
                {urgency && !allDone && <span className="pill red">{urgency}</span>}
                <span className={`pill ${allDone ? "green" : t.status === "Preparing" ? "blue" : "amber"}`}>
                  {t.status}
                </span>
              </div>
              <p className="meta">
                <span><Icon name="pin" size={15} />{t.venue}</span>
                <span><Icon name="calendar" size={15} />{fmtShort(t.date)} · {fmtRange(t.start, t.end)}</span>
                <span><Icon name="user" size={15} />Assigned: {t.assignedToName}</span>
              </p>
              <p className="row-note">{t.item}</p>
            </div>
            <div className="task-actions-col">
              <select
                value={t.status}
                onChange={(e) => app.toggleTask(t, e.target.value)}
                aria-label="Update setup status"
              >
                <option value="Pending">Pending</option>
                <option value="Preparing">Preparing</option>
                <option value="Ready">Ready</option>
                <option value="Completed">Completed</option>
              </select>
              {app.maintenanceStaff.length > 0 && (
                <select
                  value={t.assignedTo || ""}
                  onChange={(e) => e.target.value && app.assignSetupTask(t.setupRequestId, e.target.value)}
                  aria-label="Assign maintenance staff"
                >
                  <option value="">Assign staff…</option>
                  {app.maintenanceStaff.map((m) => (
                    <option key={m.user_id} value={m.user_id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </header>
        </article>
      );
    });
  }

  const groups = Object.values(
    tasks.reduce((acc, t) => {
      (acc[t.eventId] ||= { ...t, items: [] }).items.push(t);
      return acc;
    }, {})
  ).sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));

  return groups.map((g) => {
    const done = g.items.filter((t) => t.done).length;
    const allDone = done === g.items.length;
    const urgency =
      g.date === today ? "Today" : g.date === tomorrow ? "Tomorrow" : null;

    return (
      <article className="task-group" key={g.eventId}>
        <header>
          <div>
            <div className="row-title">
              <h3>{g.eventTitle}</h3>
              {urgency && !allDone && <span className="pill red">{urgency}</span>}
            </div>
            <p className="meta">
              <span><Icon name="pin" size={15} />{g.venue}</span>
              <span><Icon name="calendar" size={15} />{fmtShort(g.date)} · {fmtRange(g.start, g.end)}</span>
            </p>
          </div>
          <div className="task-progress-meta">
            <span className={`pill ${allDone ? "green" : "amber"}`}>
              {done} of {g.items.length} done
            </span>
            <ProgressBar value={done} max={g.items.length} tone={allDone ? "green" : "cyan"} />
          </div>
        </header>
        <ul>
          {g.items.map((t) => (
            <li key={t.id}>
              <label className="check">
                <input type="checkbox" checked={t.done} onChange={() => app.toggleTask(t.id)} />
                <span className={t.done ? "struck" : ""}>{t.item}</span>
              </label>
            </li>
          ))}
        </ul>
      </article>
    );
  });
}

export function TasksPage({ app }) {
  const [filter, setFilter] = useState("open");
  const q = app.search.trim().toLowerCase();
  const matches = app.tasks.filter((t) => includes(`${t.eventTitle} ${t.venue} ${t.item}`, q));

  const openEvents = new Set(matches.filter((t) => !t.done).map((t) => t.eventId));
  const eventIds = new Set(matches.map((t) => t.eventId));
  const visible = matches.filter((t) =>
    filter === "all" ? true : filter === "open" ? openEvents.has(t.eventId) : !openEvents.has(t.eventId)
  );

  return (
    <>
      <PageHeader
        title="Setup Checklists"
        subtitle="Equipment, stage, and seating requirements for approved campus events."
      />
      <Chips
        options={[
          { id: "open", label: "Pending setup", count: openEvents.size },
          { id: "done", label: "Ready", count: eventIds.size - openEvents.size },
          { id: "all", label: "All events", count: eventIds.size },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <div className="list">
        {visible.length ? (
          <TaskGroups app={app} tasks={visible} />
        ) : (
          <Empty title={filter === "open" ? "All caught up" : "No checklists here"} icon="checkCircle">
            Checklists are generated automatically when an event receives final approval.
          </Empty>
        )}
      </div>
    </>
  );
}
