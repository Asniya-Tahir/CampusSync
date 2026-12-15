import { BarMetricsChart, HorizontalBarChart, PipelineDonutChart } from "../Charts";
import { venueLoadData } from "../../lib/events";
import { ROLE_META } from "../../lib/roles";
import { timeAgo } from "../../lib/utils";
import { Icon, PageHeader, Panel, ProgressBar, RolePill, Stat, StatusPill } from "../ui";
import { CalendarPanel } from "./shared";

export default function AdminDashboard({ app }) {
  const counts = {
    coordinator_review: app.events.filter((e) => e.status === "coordinator_review").length,
    hod_review: app.events.filter((e) => e.status === "hod_review").length,
    approved: app.events.filter((e) => e.status === "approved").length,
    rejected: app.events.filter((e) => e.status === "rejected").length,
  };

  const openVenues = app.venues.filter((v) => v.is_available !== false).length;
  const doneTasks = app.tasks.filter((t) => t.done).length;
  const totalTasks = app.tasks.length;

  const pipelineData = [
    { name: "Coordinator", value: counts.coordinator_review, color: "#F59E0B" },
    { name: "HOD Review", value: counts.hod_review, color: "#3B82F6" },
    { name: "Approved", value: counts.approved, color: "#10B981" },
    { name: "Rejected", value: counts.rejected, color: "#EF4444" },
  ];

  const byDept = Object.entries(
    app.events.reduce((acc, e) => ({ ...acc, [e.department]: (acc[e.department] || 0) + 1 }), {})
  )
    .map(([name, value]) => ({
      name,
      short: name.split(" ")[0].slice(0, 8),
      value,
    }))
    .sort((a, b) => b.value - a.value);

  const activity = app.events
    .flatMap((e) => e.history.map((h) => ({ ...h, title: e.title, status: e.status })))
    .sort((a, b) => b.at - a.at)
    .slice(0, 6);

  return (
    <>
      <div className="hero-banner admin">
        <div className="hero-copy">
          <div className="hero-meta">
            <RolePill role="Admin" />
            <span className="hero-dept">Institution Command Center</span>
          </div>
          <h1>Campus Operations Overview</h1>
          <p>{ROLE_META.Admin.tagline}</p>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("users")}>
            <Icon name="shield" size={16} /> User Management ({app.peopleList.length})
          </button>
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("venues")}>
            <Icon name="building" size={16} /> Venues ({openVenues}/{app.venues.length})
          </button>
          <button type="button" className="btn light-solid" onClick={() => app.setModal({ type: "meeting" })}>
            <Icon name="plus" size={16} /> Schedule Meeting
          </button>
        </div>
      </div>

      <PageHeader
        title="Executive Telemetry"
        subtitle="Real-time view of accounts, venue capacity, workflow bottlenecks, and operational readiness."
      />

      <div className="stats six">
        <Stat label="People" value={app.peopleList.length} note="Registered accounts" tone="indigo" icon="users" />
        <Stat label="Venues Open" value={`${openVenues}/${app.venues.length}`} note="Bookable spaces" tone="green" icon="building" />
        <Stat label="Total Events" value={app.events.length} note="All lifecycle stages" tone="blue" icon="calendar" />
        <Stat
          label="Pending Bottlenecks"
          value={counts.coordinator_review + counts.hod_review}
          note="Awaiting sign-off"
          tone="amber"
          icon="clock"
        />
        <Stat label="Meetings" value={app.meetings.length} note="Campus schedule" tone="violet" icon="activity" />
        <Stat
          label="Setup Done"
          value={totalTasks ? `${doneTasks}/${totalTasks}` : "0/0"}
          note="Maintenance tasks"
          tone="cyan"
          icon="wrench"
        />
      </div>

      <div className="split">
        <div className="stack">
          <div className="two-col-inner">
            <Panel title="Request Pipeline" note="Status distribution across all event proposals.">
              <PipelineDonutChart data={pipelineData} totalLabel="Events" />
            </Panel>

            <Panel title="Busiest Venues" note="Confirmed & pending bookings (14 days).">
              <HorizontalBarChart data={venueLoadData(app)} empty="No upcoming bookings." />
            </Panel>
          </div>

          <Panel title="Department Volume" note="Event proposals grouped by organizing department.">
            <BarMetricsChart data={byDept} empty="No department events submitted yet." color="#0EA5E9" />
          </Panel>

          <div className="two-col-inner">
            <Panel title="Live System Audit Feed" note="Latest approvals, forwards, and submissions.">
              {activity.length ? (
                <ul className="compact-list">
                  {activity.map((a, i) => (
                    <li key={i}>
                      <span className="avatar sm">{a.by.charAt(0)}</span>
                      <div>
                        <strong>{a.title}</strong>
                        <small>
                          {a.action} · {a.by}
                        </small>
                      </div>
                      <div className="audit-right">
                        <StatusPill status={a.status} />
                        <time>{timeAgo(a.at)}</time>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted pad">Activity appears here as requests move through stages.</p>
              )}
            </Panel>

            <Panel
              title="Venue Health Monitor"
              note="Quick status across campus spaces."
              action={
                <button type="button" className="btn small" onClick={() => app.setNav("venues")}>
                  Manage
                </button>
              }
            >
              <ul className="venue-health-list">
                {app.venues.slice(0, 5).map((v) => (
                  <li key={v.venue_id}>
                    <div>
                      <strong>{v.venue_name}</strong>
                      <small>{v.capacity} seats · {v.buffer_minutes || 0}m buffer</small>
                    </div>
                    <div className="vh-right">
                      <span className={`pill ${v.is_available === false ? "red" : "green"}`}>
                        {v.is_available === false ? "Offline" : "Online"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {totalTasks > 0 && (
                <div className="readiness-foot">
                  <div className="readiness-row">
                    <span>Overall Setup Readiness</span>
                    <b>{Math.round((doneTasks / totalTasks) * 100)}%</b>
                  </div>
                  <ProgressBar value={doneTasks} max={totalTasks} tone="green" />
                </div>
              )}
            </Panel>
          </div>
        </div>

        <CalendarPanel app={app} title="Master Calendar" />
      </div>
    </>
  );
}
