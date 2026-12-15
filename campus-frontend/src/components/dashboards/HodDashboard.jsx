import EventRow from "../EventRow";
import { BarMetricsChart, HorizontalBarChart } from "../Charts";
import { firstName, upcomingMeetings } from "../../lib/events";
import { ROLE_META } from "../../lib/roles";
import { greeting } from "../../lib/utils";
import { Empty, Icon, PageHeader, Panel, RolePill, Stat } from "../ui";
import { CalendarPanel, MeetingList } from "./shared";

export default function HodDashboard({ app }) {
  const stage = ROLE_META.HOD.stage;
  const waiting = app.events
    .filter(
      (e) =>
        e.status === stage &&
        (!e.requested_hod_id || Number(e.requested_hod_id) === Number(app.user.user_id))
    )
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));

  const dept = app.userDepartment;
  const deptEvents = dept ? app.events.filter((e) => e.department === dept) : app.events;
  const decided = deptEvents.filter((e) => e.status === "approved" || e.status === "rejected");
  const approvalRate = decided.length
    ? Math.round((deptEvents.filter((e) => e.status === "approved").length / decided.length) * 100)
    : 100;

  const totalTurnout = deptEvents
    .filter((e) => e.status !== "rejected")
    .reduce((sum, e) => sum + Number(e.expectedParticipants || 0), 0);

  const byDept = Object.entries(
    deptEvents.reduce((acc, e) => ({ ...acc, [e.department || dept || "Department"]: (acc[e.department || dept || "Department"] || 0) + 1 }), {})
  )
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  const byCategory = Object.entries(
    deptEvents.reduce((acc, e) => ({ ...acc, [e.type]: (acc[e.type] || 0) + 1 }), {})
  ).map(([name, value]) => ({ name, short: name.slice(0, 9), value }));

  const deptMembers = (app.peopleList || []).filter(
    (u) => !app.user?.department_id || Number(u.department_id) === Number(app.user.department_id)
  );

  return (
    <>
      <div className="hero-banner hod">
        <div className="hero-copy">
          <div className="hero-meta">
            <RolePill role="HOD" />
            {dept && <span className="hero-dept">{dept}</span>}
          </div>
          <h1>{greeting()}, {firstName(app.user.full_name)}</h1>
          <p>{ROLE_META.HOD.tagline}</p>
        </div>
        <div className="hero-actions">
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("timetables")}>
            <Icon name="table" size={16} /> Timetables
          </button>
          <button type="button" className="btn ghost-light" onClick={() => app.setNav("queue")}>
            <Icon name="check" size={16} /> Approvals ({waiting.length})
          </button>
          <button type="button" className="btn light-solid" onClick={() => app.setModal({ type: "meeting" })}>
            <Icon name="users" size={16} /> Schedule Meeting
          </button>
        </div>
      </div>

      <PageHeader
        title="Department Governance"
        subtitle={
          waiting.length
            ? `${waiting.length} coordinator-verified ${waiting.length === 1 ? "proposal awaits" : "proposals await"} your final sign-off.`
            : "All forwarded proposals have been decided."
        }
      />

      <div className="stats">
        <Stat label="Pending Final Sign-Off" value={waiting.length} note="Verified by coordinator" tone="blue" icon="check" />
        <Stat label="Department Approval Rate" value={`${approvalRate}%`} note={dept || "All departments"} tone="green" icon="trending" />
        <Stat label="Expected Attendance" value={totalTurnout} note="Projected participants" tone="violet" icon="users" />
        <Stat label="Department Events" value={deptEvents.length} note="Across all statuses" tone="indigo" icon="calendar" />
      </div>

      <div className="split">
        <div className="stack">
          <Panel
            title="Executive Approval Queue"
            note="Proposals forwarded by the coordinator for department authorization."
            action={
              waiting.length > 3 && (
                <button type="button" className="btn small" onClick={() => app.setNav("queue")}>
                  View all ({waiting.length})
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
              <Empty title="No pending approvals" icon="checkCircle">
                Forwarded proposals appear here once cleared by the coordinator.
              </Empty>
            )}
          </Panel>

          <div className="two-col-inner">
            <Panel title="Department Event Types" note={dept ? `Breakdown within ${dept}.` : "Department event breakdown."}>
              <BarMetricsChart data={byCategory} empty="No event requests in your department yet." color="#6D28D9" />
            </Panel>

            <Panel title="Department Faculty & Staff" note={`${deptMembers.length} active member${deptMembers.length === 1 ? "" : "s"} in ${dept || "your department"}.`}>
              {deptMembers.length ? (
                <ul className="compact-list">
                  {deptMembers.slice(0, 6).map((m) => (
                    <li key={m.user_id}>
                      <span className="avatar sm">{m.full_name.charAt(0)}</span>
                      <div>
                        <strong>{m.full_name}</strong>
                        <small>{m.role} · {m.email}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <HorizontalBarChart data={byDept} empty="No department submissions yet." />
              )}
            </Panel>
          </div>
        </div>

        <div className="stack">
          <CalendarPanel app={app} />
          <Panel title="Upcoming Meetings" note="Department & committee schedule.">
            <MeetingList
              meetings={upcomingMeetings(app, 3)}
              empty="No upcoming meetings."
              onMore={() => app.setNav("meetings")}
              moreLabel="Open meetings"
            />
          </Panel>
        </div>
      </div>
    </>
  );
}
