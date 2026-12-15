import { useMemo, useState } from "react";
import {
  DAYS,
  TIME_SLOTS,
  TIMETABLES,
  getDayTimeline,
  resolveCourseDetails,
} from "../lib/timetables";
import { Empty, Icon, PageHeader } from "./ui";

const KIND_LABEL = {
  class: "Class",
  lab: "Lab / Project",
  activity: "Activity",
  break: "Break",
};

function matchesSearch(schedule, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  const hay = [
    schedule.department,
    schedule.departmentShort,
    schedule.semester,
    schedule.semesterLabel,
    schedule.section,
    schedule.classroom,
    ...(schedule.roomsUsed || []),
    schedule.sourceLabel,
    ...schedule.courses.flatMap((c) => [c.code, c.name, c.faculty]),
    ...DAYS.flatMap((d) =>
      (schedule.days[d] || []).flatMap((cell) => [cell.code, cell.title, cell.room])
    ),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

function DayTimelineList({ schedule, day, highlightRoom }) {
  const entries = getDayTimeline(schedule, day);
  return (
    <div className="tt-day-list">
      {entries.map((entry) => {
        const isRoomMatch =
          highlightRoom !== "All" &&
          ((entry.room && entry.room.toUpperCase().includes(highlightRoom.toUpperCase())) ||
            (!entry.room && schedule.classroom.toUpperCase() === highlightRoom.toUpperCase()));
        return (
          <div
            key={entry.key}
            className={`tt-day-item tt-kind-${entry.kind} ${isRoomMatch ? "tt-room-hit" : ""}`}
          >
            <div className="tt-day-time">
              <strong>{entry.timeRange}</strong>
              <span className={`tt-kind-badge tt-kind-${entry.kind}`}>
                {KIND_LABEL[entry.kind] || "Period"}
              </span>
            </div>
            <div className="tt-day-body">
              <div className="tt-day-title-row">
                {entry.code && <span className="tt-code-chip">{entry.code}</span>}
                <strong>
                  {entry.kind === "break"
                    ? entry.title
                    : entry.subjectName && entry.subjectName !== entry.title
                      ? entry.subjectName
                      : entry.title}
                </strong>
              </div>
              {(entry.room || entry.batchNote || entry.note || entry.faculty) && (
                <div className="tt-day-meta">
                  {entry.room && (
                    <span className="tt-room-tag">
                      <Icon name="pin" size={12} /> Room: {entry.room}
                    </span>
                  )}
                  {entry.batchNote && <span className="tt-meta-tag">{entry.batchNote}</span>}
                  {entry.note && <span className="tt-meta-tag">{entry.note}</span>}
                  {entry.faculty && <span className="tt-faculty-text">{entry.faculty}</span>}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function TimetablesPage({ app }) {
  const [department, setDepartment] = useState("All");
  const [semester, setSemester] = useState("All");
  const [section, setSection] = useState("All");
  const [classroom, setClassroom] = useState("All");
  const [selectedDay, setSelectedDay] = useState("Week");
  const [activeId, setActiveId] = useState(TIMETABLES[0]?.id || "");
  const [mobileDay, setMobileDay] = useState("Monday");

  const departmentOptions = useMemo(
    () => ["All", ...new Set(TIMETABLES.map((t) => t.department))],
    []
  );

  const deptScoped = useMemo(
    () => TIMETABLES.filter((t) => department === "All" || t.department === department),
    [department]
  );

  const semesterOptions = useMemo(
    () => ["All", ...new Set(deptScoped.map((t) => t.semester))],
    [deptScoped]
  );
  const activeSemester = semesterOptions.includes(semester) ? semester : "All";

  const semScoped = useMemo(
    () => deptScoped.filter((t) => activeSemester === "All" || t.semester === activeSemester),
    [deptScoped, activeSemester]
  );

  const sectionOptions = useMemo(
    () => ["All", ...new Set(semScoped.map((t) => t.section))],
    [semScoped]
  );
  const activeSection = sectionOptions.includes(section) ? section : "All";

  const secScoped = useMemo(
    () => semScoped.filter((t) => activeSection === "All" || t.section === activeSection),
    [semScoped, activeSection]
  );

  const classroomOptions = useMemo(() => {
    const rooms = new Set();
    secScoped.forEach((t) => {
      rooms.add(t.classroom);
      (t.roomsUsed || []).forEach((r) => rooms.add(r));
    });
    return ["All", ...Array.from(rooms)];
  }, [secScoped]);
  const activeClassroom = classroomOptions.includes(classroom) ? classroom : "All";

  const filtered = useMemo(() => {
    const q = (app?.search || "").trim();
    return secScoped
      .filter((t) => {
        if (activeClassroom === "All") return true;
        return t.classroom === activeClassroom || (t.roomsUsed || []).includes(activeClassroom);
      })
      .filter((t) => matchesSearch(t, q));
  }, [secScoped, activeClassroom, app?.search]);

  const currentSchedule = useMemo(() => {
    if (filtered.length === 0) return null;
    return filtered.find((t) => t.id === activeId) || filtered[0];
  }, [filtered, activeId]);

  const handleDepartmentChange = (next) => {
    setDepartment(next);
    setSemester("All");
    setSection("All");
    setClassroom("All");
  };

  const handleSemesterChange = (next) => {
    setSemester(next);
    setSection("All");
    setClassroom("All");
  };

  const handleSectionChange = (next) => {
    setSection(next);
    setClassroom("All");
  };

  const resetFilters = () => {
    setDepartment("All");
    setSemester("All");
    setSection("All");
    setClassroom("All");
    setSelectedDay("Week");
  };

  const hasActiveFilters =
    department !== "All" ||
    activeSemester !== "All" ||
    activeSection !== "All" ||
    activeClassroom !== "All";

  const dayIndex = DAYS.indexOf(selectedDay);

  return (
    <>
      <PageHeader
        title="Class Timetables"
        subtitle="Read-only academic class timetables for ML (AB03), DS (A303), and CSE semesters — separate from event and venue bookings."
        actions={
          <span className="pill green">
            <i className="pill-dot" />
            Read-Only Academic Schedules
          </span>
        }
      />

      <div className="toolbar tt-toolbar">
        <select
          value={department}
          onChange={(e) => handleDepartmentChange(e.target.value)}
          aria-label="Filter by department"
        >
          {departmentOptions.map((d) => (
            <option key={d} value={d}>
              {d === "All" ? "All Departments" : d}
            </option>
          ))}
        </select>

        <select
          value={activeSemester}
          onChange={(e) => handleSemesterChange(e.target.value)}
          aria-label="Filter by semester"
        >
          {semesterOptions.map((s) => (
            <option key={s} value={s}>
              {s === "All" ? "All Semesters" : `Semester ${s}`}
            </option>
          ))}
        </select>

        <select
          value={activeSection}
          onChange={(e) => handleSectionChange(e.target.value)}
          aria-label="Filter by section"
        >
          {sectionOptions.map((sec) => (
            <option key={sec} value={sec}>
              {sec === "All"
                ? "All Sections"
                : sec === "Single Section"
                  ? "Single Section"
                  : `Section ${sec}`}
            </option>
          ))}
        </select>

        <select
          value={activeClassroom}
          onChange={(e) => setClassroom(e.target.value)}
          aria-label="Filter by classroom"
        >
          {classroomOptions.map((room) => (
            <option key={room} value={room}>
              {room === "All" ? "All Classrooms" : `Classroom ${room}`}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button type="button" className="btn small" onClick={resetFilters}>
            Reset
          </button>
        )}

        <span className="count">{filtered.length} timetable{filtered.length === 1 ? "" : "s"}</span>
      </div>

      {filtered.length > 0 && (
        <div className="chips tt-picker" role="group" aria-label="Matching schedules">
          {filtered.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`chip ${currentSchedule?.id === t.id ? "on" : ""}`}
              aria-pressed={currentSchedule?.id === t.id}
              onClick={() => setActiveId(t.id)}
            >
              {t.departmentShort} · Sem {t.semester}
              {t.section !== "Single Section" ? `-${t.section}` : ""} · {t.classroom}
            </button>
          ))}
        </div>
      )}

      {!currentSchedule ? (
        <Empty
          title="No timetables match your filters"
          action={
            <button type="button" className="btn primary" onClick={resetFilters}>
              Show All Timetables
            </button>
          }
        >
          Adjust your department, semester, section, or classroom selection to inspect a schedule.
        </Empty>
      ) : (
        <div className="tt-stack">
          <section className="card tt-banner">
            <div className="tt-banner-top">
              <div>
                <span className="tt-dept-kicker">{currentSchedule.department}</span>
                <h2>
                  Semester {currentSchedule.semesterLabel}
                  {currentSchedule.section !== "Single Section"
                    ? ` · Section ${currentSchedule.section}`
                    : ""}{" "}
                  · Room {currentSchedule.classroom}
                </h2>
                <p>{currentSchedule.sourceLabel}</p>
              </div>
              <div className="tt-meta-pills">
                <span className="pill grey">Scheme {currentSchedule.scheme}</span>
                <span className="pill grey">AY {currentSchedule.academicYear}</span>
                <span className="pill amber">Primary Room: {currentSchedule.classroom}</span>
              </div>
            </div>

            <div className="tt-legend-bar">
              <div className="tt-legend">
                <span><i className="tt-swatch tt-kind-class" /> Occupied Class</span>
                <span><i className="tt-swatch tt-kind-lab" /> Lab / Project</span>
                <span><i className="tt-swatch tt-kind-activity" /> Training / Activity / MMM</span>
                <span><i className="tt-swatch tt-kind-break" /> Tea / Lunch / Leisure Break</span>
              </div>
              <div className="tt-day-tabs" role="tablist" aria-label="Day filter">
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedDay === "Week"}
                  className={`chip ${selectedDay === "Week" ? "on" : ""}`}
                  onClick={() => setSelectedDay("Week")}
                >
                  Full Week
                </button>
                {DAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    role="tab"
                    aria-selected={selectedDay === day}
                    className={`chip ${selectedDay === day ? "on" : ""}`}
                    onClick={() => {
                      setSelectedDay(day);
                      setMobileDay(day);
                    }}
                  >
                    {day.slice(0, 3)}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {selectedDay === "Week" ? (
            <>
              <div className="table-wrap tt-grid-desktop">
                <table className="tt-table">
                  <thead>
                    <tr>
                      <th className="tt-day-col">Day / Time</th>
                      {TIME_SLOTS.map((slot) => (
                        <th
                          key={slot.index}
                          className={slot.kind === "break" ? "tt-break-head" : ""}
                        >
                          {slot.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((day) => {
                      const cells = currentSchedule.days[day] || [];
                      return (
                        <tr key={day}>
                          <th scope="row" className="tt-day-col">
                            <button
                              type="button"
                              className="tt-day-btn"
                              onClick={() => {
                                setSelectedDay(day);
                                setMobileDay(day);
                              }}
                              title={`Inspect ${day}`}
                            >
                              {day}
                            </button>
                          </th>
                          {cells.map((cell, idx) => {
                            const info = resolveCourseDetails(currentSchedule, cell.code);
                            const isRoomMatch =
                              activeClassroom !== "All" &&
                              ((cell.room &&
                                cell.room.toUpperCase().includes(activeClassroom.toUpperCase())) ||
                                (!cell.room &&
                                  currentSchedule.classroom.toUpperCase() ===
                                    activeClassroom.toUpperCase()));
                            const showSubName =
                              cell.kind !== "break" &&
                              info?.name &&
                              info.name !== cell.title;
                            return (
                              <td
                                key={`${day}-${idx}`}
                                colSpan={cell.colSpan}
                                className={`tt-cell tt-kind-${cell.kind} ${
                                  isRoomMatch ? "tt-room-hit" : ""
                                }`}
                              >
                                <div className="tt-cell-inner">
                                  {cell.kind === "break" ? (
                                    <span className="tt-break-label">{cell.title}</span>
                                  ) : (
                                    <>
                                      <strong className="tt-cell-title">{cell.title}</strong>
                                      {showSubName && (
                                        <span className="tt-cell-sub">{info.name}</span>
                                      )}
                                      {cell.room && (
                                        <span className="tt-room-tag">Room: {cell.room}</span>
                                      )}
                                      {cell.note && (
                                        <span className="tt-cell-note">{cell.note}</span>
                                      )}
                                    </>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <section className="card tt-mobile-view">
                <div className="tt-mobile-day-bar">
                  {DAYS.map((day) => (
                    <button
                      key={day}
                      type="button"
                      className={`chip ${mobileDay === day ? "on" : ""}`}
                      onClick={() => setMobileDay(day)}
                    >
                      {day.slice(0, 3)}
                    </button>
                  ))}
                </div>
                <DayTimelineList
                  schedule={currentSchedule}
                  day={mobileDay}
                  highlightRoom={activeClassroom}
                />
              </section>
            </>
          ) : (
            <section className="card">
              <div className="tt-single-day-head">
                <div>
                  <h3>{selectedDay} Schedule</h3>
                  <small>
                    {currentSchedule.departmentShort} · Sem {currentSchedule.semester}
                    {currentSchedule.section !== "Single Section"
                      ? `-${currentSchedule.section}`
                      : ""}{" "}
                    · {currentSchedule.classroom}
                  </small>
                </div>
                <div className="tt-day-nav">
                  <button
                    type="button"
                    className="btn small"
                    onClick={() =>
                      setSelectedDay(DAYS[(dayIndex - 1 + DAYS.length) % DAYS.length])
                    }
                  >
                    <Icon name="left" size={14} /> Prev
                  </button>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => setSelectedDay(DAYS[(dayIndex + 1) % DAYS.length])}
                  >
                    Next <Icon name="right" size={14} />
                  </button>
                </div>
              </div>
              <DayTimelineList
                schedule={currentSchedule}
                day={selectedDay}
                highlightRoom={activeClassroom}
              />
            </section>
          )}

          <section className="card tt-courses-card">
            <div className="card-head">
              <h3>Courses &amp; Assigned Faculty</h3>
              <span>{currentSchedule.courses.length} entries</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sl.</th>
                    <th>Course Code</th>
                    <th>Subject Name</th>
                    <th>L:T:P</th>
                    <th>Type</th>
                    <th>Credits</th>
                    <th>Faculty Member</th>
                  </tr>
                </thead>
                <tbody>
                  {currentSchedule.courses.map((c, idx) => (
                    <tr key={`${currentSchedule.id}-${c.code}-${idx}`}>
                      <td>{idx + 1}</td>
                      <td>
                        <span className="tt-code-chip">{c.code}</span>
                      </td>
                      <td>
                        <strong>{c.name}</strong>
                      </td>
                      <td>{c.ltp}</td>
                      <td>{c.type}</td>
                      <td>{c.credits}</td>
                      <td>{c.faculty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
