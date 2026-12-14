import { useState } from "react";
import { audienceSummary, evaluateEventFit, isOwner } from "../lib/events";
import { ROLE_META } from "../lib/roles";
import { fmtDayParts, fmtRange, timeAgo } from "../lib/utils";
import { ApprovalStepper, Icon, StatusPill } from "./ui";

function Actions({ app, event }) {
  const stage = ROLE_META[app.role].stage;
  const buttons = [];

  if (stage && event.status === stage) {
    const isHod = app.role === "HOD";
    const reject = () =>
      app.ask({
        title: `${isHod ? "Decline" : "Reject"} "${event.title}"?`,
        body: `${event.ownerName} will receive a notification with your remarks.`,
        reasonLabel: isHod ? "Reason for declining" : "Rejection remarks",
        reasonPlaceholder: "State the reason (venue capacity, schedule conflict, etc.).",
        confirmLabel: isHod ? "Decline event" : "Reject event",
        danger: true,
        onConfirm: (reason) => app.decideEvent(event.id, "reject", reason),
      });

    const requestChanges = () =>
      app.ask({
        title: `Return "${event.title}" for correction?`,
        body: `${event.ownerName} will be notified with your remarks to revise the event.`,
        reasonLabel: "Correction remarks",
        reasonPlaceholder: "Specify what needs to be adjusted (venue, timing, attendance, etc.).",
        confirmLabel: "Send back for correction",
        onConfirm: (reason) => app.decideEvent(event.id, "request_changes", reason),
      });

    if (app.role === "Coordinator") {
      buttons.push(
        <button key="fwd" type="button" className="btn primary small" onClick={() => app.decideEvent(event.id, "forward")}>
          Send to HOD
        </button>,
        <button key="ok" type="button" className="btn small" onClick={() => app.decideEvent(event.id, "approve")}>
          Accept
        </button>
      );
    } else {
      buttons.push(
        <button key="ok" type="button" className="btn primary small" onClick={() => app.decideEvent(event.id, "approve")}>
          Accept
        </button>
      );
    }

    buttons.push(
      <button key="chg" type="button" className="btn small" onClick={requestChanges}>
        Return for Correction
      </button>
    );

    if (!app.demo && app.hods.length > 0) {
      buttons.push(
        <button key="reas" type="button" className="btn ghost small" onClick={() => app.setModal({ type: "reassign", event })}>
          Reassign HOD
        </button>
      );
    }

    buttons.push(
      <button key="no" type="button" className="btn danger-outline small" onClick={reject}>
        {isHod ? "Decline" : "Reject"}
      </button>
    );
  }

  if (isOwner(app, event) && !["rejected", "cancelled"].includes(event.status)) {
    if (!app.demo && ["coordinator_review", "changes_requested"].includes(event.status)) {
      buttons.push(
        <button key="resched" type="button" className="btn small" onClick={() => app.setModal({ type: "reschedule", event })}>
          {event.status === "changes_requested" ? "Revise & Resubmit" : "Edit Schedule"}
        </button>
      );
    }
    if (!app.demo && event.status === "approved") {
      buttons.push(
        <button key="ext" type="button" className="btn small" onClick={() => app.setModal({ type: "extension", event })}>
          Request Extension
        </button>
      );
    }
    buttons.push(
      <button
        key="wd"
        type="button"
        className="btn ghost small"
        onClick={() =>
          app.ask({
            title: `Cancel "${event.title}"?`,
            body: "The event and venue booking will be cancelled and involved staff notified.",
            confirmLabel: "Cancel event",
            danger: true,
            onConfirm: () => app.withdrawEvent(event.id),
          })
        }
      >
        Cancel Event
      </button>
    );
  }

  return buttons.length ? <div className="row-actions">{buttons}</div> : null;
}

function FitAlerts({ app, event }) {
  const { conflict, overCapacity, venueUnavailable, venue } = evaluateEventFit(app, event);
  if (!conflict && !overCapacity && !venueUnavailable) {
    return (
      <div className="fit-strip ok">
        <Icon name="checkCircle" size={14} />
        <span>Slot clear · Fits {venue?.capacity ? `${venue.capacity} seat` : "venue"} capacity</span>
      </div>
    );
  }
  return (
    <div className="fit-alerts">
      {conflict && (
        <div className="fit-strip danger">
          <Icon name="alert" size={14} />
          <span>
            Clash with {conflict.kind.toLowerCase()} "{conflict.title}" ({fmtRange(conflict.start, conflict.end)})
          </span>
        </div>
      )}
      {overCapacity && (
        <div className="fit-strip warn">
          <Icon name="alert" size={14} />
          <span>
            Expected turnout ({event.expectedParticipants}) exceeds {event.venue} capacity ({venue.capacity})
          </span>
        </div>
      )}
      {venueUnavailable && (
        <div className="fit-strip danger">
          <Icon name="alert" size={14} />
          <span>{event.venue} is currently marked unavailable</span>
        </div>
      )}
    </div>
  );
}

function Details({ event }) {
  return (
    <div className="details">
      <ApprovalStepper status={event.status} />
      <dl>
        <div>
          <dt>Requested by</dt>
          <dd>{event.ownerName}</dd>
        </div>
        <div>
          <dt>Target HOD</dt>
          <dd>{event.requested_hod_name || "Department HOD"}</dd>
        </div>
        <div>
          <dt>Expected attendance</dt>
          <dd>{event.expectedParticipants ? `${event.expectedParticipants} people` : "Not stated"}</dd>
        </div>
        <div>
          <dt>Open to</dt>
          <dd>{audienceSummary(event)}</dd>
        </div>
        <div>
          <dt>Equipment &amp; setup</dt>
          <dd>
            {event.requirements?.length || event.otherRequirements
              ? [...(event.requirements || []), event.otherRequirements].filter(Boolean).join(", ")
              : "No special requirements"}
          </dd>
        </div>
      </dl>

      {(event.status === "rejected" || event.status === "changes_requested") && event.decisionNote && (
        <p className="reason">
          <strong>{event.status === "rejected" ? "Rejection remarks: " : "Correction remarks: "}</strong>
          {event.decisionNote}
        </p>
      )}

      <ol className="timeline">
        {event.history.map((h, i) => (
          <li key={i}>
            <span>
              <strong>{h.action}</strong> by {h.by}
              {h.note ? `: ${h.note}` : ""}
            </span>
            <time>{timeAgo(h.at)}</time>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function EventRow({ app, event, showStepper = false, showFit = false }) {
  const [open, setOpen] = useState(false);
  const { day, mon } = fmtDayParts(event.date);

  return (
    <article className="row">
      <div className="date-block">
        <strong>{day}</strong>
        <span>{mon}</span>
      </div>

      <div className="row-main">
        <div className="row-title">
          <h3>{event.title}</h3>
          <StatusPill status={event.status} />
          <span className="pill grey">{event.type}</span>
        </div>
        <p className="meta">
          <span>
            <Icon name="clock" size={15} />
            {fmtRange(event.start, event.end)}
          </span>
          <span>
            <Icon name="pin" size={15} />
            {event.venue}
          </span>
          <span>
            <Icon name="building" size={15} />
            {event.department}
          </span>
          {event.expectedParticipants && (
            <span>
              <Icon name="users" size={15} />
              {event.expectedParticipants} guests
            </span>
          )}
        </p>

        {showStepper && !open && (
          <div className="row-stepper">
            <ApprovalStepper status={event.status} />
          </div>
        )}

        {showFit && <FitAlerts app={app} event={event} />}

        <div className="row-foot">
          <Actions app={app} event={event} />
          <button
            type="button"
            className="link-btn"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide details" : "Inspect timeline"}
          </button>
        </div>
        {open && <Details event={event} />}
      </div>
    </article>
  );
}
