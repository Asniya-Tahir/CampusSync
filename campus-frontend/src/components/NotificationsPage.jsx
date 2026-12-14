import { useMemo, useState } from "react";
import { timeAgo } from "../lib/utils";
import { Empty, Icon, PageHeader } from "./ui";

const CATEGORIES = ["All", "Approvals", "Venue", "Events", "Setup", "System"];

const CATEGORY_ICON = {
  Approvals: "checkCircle",
  Venue: "pin",
  Events: "calendar",
  Setup: "wrench",
  System: "info",
};

const CATEGORY_TONE = {
  Approvals: "amber",
  Venue: "blue",
  Events: "green",
  Setup: "cyan",
  System: "grey",
};

export default function NotificationsPage({ app }) {
  const [category, setCategory] = useState("All");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const q = app.search.trim().toLowerCase();

  const counts = useMemo(() => {
    const map = { All: app.notices.length };
    CATEGORIES.slice(1).forEach((c) => {
      map[c] = app.notices.filter((n) => (n.category || "System") === c).length;
    });
    return map;
  }, [app.notices]);

  const list = useMemo(() => {
    return app.notices.filter((n) => {
      const cat = n.category || "System";
      if (category !== "All" && cat !== category) return false;
      if (unreadOnly && n.is_read) return false;
      if (q && !`${n.title || ""} ${n.message || ""} ${cat}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [app.notices, category, unreadOnly, q]);

  const handleRead = async (n) => {
    if (!n.is_read) {
      await app.markNotificationRead(n.notification_id);
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Role-scoped workflow updates, approvals, venue alerts, setup assignments, and reminders."
        actions={
          <>
            <button
              type="button"
              className={`btn ${unreadOnly ? "primary" : ""}`}
              onClick={() => setUnreadOnly(!unreadOnly)}
            >
              {unreadOnly ? "Showing Unread Only" : `Unread (${app.unread})`}
            </button>
            {app.unread > 0 && (
              <button type="button" className="btn primary" onClick={app.markAllNotificationsRead}>
                <Icon name="check" size={16} /> Mark all as read
              </button>
            )}
          </>
        }
      />

      <div className="chips" role="tablist" aria-label="Notification categories">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            role="tab"
            aria-selected={category === c}
            className={`chip ${category === c ? "on" : ""}`}
            onClick={() => setCategory(c)}
          >
            {c}
            <span>{counts[c] || 0}</span>
          </button>
        ))}
      </div>

      {list.length ? (
        <div className="notif-list">
          {list.map((n) => {
            const cat = n.category || "System";
            const ts = n.created_at ? new Date(n.created_at).getTime() : 0;
            return (
              <article
                key={n.notification_id}
                className={`notif-card ${n.is_read ? "read" : "unread"}`}
              >
                <span className={`notif-icon ${CATEGORY_TONE[cat] || "grey"}`}>
                  <Icon name={CATEGORY_ICON[cat] || "bell"} size={18} />
                </span>

                <div className="notif-body">
                  <div className="notif-top">
                    <div className="notif-title-wrap">
                      {!n.is_read && <span className="unread-dot" aria-label="Unread" />}
                      <h3>{n.title}</h3>
                      <span className={`pill ${CATEGORY_TONE[cat] || "grey"}`}>{cat}</span>
                    </div>
                    <time title={n.created_at ? new Date(n.created_at).toLocaleString() : ""}>
                      {ts ? timeAgo(ts) : "just now"}
                    </time>
                  </div>

                  <p className="notif-msg">{n.message}</p>

                  <div className="notif-foot">
                    <span className="notif-status-text">
                      {n.is_read ? "Read" : "Unread"}
                    </span>
                    {!n.is_read && (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => handleRead(n)}
                      >
                        <Icon name="check" size={14} /> Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty
          title={unreadOnly ? "No unread notifications" : "No notifications in this category"}
          icon="bell"
        >
          {app.demo
            ? "Sign in with a live account to receive persistent PostgreSQL & email notifications."
            : "Workflow alerts for events, approvals, venues, meetings, and setup tasks appear here automatically."}
        </Empty>
      )}
    </>
  );
}
