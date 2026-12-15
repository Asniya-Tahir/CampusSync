import { useEffect, useRef, useState } from "react";
import { ROLE_META } from "../lib/roles";
import { initials, timeAgo } from "../lib/utils";
import { Icon, Logo, RolePill } from "./ui";

const DEMO_ROLES = ["Faculty", "Coordinator", "HOD", "Admin", "Maintenance"];

const CAT_ICON = {
  Approvals: "checkCircle",
  Venue: "pin",
  Events: "calendar",
  Setup: "wrench",
  System: "info",
};

function badgeFor(app, id) {
  if (id === "notifications") return app.unread;
  if (id === "tasks") return app.tasks.filter((t) => !t.done).length;
  if (id === "queue") {
    const stage = ROLE_META[app.role].stage;
    return app.events.filter((e) => e.status === stage).length;
  }
  return 0;
}

const API_LABEL = {
  online: "API Connected",
  demo: "Interactive Demo",
  checking: "Connecting…",
  offline: "Server Offline",
};

function Notifications({ app }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const dismiss = () => setOpen(false);
    const close = (e) => ref.current && !ref.current.contains(e.target) && dismiss();
    const esc = (e) => e.key === "Escape" && dismiss();
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const recent = app.notices.slice(0, 8);

  return (
    <div className="popover-wrap" ref={ref}>
      <button
        type="button"
        className="icon-btn bordered"
        onClick={() => setOpen(!open)}
        aria-label={`Notifications${app.unread ? `, ${app.unread} unread` : ""}`}
        aria-expanded={open}
      >
        <Icon name="bell" />
        {app.unread > 0 && <span className="dot-badge">{app.unread > 9 ? "9+" : app.unread}</span>}
      </button>
      {open && (
        <div className="popover" role="dialog" aria-label="Notifications">
          <div className="popover-head">
            <strong>Notifications ({app.unread} unread)</strong>
            {app.unread > 0 && (
              <button
                type="button"
                className="link-btn"
                onClick={() => app.markAllNotificationsRead()}
              >
                Mark all read
              </button>
            )}
          </div>
          {recent.length === 0 ? (
            <p className="popover-empty">
              {app.demo
                ? "Sign in with a real account to receive backend & email notifications."
                : "All caught up. Role-scoped updates appear here."}
            </p>
          ) : (
            <ul>
              {recent.map((n) => {
                const ts = n.created_at ? new Date(n.created_at).getTime() : 0;
                return (
                  <li
                    key={n.notification_id}
                    className={n.is_read ? "pop-read" : "pop-unread"}
                  >
                    <div className="pop-row">
                      <span className="pop-icon">
                        <Icon name={CAT_ICON[n.category] || "bell"} size={15} />
                      </span>
                      <div className="pop-copy">
                        <strong>{n.title}</strong>
                        <span>{n.message}</span>
                        <div className="pop-meta">
                          <time>{ts ? timeAgo(ts) : "just now"}</time>
                          {!n.is_read && (
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => app.markNotificationRead(n.notification_id)}
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="popover-foot">
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setOpen(false);
                app.setNav("notifications");
              }}
            >
              View full notification history →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Shell({ app, children }) {
  const meta = ROLE_META[app.role];
  const [menu, setMenu] = useState(false);
  const current = meta.nav.find((n) => n.id === app.nav) || meta.nav[0];

  const go = (id) => {
    app.setNav(id);
    app.setSearch("");
    setMenu(false);
  };

  return (
    <div className="shell">
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <button type="button" className="sidebar-brand" onClick={() => go("overview")}>
          <Logo />
          <span>
            CampusSync
            <small>Events &amp; Meetings</small>
          </span>
        </button>

        <div className={`role-chip ${meta.tone}`}>
          <span>Workspace Role</span>
          <strong>{meta.label}</strong>
          {app.userDepartment && <small>{app.userDepartment}</small>}
        </div>

        <nav className="side-nav" aria-label="Main">
          {meta.nav.map((item) => {
            const count = badgeFor(app, item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${current.id === item.id ? "active" : ""}`}
                aria-current={current.id === item.id ? "page" : undefined}
                onClick={() => go(item.id)}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {count > 0 && <b className="nav-count">{count}</b>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className={`conn ${app.api}`}>
            <i />
            <span>{API_LABEL[app.api]}</span>
            {app.api === "offline" && (
              <button type="button" className="link-btn" onClick={app.reload}>
                Retry
              </button>
            )}
          </div>
          <div className="user-card">
            <span className="avatar">{initials(app.user.full_name)}</span>
            <span className="user-copy">
              <strong>{app.user.full_name}</strong>
              <small>{app.user.email}</small>
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() =>
                app.ask({
                  title: "Confirm Logout",
                  body: "Are you sure you want to log out of CampusSync?",
                  confirmLabel: "Logout",
                  danger: true,
                  onConfirm: () => app.signOut(),
                })
              }
              aria-label="Logout"
              title="Logout"
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Open menu">
            <Icon name="menu" />
          </button>

          <label className="search">
            <Icon name="search" size={16} />
            <input
              value={app.search}
              onChange={(e) => app.setSearch(e.target.value)}
              placeholder={`Search ${current.label.toLowerCase()}…`}
              aria-label="Search"
            />
          </label>

          <div className="topbar-actions">
            {app.demo ? (
              <label className="role-switcher" title="Switch demo role">
                <span className="switcher-label">Demo Role</span>
                <select
                  value={app.role}
                  onChange={(e) => app.enterDemo(e.target.value)}
                  aria-label="Switch demo role"
                >
                  {DEMO_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_META[r].label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="topbar-role-badge">
                <RolePill role={app.role} />
              </div>
            )}

            {meta.canCreateEvent && (
              <button
                type="button"
                className="btn primary small hide-sm"
                onClick={() => app.setModal({ type: "event" })}
              >
                <Icon name="plus" size={15} /> Create Event
              </button>
            )}

            <button
              type="button"
              className="icon-btn bordered"
              onClick={() => app.setDark(!app.dark)}
              aria-label={app.dark ? "Switch to light theme" : "Switch to dark theme"}
              title={app.dark ? "Light theme" : "Dark theme"}
            >
              <Icon name={app.dark ? "sun" : "moon"} />
            </button>
            <Notifications app={app} />
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
