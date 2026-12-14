import { shiftDay, todayISO, toMin } from "./utils";

export const STATUS = {
  coordinator_review: { label: "Coordinator Review", tone: "amber", step: 1 },
  hod_review: { label: "HOD Approval", tone: "blue", step: 2 },
  changes_requested: { label: "Needs Correction", tone: "violet", step: 1 },
  approved: { label: "Approved", tone: "green", step: 3 },
  rejected: { label: "Rejected", tone: "red", step: -1 },
  cancelled: { label: "Cancelled", tone: "grey", step: -1 },
};

export const MEETING_TONE = {
  Pending: "amber",
  Accepted: "green",
  Declined: "red",
  Completed: "grey",
  Cancelled: "grey",
};

export const REQUIREMENT_OPTIONS = [
  "Stage",
  "Smart TV",
  "Lamp stand",
  "Projector",
  "Microphone and speakers",
  "Chairs",
  "Desks",
];

export const AUDIENCE_LABEL = {
  all_students: "All students",
  selected_departments: "Selected departments",
  specific_students: "Invited students only",
  faculty_only: "Faculty only",
  custom: "Custom audience",
};

export function audienceSummary(e) {
  let text = AUDIENCE_LABEL[e.participantType] || "All students";
  if (e.participantType === "selected_departments" && e.participantDepartments?.length) {
    text = e.participantDepartments.join(", ");
  }
  if (e.participantType === "custom" && e.customAudience) text = e.customAudience;
  if (e.participantYears?.length) {
    text += ` · Year ${e.participantYears.join(", ")}`;
  }
  return text;
}

/**
 * Finds an existing booking that overlaps the requested slot.
 * The venue's setup buffer is added around bookings that already exist.
 */
export function findConflict({ events, meetings, venueName, date, start, end, buffer = 0, ignoreId }) {
  if (!venueName || !date || !start || !end || toMin(end) <= toMin(start)) return null;
  const s = toMin(start);
  const e = toMin(end);
  const clash = (aStart, aEnd) =>
    toMin(aStart) - buffer < e && toMin(aEnd) + buffer > s;

  const event = events.find(
    (x) =>
      x.id !== ignoreId &&
      !["rejected", "cancelled"].includes(x.status) &&
      x.venue === venueName &&
      x.date === date &&
      clash(x.start, x.end)
  );
  if (event) return { title: event.title, start: event.start, end: event.end, kind: "Event" };

  const meeting = meetings.find(
    (m) =>
      m.id !== ignoreId &&
      m.venue === venueName &&
      m.date === date &&
      !["Declined", "Cancelled"].includes(m.status) &&
      clash(m.startTime, m.endTime)
  );
  if (meeting) return { title: meeting.title, start: meeting.startTime, end: meeting.endTime, kind: "Meeting" };
  return null;
}

/** Evaluates clash and capacity fit for an event during review. */
export function evaluateEventFit(app, event) {
  const venue = app.venues.find((v) => v.venue_name === event.venue);
  const conflict = findConflict({
    events: app.events,
    meetings: app.meetings,
    venueName: event.venue,
    date: event.date,
    start: event.start,
    end: event.end,
    buffer: Number(venue?.buffer_minutes || 0),
    ignoreId: event.id,
  });
  const capacity = Number(venue?.capacity || 0);
  const turnout = Number(event.expectedParticipants || 0);
  const overCapacity = capacity > 0 && turnout > capacity;
  const venueUnavailable = venue && venue.is_available === false;
  return { venue, conflict, overCapacity, venueUnavailable };
}

export function buildTasks(event) {
  const items = ["Open the venue and arrange the layout", ...(event.requirements || [])];
  if (event.otherRequirements?.trim()) items.push(event.otherRequirements.trim());
  return items.map((item, i) => ({
    id: `${event.id}:${i}`,
    eventId: event.id,
    eventTitle: event.title,
    venue: event.venue,
    date: event.date,
    start: event.start,
    end: event.end,
    item,
    done: false,
  }));
}

export function calendarItems(app, { approvedOnly = false } = {}) {
  const events = app.events
    .filter((e) => (approvedOnly ? e.status === "approved" : !["rejected", "cancelled"].includes(e.status)))
    .map((e) => ({
      date: e.date,
      title: e.title,
      start: e.start,
      end: e.end,
      venue: e.venue,
      status: e.status,
      kind: "Event",
    }));
  const meetings = app.meetings
    .filter((m) => m.date && !["Declined", "Cancelled"].includes(m.status))
    .map((m) => ({
      date: m.date,
      title: m.title,
      start: m.startTime,
      end: m.endTime,
      venue: m.venue,
      status: m.status,
      kind: "Meeting",
    }));
  return approvedOnly ? events : [...events, ...meetings];
}

export function isOwner(app, event) {
  return Number(event.ownerId) === Number(app.user.user_id) || event.ownerId === app.user.user_id;
}

export const firstName = (name = "") =>
  name.replace(/^(Dr|Prof|Mr|Mrs|Ms)\.?\s+/i, "").split(" ")[0];

export function venueLoadData(app) {
  const from = todayISO();
  const to = shiftDay(14);
  const counts = {};
  app.events
    .filter((e) => !["rejected", "cancelled"].includes(e.status) && e.date >= from && e.date <= to)
    .forEach((e) => {
      counts[e.venue] = (counts[e.venue] || 0) + 1;
    });
  app.meetings
    .filter((m) => !["Declined", "Cancelled"].includes(m.status) && m.date >= from && m.date <= to && m.venue)
    .forEach((m) => {
      counts[m.venue] = (counts[m.venue] || 0) + 1;
    });
  return Object.entries(counts)
    .map(([name, value]) => ({
      name,
      short: name.length > 11 ? `${name.slice(0, 10)}…` : name,
      value,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
}

export function upcomingMeetings(app, limit = 4) {
  const today = todayISO();
  return app.meetings
    .filter((m) => m.date >= today && !["Declined", "Cancelled"].includes(m.status))
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
    .slice(0, limit);
}
