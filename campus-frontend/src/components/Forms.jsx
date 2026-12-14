import { useMemo, useState } from "react";
import { REQUIREMENT_OPTIONS, findConflict } from "../lib/events";
import { fmtRange, shiftDay, todayISO, toMin } from "../lib/utils";
import { Icon, Modal } from "./ui";

const EVENT_TYPES = ["Technical", "Workshop", "Seminar", "Cultural", "Sports", "Other"];

function toggleIn(list, value, on) {
  return on ? [...list, value] : list.filter((x) => x !== value);
}

function Availability({ conflict, venue, ready, overCapacity }) {
  if (!ready) return null;
  if (conflict) {
    return (
      <div className="form-error" role="alert">
        <Icon name="alert" size={16} />{" "}
        {venue.venue_name} is already booked for {conflict.title}, {fmtRange(conflict.start, conflict.end)}
        {venue.buffer_minutes ? ` (including a ${venue.buffer_minutes} minute setup buffer)` : ""}. Choose another
        time or venue.
      </div>
    );
  }
  return (
    <>
      <div className="form-ok">
        <Icon name="checkCircle" size={16} /> {venue.venue_name} is available for this time slot.
      </div>
      {overCapacity && (
        <div className="form-warn">
          <Icon name="alert" size={16} /> Expected attendance exceeds {venue.venue_name} capacity ({venue.capacity} seats).
        </div>
      )}
    </>
  );
}

export function EventForm({ app, onClose, initialVenue }) {
  const firstVenue = app.venues.find((v) => v.is_available !== false) || app.venues[0];
  const defaultDept = app.userDepartment || app.departments[0]?.department_name || "";

  const [form, setForm] = useState({
    title: "",
    description: "",
    type: "Technical",
    otherType: "",
    department: defaultDept,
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
  const [busy, setBusy] = useState(false);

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

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!form.title.trim()) return setError("Enter an event title.");
    if (!form.venue) return setError("Choose a venue.");
    if (form.date < todayISO()) return setError("Choose a date that is today or later.");
    if (!timesValid) return setError("The end time must be later than the start time.");
    if (form.expectedParticipants !== "" && Number(form.expectedParticipants) < 1)
      return setError("Expected attendance must be at least 1.");
    if (conflict) return setError("The venue is not free at that time. Choose another slot.");

    setBusy(true);
    try {
      await app.createEvent(form);
      app.setNav("events");
      onClose();
    } catch (err) {
      setError(err.message || "Could not create event.");
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title="Create Event"
      subtitle="Schedule a campus event. The respective department HOD will receive an email to accept or decline."
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <fieldset>
            <legend>Event details</legend>
            <label className="field">
              <span>Title</span>
              <input
                value={form.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="Enter event title"
                autoFocus
                required
              />
            </label>
            <label className="field">
              <span>Description</span>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
                placeholder="Describe event purpose and schedule"
              />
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
                    {v.capacity ? ` · ${v.capacity} seats` : ""}
                    {v.is_available === false ? " (unavailable)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <Availability
              conflict={conflict}
              venue={venue || {}}
              ready={Boolean(venue) && timesValid && Boolean(form.date)}
              overCapacity={overCapacity}
            />
          </fieldset>

          <fieldset>
            <legend>Equipment &amp; setup needs</legend>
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
                <input
                  type="number"
                  min="1"
                  value={form.expectedParticipants}
                  onChange={(e) => set({ expectedParticipants: e.target.value })}
                  placeholder="Number of attendees"
                />
              </label>
              <label className="field">
                <span>Additional instructions</span>
                <input
                  value={form.otherRequirements}
                  onChange={(e) => set({ otherRequirements: e.target.value })}
                  placeholder="Optional setup instructions"
                />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Audience &amp; participation</legend>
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
                <span>Registration mode</span>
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
                        set({
                          participantDepartments: toggleIn(form.participantDepartments, d.department_name, e.target.checked),
                        })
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
                <p className="hint">Leave all years unticked to include every academic year.</p>
              </>
            )}

            {form.participantType === "specific_students" && (
              <label className="field">
                <span>Student IDs or email addresses</span>
                <textarea
                  rows={3}
                  value={form.invitedStudents}
                  onChange={(e) => set({ invitedStudents: e.target.value })}
                  placeholder="Separate entries with commas"
                />
              </label>
            )}
            {form.participantType === "custom" && (
              <label className="field">
                <span>Describe the audience</span>
                <textarea
                  rows={3}
                  value={form.customAudience}
                  onChange={(e) => set({ customAudience: e.target.value })}
                />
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
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Creating…" : "Create Event"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function MeetingForm({ app, onClose, initialMeeting = null }) {
  const isEdit = Boolean(initialMeeting);
  const initialVenue = initialMeeting
    ? app.venues.find((v) => v.venue_name === initialMeeting.venue)?.venue_id || ""
    : "";

  const [form, setForm] = useState({
    title: initialMeeting?.title || "",
    description: initialMeeting?.description || "",
    date: initialMeeting?.date || shiftDay(1),
    startTime: initialMeeting?.startTime || "10:00",
    endTime: initialMeeting?.endTime || "11:00",
    venue: initialVenue ? String(initialVenue) : "",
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
        ignoreId: initialMeeting?.id,
      }),
    [app.events, app.meetings, venue, form.date, form.startTime, form.endTime, initialMeeting]
  );

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!form.title.trim()) return setError("Enter a meeting title.");
    if (!timesValid) return setError("The end time must be later than the start time.");
    if (conflict) return setError("The venue is not free at that time. Choose another slot.");
    setBusy(true);
    try {
      if (isEdit) {
        await app.updateMeeting(initialMeeting.id, {
          title: form.title,
          description: form.description,
          date: form.date,
          startTime: form.startTime,
          endTime: form.endTime,
          venue_id: Number(form.venue),
        });
      } else {
        await app.createMeeting(form);
      }
      app.setNav("meetings");
      onClose();
    } catch (err) {
      setError(err.message || "The meeting could not be saved.");
      setBusy(false);
    }
  }

  return (
    <Modal
      title={isEdit ? "Reschedule Meeting" : "Schedule a meeting"}
      subtitle={isEdit ? "Invited participants will be notified of the schedule change." : "Pick a room and time, then invite faculty."}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          <label className="field">
            <span>Title</span>
            <input
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Enter meeting title"
              autoFocus
              required
            />
          </label>
          <label className="field">
            <span>Agenda</span>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
              placeholder="Key discussion points"
            />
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
                  {v.capacity ? ` · ${v.capacity} seats` : ""}
                </option>
              ))}
            </select>
          </label>
          <Availability conflict={conflict} venue={venue || {}} ready={Boolean(venue) && timesValid && Boolean(form.date)} />

          {!isEdit && (
            <fieldset>
              <legend>Invite faculty ({form.invitedFaculty.length} selected)</legend>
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
          )}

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
            {busy ? "Saving…" : isEdit ? "Save Changes" : "Create meeting"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function ReassignHodModal({ app, event, onClose }) {
  const [newHodId, setNewHodId] = useState(
    event.requested_hod_id ? String(event.requested_hod_id) : ""
  );
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!newHodId) return;
    setBusy(true);
    try {
      await app.decideEvent(event.id, "reassign_hod", { newHodId: Number(newHodId), remarks });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Reassign Target HOD" subtitle={`Select the HOD who should review "${event.title}".`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <label className="field">
            <span>New Target HOD</span>
            <select value={newHodId} onChange={(e) => setNewHodId(e.target.value)} required>
              <option value="">Choose an HOD</option>
              {app.hods.map((h) => (
                <option key={h.user_id} value={h.user_id}>
                  {h.full_name} ({h.department_name || "General"})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Note (optional)</span>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Reason for reassignment"
            />
          </label>
        </div>
        <footer className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy || !newHodId}>
            {busy ? "Reassigning…" : "Reassign HOD"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function RescheduleEventModal({ app, event, onClose }) {
  const currentVenue = app.venues.find((v) => v.venue_name === event.venue);
  const [date, setDate] = useState(event.date);
  const [start, setStart] = useState(event.start);
  const [end, setEnd] = useState(event.end);
  const [venueId, setVenueId] = useState(currentVenue?.venue_id ? String(currentVenue.venue_id) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (end <= start) return setError("End time must be later than start time.");
    setBusy(true);
    try {
      await app.rescheduleEvent(event.id, { date, start, end, venueId: Number(venueId) });
      onClose();
    } catch (err) {
      setError(err.message || "Could not reschedule event.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Reschedule / Update Booking" subtitle={`Update venue or timing for "${event.title}".`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <div className="field-row three">
            <label className="field">
              <span>Date</span>
              <input type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <label className="field">
              <span>Start</span>
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
            </label>
            <label className="field">
              <span>End</span>
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
            </label>
          </div>
          <label className="field">
            <span>Venue</span>
            <select value={venueId} onChange={(e) => setVenueId(e.target.value)} required>
              {app.venues.map((v) => (
                <option key={v.venue_id} value={v.venue_id} disabled={v.is_available === false}>
                  {v.venue_name} ({v.capacity} seats)
                </option>
              ))}
            </select>
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
        </div>
        <footer className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Updating…" : "Update Schedule"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function ExtensionModal({ app, event, onClose }) {
  const [newEndTime, setNewEndTime] = useState(event.end);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (newEndTime <= event.end) return setError("New end time must be later than current end time.");
    setBusy(true);
    try {
      await app.requestExtension(event.id, newEndTime);
      onClose();
    } catch (err) {
      setError(err.message || "Extension conflict detected.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Request Event Extension" subtitle={`Current slot at ${event.venue}: ${fmtRange(event.start, event.end)}.`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body">
          <label className="field">
            <span>New End Time</span>
            <input type="time" value={newEndTime} onChange={(e) => setNewEndTime(e.target.value)} required />
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
        </div>
        <footer className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Checking…" : "Submit Extension"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
