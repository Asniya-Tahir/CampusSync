import Calendar from "../Calendar";
import { calendarItems } from "../../lib/events";
import { fmtDayParts, fmtRange } from "../../lib/utils";
import { MeetingPill, Panel } from "../ui";

export function CalendarPanel({ app, approvedOnly = false, title = "Campus Calendar" }) {
  return (
    <Panel title={title} note={approvedOnly ? "Approved events requiring setup" : "Events and meetings across venues"}>
      <Calendar items={calendarItems(app, { approvedOnly })} />
    </Panel>
  );
}

export function MeetingList({ meetings, empty, onMore, moreLabel }) {
  if (!meetings.length) return <p className="muted pad">{empty}</p>;
  return (
    <>
      <ul className="compact-list">
        {meetings.map((m) => {
          const { day, mon } = m.date ? fmtDayParts(m.date) : { day: "–", mon: "" };
          return (
            <li key={m.id}>
              <span className="date-chip">
                <strong>{day}</strong>
                {mon}
              </span>
              <div>
                <strong>{m.title}</strong>
                <small>
                  {fmtRange(m.startTime, m.endTime)} · {m.venue || "Venue TBD"}
                </small>
              </div>
              <MeetingPill status={m.status} />
            </li>
          );
        })}
      </ul>
      {onMore && (
        <button type="button" className="link-btn panel-link" onClick={onMore}>
          {moreLabel}
        </button>
      )}
    </>
  );
}
