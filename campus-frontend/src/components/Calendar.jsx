import { useMemo, useState } from "react";
import { fmtLong, fmtTime, toISO, todayISO } from "../lib/utils";
import { Icon } from "./ui";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** items: [{ date, title, start, end, venue, kind: "Event" | "Meeting" }] */
export default function Calendar({ items }) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selected, setSelected] = useState(todayISO());
  const today = todayISO();

  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const lead = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(first.getDate() - lead);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { iso: toISO(d), day: d.getDate(), inMonth: d.getMonth() === cursor.getMonth() };
    });
  }, [cursor]);

  const byDate = useMemo(() => {
    const map = {};
    items.forEach((item) => {
      (map[item.date] ||= []).push(item);
    });
    return map;
  }, [items]);

  const move = (delta) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));
  const goToday = () => {
    const d = new Date();
    setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    setSelected(today);
  };

  const agenda = (byDate[selected] || []).slice().sort((a, b) => a.start.localeCompare(b.start));
  const monthLabel = cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  return (
    <div className="calendar">
      <div className="cal-head">
        <strong>{monthLabel}</strong>
        <div className="cal-nav">
          <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label="Previous month">
            <Icon name="left" size={16} />
          </button>
          <button type="button" className="btn ghost small" onClick={goToday}>
            Today
          </button>
          <button type="button" className="icon-btn" onClick={() => move(1)} aria-label="Next month">
            <Icon name="right" size={16} />
          </button>
        </div>
      </div>

      <div className="cal-grid" role="grid" aria-label={monthLabel}>
        {WEEKDAYS.map((d) => (
          <span key={d} className="cal-weekday">
            {d.slice(0, 2)}
          </span>
        ))}
        {cells.map((c) => {
          const list = byDate[c.iso] || [];
          const hasEvent = list.some((x) => x.kind === "Event");
          const hasMeeting = list.some((x) => x.kind === "Meeting");
          return (
            <button
              key={c.iso}
              type="button"
              className={[
                "cal-day",
                c.inMonth ? "" : "outside",
                c.iso === today ? "today" : "",
                c.iso === selected ? "selected" : "",
              ].join(" ")}
              onClick={() => setSelected(c.iso)}
              aria-label={`${fmtLong(c.iso)}${list.length ? `, ${list.length} scheduled` : ""}`}
              aria-pressed={c.iso === selected}
            >
              {c.day}
              {list.length > 0 && (
                <span className="cal-dots">
                  {hasEvent && <i className="dot-ev" />}
                  {hasMeeting && <i className="dot-mt" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="agenda">
        <div className="agenda-head">
          <h3>{fmtLong(selected)}</h3>
          <span className="agenda-count">{agenda.length} scheduled</span>
        </div>
        {agenda.length === 0 ? (
          <p className="muted">No events or meetings on this day.</p>
        ) : (
          <ul>
            {agenda.map((a, i) => (
              <li key={`${a.title}${i}`}>
                <span className={`kind ${a.kind.toLowerCase()}`}>{a.kind}</span>
                <div>
                  <strong>{a.title}</strong>
                  <small>
                    {fmtTime(a.start)} – {fmtTime(a.end)}
                    {a.venue ? ` · ${a.venue}` : ""}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
