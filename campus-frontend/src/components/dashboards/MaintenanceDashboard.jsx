import { HorizontalBarChart } from "../Charts";
import { TaskGroups } from "../Pages";
import { firstName } from "../../lib/events";
import { ROLE_META } from "../../lib/roles";
import { greeting, shiftDay, todayISO } from "../../lib/utils";
import { Empty, Icon, PageHeader, Panel, ProgressBar, RolePill, Stat } from "../ui";
import { CalendarPanel } from "./shared";

export default function MaintenanceDashboard({ app }) {
  const today = todayISO();
  const soon = shiftDay(3);
  const open = app.tasks.filter((t) => !t.done);
  const done = app.tasks.filter((t) => t.done);
  const total = app.tasks.length;
  const pct = total ? Math.round((done.length / total) * 100) : 100;

  const urgentEvents = new Set(
    open.filter((t) => t.date >= today && t.date <= soon).map((t) => t.eventId)
  );
  const openEventIds = new Set(open.map((t) => t.eventId));
  const nextEventIds = [
    ...new Set(
      [...open]
        .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
        .map((t) => t.eventId)
    ),
  ].slice(0, 3);
  const nextTasks = app.tasks.filter((t) => nextEventIds.includes(t.eventId));

  // Aggregate requested equipment items across open & upcoming approved events
  const eqCounts = {};
  app.events
    .filter((e) => e.status === "approved" && e.date >= today)
    .forEach((e) => {
      (e.requirements || []).forEach((req) => {
        eqCounts[req] = (eqCounts[req] || 0) + 1;
      });
    });
  const equipmentData = Object.entries(eqCounts)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  return (
    <>
      <div className="hero-banner maintenance">
        <div className="hero-copy">
          <div className="hero-meta">
            <RolePill role="Maintenance" />
            <span className="hero-dept">Facilities &amp; Venue Readiness</span>
          </div>
          <h1>{greeting()}, {firstName(app.user.full_name)}</h1>
          <p>{ROLE_META.Maintenance.tagline}</p>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("venues")}>
            <Icon name="building" size={16} /> Inspect Venues
          </button>
          <button type="button" className="btn light-solid" onClick={() => app.setNav("tasks")}>
            <Icon name="wrench" size={16} /> All Checklists ({open.length})
          </button>
        </div>
      </div>

      <PageHeader
        title="Field Operations Board"
        subtitle={
          open.length
            ? `${open.length} open setup tasks across ${openEventIds.size} approved ${openEventIds.size === 1 ? "event" : "events"}.`
            : "Every approved venue setup checklist is complete."
        }
      />

      <div className="stats">
        <Stat label="Open Tasks" value={open.length} note="Pending completion" tone="amber" icon="wrench" />
        <Stat
          label="Urgent (< 72 hrs)"
          value={urgentEvents.size}
          note="Events starting soon"
          tone={urgentEvents.size ? "red" : "green"}
          icon="alert"
        />
        <Stat label="Events to Prepare" value={openEventIds.size} note="Approved venues" tone="cyan" icon="building" />
        <Stat label="Readiness Rate" value={`${pct}%`} note={`${done.length} of ${total} tasks done`} tone="green" icon="checkCircle" />
      </div>

      {total > 0 && (
        <Panel className="readiness-banner">
          <div className="readiness-banner-inner">
            <div>
              <strong>Overall Venue Preparation Progress</strong>
              <p className="muted">
                {done.length} completed · {open.length} remaining across approved campus events
              </p>
            </div>
            <div className="readiness-bar-box">
              <span>{pct}% Ready</span>
              <ProgressBar value={done.length} max={total} tone={pct === 100 ? "green" : "cyan"} />
            </div>
          </div>
        </Panel>
      )}

      <div className="split">
        <div className="stack">
          <Panel
            title="Priority Setup Queue"
            note="Tick off equipment and layout items as each venue is prepared."
            action={
              open.length > 0 && (
                <button type="button" className="btn small" onClick={() => app.setNav("tasks")}>
                  All checklists
                </button>
              )
            }
          >
            {nextTasks.length ? (
              <div className="list flush">
                <TaskGroups app={app} tasks={nextTasks} />
              </div>
            ) : (
              <Empty title="All venues are ready" icon="checkCircle">
                Setup checklists are generated automatically whenever an event is approved.
              </Empty>
            )}
          </Panel>

          <Panel title="Equipment Demand Ahead" note="Most requested items for upcoming approved events.">
            <HorizontalBarChart data={equipmentData} empty="No upcoming equipment allocations." />
          </Panel>
        </div>

        <CalendarPanel app={app} approvedOnly title="Approved Setup Schedule" />
      </div>
    </>
  );
}
