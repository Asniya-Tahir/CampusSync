import { useMemo, useState } from "react";
import { REQUIREMENT_OPTIONS, findConflict } from "../lib/events";
import { fmtRange, shiftDay, todayISO, toMin } from "../lib/utils";
import { Modal } from "./ui";

const EVENT_TYPES = ["Technical", "Workshop", "Seminar", "Cultural", "Sports", "Other"];

function toggleIn(list, value, on) {
  return on ? [...list, value] : list.filter((x) => x !== value);
}

/** Shows whether the chosen slot is free, using the venue's setup buffer. */
function Availability({ conflict, venue, ready, overCapacity }) {
  if (!ready) return null;
  if (conflict) {
    return (
      <div className="form-error" role="alert">
        {venue.venue_name} is already booked for {conflict.title}, {fmtRange(conflict.start, conflict.end)}
        {venue.buffer_minutes ? ` (including a ${venue.buffer_minutes} minute setup buffer)` : ""}. Choose another
        time or venue.
      </div>
    );
  }
  return (
    <>
      <div className="form-ok">{venue.venue_name} is free for this slot.</div>
      {overCapacity && (
        <div className="form-warn">
          Expected attendance is above the venue capacity of {venue.capacity}.
        </div>
      )}
    </>
  );
}

export function EventForm({ app, onClose, initialVenue }) {
  const firstVenue = app.venues.find((v) => v.is_available !== false) || app.venues[0];
  const [form, setForm] = useState({
    title: "",
    type: "Technical",
    otherType: "",
    department: app.userDepartment || app.departments[0]?.department_name || "",
    date: shiftDay(1),
    start: "10:00",
    end: "11:00",
    venue: initialVenue || firstVenue?.venue_name || "",
    requirements: [],
    otherRequirements: "",
    expectedParticipants: "",
    participantType: "all_students",
    participantDepartments: [],
    participantYears: [],
    invitedStudents: "",
    customAudience: "",
    participationMethod: "announcement",
  });
  const [error, setError] = useState("");

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const venue = app.venues.find((v) => v.venue_name === form.venue);
  const timesValid = toMin(form.end) > toMin(form.start);

  const conflict = useMemo(
    () =>
      findConflict({
        events: app.events,
        meetings: app.meetings,
        venueName: form.venue,
        date: form.date,
        start: form.start,
        end: form.end,
        buffer: Number(venue?.buffer_minutes || 0),
      }),
    [app.events, app.meetings, form.venue, form.date, form.start, form.end, venue]
  );

  const overCapacity =
    venue?.capacity && form.expectedParticipants && Number(form.expectedParticipants) > Number(venue.capacity);

  function submit(e) {
    e.preventDefault();
    if (!form.title.trim()) return setError("Enter an event title.");
    if (!form.venue) return setError("Choose a venue.");
    if (form.date < todayISO()) return setError("Choose a date that is today or later.");
    if (!timesValid) return setError("The end time must be later than the start time.");
    if (form.expectedParticipants !== "" && Number(form.expectedParticipants) < 1)
      return setError("Expected attendance must be at least 1.");
    if (conflict) return setError("The venue is not free at that time. Choose another slot.");
    app.createEvent(form);
    app.setNav("events");
    onClose();
  }

  return (
    <Modal
      wide
      title="Request an event"
      subtitle="Your coordinator reviews the request first. The HOD approves it if required."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <fieldset>
            <legend>Event details</legend>
            <label className="field">
              <span>Title</span>
              <input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="Annual technical symposium" autoFocus required />
            </label>
            <div className="field-row">
              <label className="field">
                <span>Type</span>
                <select value={form.type} onChange={(e) => set({ type: e.target.value })}>
                  {EVENT_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Department</span>
                <select value={form.department} onChange={(e) => set({ department: e.target.value })}>
                  {app.departments.map((d) => (
                    <option key={d.department_id}>{d.department_name}</option>
                  ))}
                </select>
              </label>
            </div>
            {form.type === "Other" && (
              <label className="field">
                <span>Describe the event type</span>
                <input value={form.otherType} onChange={(e) => set({ otherType: e.target.value })} />
              </label>
            )}
          </fieldset>

          <fieldset>
            <legend>Date and venue</legend>
            <div className="field-row three">
              <label className="field">
                <span>Date</span>
                <input type="date" min={todayISO()} value={form.date} onChange={(e) => set({ date: e.target.value })} required />
              </label>
              <label className="field">
                <span>Start</span>
                <input type="time" value={form.start} onChange={(e) => set({ start: e.target.value })} required />
              </label>
              <label className="field">
                <span>End</span>
                <input type="time" value={form.end} onChange={(e) => set({ end: e.target.value })} required />
              </label>
            </div>
            <label className="field">
              <span>Venue</span>
              <select value={form.venue} onChange={(e) => set({ venue: e.target.value })} required>
                <option value="">Select a venue</option>
                {app.venues.map((v) => (
                  <option key={v.venue_id} value={v.venue_name} disabled={v.is_available === false}>
                    {v.venue_name}
                    {v.capacity ? `, ${v.capacity} seats` : ""}
                    {v.is_available === false ? " (unavailable)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <Availability conflict={conflict} venue={venue || {}} ready={Boolean(venue) && timesValid && Boolean(form.date)} overCapacity={overCapacity} />
          </fieldset>

          <fieldset>
            <legend>What the venue needs</legend>
            <div className="check-grid">
              {REQUIREMENT_OPTIONS.map((item) => (
                <label className="check" key={item}>
                  <input
                    type="checkbox"
                    checked={form.requirements.includes(item)}
                    onChange={(e) => set({ requirements: toggleIn(form.requirements, item, e.target.checked) })}
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
            <div className="field-row">
              <label className="field">
                <span>Expected attendance</span>
                <input type="number" min="1" value={form.expectedParticipants} onChange={(e) => set({ expectedParticipants: e.target.value })} placeholder="100" />
              </label>
              <label className="field">
                <span>Anything else</span>
                <input value={form.otherRequirements} onChange={(e) => set({ otherRequirements: e.target.value })} placeholder="Extra tables, water, signage" />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Who can attend</legend>
            <div className="field-row">
              <label className="field">
                <span>Audience</span>
                <select
                  value={form.participantType}
                  onChange={(e) =>
                    set({
                      participantType: e.target.value,
                      participantDepartments: [],
                      participantYears: [],
                      invitedStudents: "",
                      customAudience: "",
                    })
                  }
                >
                  <option value="all_students">Everyone in the college</option>
                  <option value="selected_departments">Selected departments</option>
                  <option value="specific_students">Invited students only</option>
                  <option value="faculty_only">Faculty only</option>
                  <option value="custom">Other audience</option>
                </select>
              </label>
              <label className="field">
                <span>How people join</span>
                <select value={form.participationMethod} onChange={(e) => set({ participationMethod: e.target.value })}>
                  <option value="announcement">Open attendance</option>
                  <option value="registration">Registration required</option>
                  <option value="invitation">Direct invitation</option>
                </select>
              </label>
            </div>

            {form.participantType === "selected_departments" && (
              <div className="check-grid">
                {app.departments.map((d) => (
                  <label className="check" key={d.department_id}>
                    <input
                      type="checkbox"
                      checked={form.participantDepartments.includes(d.department_name)}
                      onChange={(e) =>
                        set({ participantDepartments: toggleIn(form.participantDepartments, d.department_name, e.target.checked) })
                      }
                    />
                    <span>{d.department_name}</span>
                  </label>
                ))}
              </div>
            )}

            {["all_students", "selected_departments"].includes(form.participantType) && (
              <>
                <div className="check-grid years">
                  {["1", "2", "3", "4"].map((y) => (
                    <label className="check" key={y}>
                      <input
                        type="checkbox"
                        checked={form.participantYears.includes(y)}
                        onChange={(e) => set({ participantYears: toggleIn(form.participantYears, y, e.target.checked) })}
                      />
                      <span>Year {y}</span>
                    </label>
                  ))}
                </div>
                <p className="hint">Leave all years unticked to include every year.</p>
              </>
            )}

            {form.participantType === "specific_students" && (
              <label className="field">
                <span>Student IDs or email addresses</span>
                <textarea rows={3} value={form.invitedStudents} onChange={(e) => set({ invitedStudents: e.target.value })} placeholder="Separate entries with commas" />
              </label>
            )}
            {form.participantType === "custom" && (
              <label className="field">
                <span>Describe the audience</span>
                <textarea rows={3} value={form.customAudience} onChange={(e) => set({ customAudience: e.target.value })} />
              </label>
            )}
          </fieldset>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>

        <footer className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary">
            Submit for review
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function MeetingForm({ app, onClose }) {
  const [form, setForm] = useState({
    title: "",
    description: "",
    date: shiftDay(1),
    startTime: "10:00",
    endTime: "11:00",
    venue: "",
    invitedFaculty: [],
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const facultyId = (f) => f.user_id ?? f.faculty_id ?? f.id;
  const venue = app.venues.find((v) => String(v.venue_id) === String(form.venue));
  const timesValid = toMin(form.endTime) > toMin(form.startTime);

  const conflict = useMemo(
    () =>
      findConflict({
        events: app.events,
        meetings: app.meetings,
        venueName: venue?.venue_name,
        date: form.date,
        start: form.startTime,
        end: form.endTime,
        buffer: Number(venue?.buffer_minutes || 0),
      }),
    [app.events, app.meetings, venue, form.date, form.startTime, form.endTime]
  );

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!form.title.trim()) return setError("Enter a meeting title.");
    if (!timesValid) return setError("The end time must be later than the start time.");
    if (conflict) return setError("The venue is not free at that time. Choose another slot.");
    setBusy(true);
    try {
      await app.createMeeting(form);
      app.setNav("meetings");
      onClose();
    } catch (err) {
      setError(err.message || "The meeting could not be created.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Schedule a meeting" subtitle="Pick a time and room, then invite faculty." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <label className="field">
            <span>Title</span>
            <input value={form.title} onChange={(e) => set({ title: e.target.value })} autoFocus required />
          </label>
          <label className="field">
            <span>Agenda</span>
            <textarea rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="What will the meeting cover?" />
          </label>
          <div className="field-row three">
            <label className="field">
              <span>Date</span>
              <input type="date" min={todayISO()} value={form.date} onChange={(e) => set({ date: e.target.value })} required />
            </label>
            <label className="field">
              <span>Start</span>
              <input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} required />
            </label>
            <label className="field">
              <span>End</span>
              <input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} required />
            </label>
          </div>
          <label className="field">
            <span>Venue</span>
            <select value={form.venue} onChange={(e) => set({ venue: e.target.value })} required>
              <option value="">Select a venue</option>
              {app.venues.map((v) => (
                <option key={v.venue_id} value={v.venue_id} disabled={v.is_available === false}>
                  {v.venue_name}
                  {v.capacity ? `, ${v.capacity} seats` : ""}
                </option>
              ))}
            </select>
          </label>
          <Availability conflict={conflict} venue={venue || {}} ready={Boolean(venue) && timesValid && Boolean(form.date)} />

          <fieldset>
            <legend>Invite faculty</legend>
            {app.faculty.length === 0 ? (
              <p className="muted">No faculty list is available yet.</p>
            ) : (
              <div className="check-grid single">
                {app.faculty.map((f) => {
                  const id = facultyId(f);
                  return (
                    <label className="check" key={id}>
                      <input
                        type="checkbox"
                        checked={form.invitedFaculty.includes(id)}
                        onChange={(e) =>
                          set({ invitedFaculty: toggleIn(form.invitedFaculty, id, e.target.checked) })
                        }
                      />
                      <span>
                        {f.full_name || f.name}
                        {f.department_name ? <small>{f.department_name}</small> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <footer className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Creating" : "Create meeting"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}