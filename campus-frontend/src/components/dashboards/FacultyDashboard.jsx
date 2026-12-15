import EventRow from "../EventRow";
import { BarMetricsChart } from "../Charts";
import { firstName, isOwner, upcomingMeetings } from "../../lib/events";
import { ROLE_META } from "../../lib/roles";
import { greeting, todayISO } from "../../lib/utils";
import { Empty, Icon, PageHeader, Panel, RolePill, Stat } from "../ui";
import { CalendarPanel, MeetingList } from "./shared";

const inReview = (e) => e.status === "coordinator_review" || e.status === "hod_review";

export default function FacultyDashboard({ app }) {
  const mine = app.events.filter((e) => isOwner(app, e));
  const recent = [...mine].sort((a, b) => b.createdAt - a.createdAt);
  const upcomingApproved = mine.filter((e) => e.status === "approved" && e.date >= todayISO());
  const meetings = upcomingMeetings(app);

  const statusChart = [
    { name: "Coordinator", short: "Coord", value: mine.filter((e) => e.status === "coordinator_review").length, color: "#F59E0B" },
    { name: "HOD Sign-off", short: "HOD", value: mine.filter((e) => e.status === "hod_review").length, color: "#3B82F6" },
    { name: "Approved", short: "Approved", value: mine.filter((e) => e.status === "approved").length, color: "#10B981" },
    { name: "Rejected", short: "Rejected", value: mine.filter((e) => e.status === "rejected").length, color: "#EF4444" },
  ];

  return (
    <>
      <div className="hero-banner faculty">
        <div className="hero-copy">
          <div className="hero-meta">
            <RolePill role="Faculty" />
            {app.userDepartment && <span className="hero-dept">{app.userDepartment}</span>}
          </div>
          <h1>{greeting()}, {firstName(app.user.full_name)}</h1>
          <p>{ROLE_META.Faculty.tagline}</p>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("maintenance")}>
            <Icon name="wrench" size={16} /> Maintenance Request
          </button>
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("venues")}>
            <Icon name="building" size={16} /> Browse Venues
          </button>
          <button type="button" className="btn ghost-light" onClick={() => app.setModal({ type: "meeting" })}>
            <Icon name="users" size={16} /> Schedule Meeting
          </button>
          <button type="button" className="btn light-solid" onClick={() => app.setModal({ type: "event" })}>
            <Icon name="plus" size={16} /> Create Event
          </button>
        </div>
      </div>

      <PageHeader
        title="Personal Workspace"
        subtitle="Live tracking for your event proposals, approval stages, and faculty meetings."
      />

      <div className="stats">
        <Stat label="Events Created" value={mine.length} note="Created by you" tone="indigo" icon="layers" />
        <Stat label="Awaiting HOD" value={mine.filter(inReview).length} note="Pending accept or decline" tone="amber" icon="clock" />
        <Stat label="Accepted Ahead" value={upcomingApproved.length} note="Confirmed & scheduled" tone="green" icon="checkCircle" />
        <Stat label="Declined" value={mine.filter((e) => e.status === "rejected").length} note="View remarks" tone="red" icon="xCircle" />
      </div>

      <div className="split">
        <div className="stack">
          <Panel
            title="Active Event Tracker"
            note="Follow each proposal through coordinator screening and HOD approval."
            action={
              mine.length > 3 && (
                <button type="button" className="btn small" onClick={() => app.setNav("events")}>
                  View all ({mine.length})
                </button>
              )
            }
          >
            {recent.length ? (
              <div className="list flush">
                {recent.slice(0, 3).map((e) => (
                  <EventRow key={e.id} app={app} event={e} showStepper />
                ))}
              </div>
            ) : (
              <Empty
                title="No events created yet"
                action={
                  <button type="button" className="btn primary" onClick={() => app.setModal({ type: "event" })}>
                    Create your first event
                  </button>
                }
              >
                Pick a venue and time slot. Real-time clash detection runs automatically.
              </Empty>
            )}
          </Panel>

          <div className="two-col-inner">
            <Panel title="My Request Pipeline" note="Breakdown by current workflow stage.">
              <BarMetricsChart data={statusChart} empty="Submit an event to see stage analytics." />
            </Panel>

            <Panel title="Upcoming Meetings" note="Scheduled faculty syncs & reviews.">
              <MeetingList
                meetings={meetings}
                empty="No upcoming meetings."
                onMore={() => app.setNav("meetings")}
                moreLabel="Open all meetings"
              />
            </Panel>
          </div>
        </div>

        <div className="stack">
          <CalendarPanel app={app} />
        </div>
      </div>
    </>
  );
}
