import EventRow from "../EventRow";
import { HorizontalBarChart, PipelineDonutChart } from "../Charts";
import { evaluateEventFit, firstName, venueLoadData } from "../../lib/events";
import { ROLE_META } from "../../lib/roles";
import { greeting, todayISO } from "../../lib/utils";
import { Empty, Icon, PageHeader, Panel, RolePill, Stat } from "../ui";
import { CalendarPanel } from "./shared";

export default function CoordinatorDashboard({ app }) {
  const stage = ROLE_META.Coordinator.stage;
  const waiting = app.events
    .filter((e) => e.status === stage)
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));

  const alerts = waiting.filter((e) => {
    const fit = evaluateEventFit(app, e);
    return fit.conflict || fit.overCapacity || fit.venueUnavailable;
  });

  const today = todayISO();
  const pipelineData = [
    { name: "Needs Review", value: waiting.length, color: "#F59E0B" },
    { name: "With HOD", value: app.events.filter((e) => e.status === "hod_review").length, color: "#3B82F6" },
    { name: "Approved", value: app.events.filter((e) => e.status === "approved").length, color: "#10B981" },
    { name: "Rejected", value: app.events.filter((e) => e.status === "rejected").length, color: "#EF4444" },
  ];

  return (
    <>
      <div className="hero-banner coordinator">
        <div className="hero-copy">
          <div className="hero-meta">
            <RolePill role="Coordinator" />
            <span className="hero-dept">Operations &amp; Clash Control</span>
          </div>
          <h1>{greeting()}, {firstName(app.user.full_name)}</h1>
          <p>{ROLE_META.Coordinator.tagline}</p>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("queue")}>
            <Icon name="clipboard" size={16} /> Open Queue ({waiting.length})
          </button>
          <button type="button" className="btn light-solid" onClick={() => app.setModal({ type: "event" })}>
            <Icon name="plus" size={16} /> Create Event
          </button>
        </div>
      </div>

      <PageHeader
        title="Screening & Clash Desk"
        subtitle={
          waiting.length
            ? `${waiting.length} ${waiting.length === 1 ? "request awaits" : "requests await"} screening · ${alerts.length} clash/capacity alert${alerts.length === 1 ? "" : "s"}.`
            : "All incoming event requests have been screened."
        }
      />

      <div className="stats">
        <Stat label="Pending Screening" value={waiting.length} note="Awaiting coordinator" tone="amber" icon="clipboard" />
        <Stat
          label="Clash / Capacity Alerts"
          value={alerts.length}
          note={alerts.length ? "Requires slot verification" : "All queued slots clear"}
          tone={alerts.length ? "red" : "green"}
          icon="alert"
        />
        <Stat
          label="Forwarded to HOD"
          value={app.events.filter((e) => e.status === "hod_review").length}
          note="Pending final sign-off"
          tone="blue"
          icon="arrowRight"
        />
        <Stat
          label="Upcoming Approved"
          value={app.events.filter((e) => e.status === "approved" && e.date >= today).length}
          note="Confirmed campus events"
          tone="green"
          icon="checkCircle"
        />
      </div>

      <div className="split">
        <div className="stack">
          <Panel
            title="Priority Screening Queue"
            note="Automatic venue conflict & capacity checks run on every submission."
            action={
              waiting.length > 3 && (
                <button type="button" className="btn small" onClick={() => app.setNav("queue")}>
                  Full queue ({waiting.length})
                </button>
              )
            }
          >
            {waiting.length ? (
              <div className="list flush">
                {waiting.slice(0, 4).map((e) => (
                  <EventRow key={e.id} app={app} event={e} showFit />
                ))}
              </div>
            ) : (
              <Empty title="Screening queue is clear" icon="checkCircle">
                New faculty event requests will appear here automatically.
              </Empty>
            )}
          </Panel>

          <div className="two-col-inner">
            <Panel title="Venue Load (Next 14 Days)" note="Total scheduled events and meetings.">
              <HorizontalBarChart data={venueLoadData(app)} empty="No bookings in the next 14 days." />
            </Panel>

            <Panel title="Campus Request Mix" note="Distribution across workflow stages.">
              <PipelineDonutChart data={pipelineData} totalLabel="Total" />
            </Panel>
          </div>
        </div>

        <CalendarPanel app={app} />
      </div>
    </>
  );
}
