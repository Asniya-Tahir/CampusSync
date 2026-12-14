function toMin(timeStr) {
  const [h, m] = String(timeStr || "00:00").split(":").map(Number);
  return h * 60 + (m || 0);
}

function fmtTimeShort(timeStr) {
  return String(timeStr || "").slice(0, 5);
}

async function checkVenueConflict(
  client,
  { venueId, date, startTime, endTime, ignoreEventId = null, ignoreMeetingId = null, ignoreBookingId = null }
) {
  const venueRes = await client.query(
    `SELECT venue_id, venue_name, buffer_minutes, is_available, capacity FROM public.venues WHERE venue_id = $1`,
    [venueId]
  );
  if (venueRes.rows.length === 0) {
    return { error: "Selected venue does not exist." };
  }
  const venue = venueRes.rows[0];
  if (venue.is_available === false) {
    return {
      venue,
      conflict: {
        kind: "Unavailable",
        title: `${venue.venue_name} is marked unavailable`,
        start: startTime,
        end: endTime,
        message: `${venue.venue_name} is currently unavailable for booking.`,
      },
    };
  }

  const buffer = Number(venue.buffer_minutes || 0);
  const reqStart = toMin(startTime);
  const reqEnd = toMin(endTime);

  // Check bookings table (covers both events and meetings that created bookings)
  const bookingsRes = await client.query(
    `SELECT b.booking_id, b.event_id, b.meeting_id, b.start_time, b.end_time, b.status, b.requested_by,
            e.title AS event_title, m.title AS meeting_title
     FROM public.bookings b
     LEFT JOIN public.events e ON b.event_id = e.event_id
     LEFT JOIN public.meetings m ON b.meeting_id = m.meeting_id
     WHERE b.venue_id = $1
       AND b.booking_date = $2
       AND COALESCE(b.status, '') NOT IN ('Rejected', 'Cancelled')
       AND ($3::int IS NULL OR b.booking_id <> $3)
       AND ($4::int IS NULL OR COALESCE(b.event_id, -1) <> $4)
       AND ($5::int IS NULL OR COALESCE(b.meeting_id, -1) <> $5)`,
    [venueId, date, ignoreBookingId, ignoreEventId, ignoreMeetingId]
  );

  for (const row of bookingsRes.rows) {
    const bStart = toMin(row.start_time);
    const bEnd = toMin(row.end_time);
    if (bStart - buffer < reqEnd && bEnd + buffer > reqStart) {
      const kind = row.event_id ? "Event" : "Meeting";
      const title = row.event_title || row.meeting_title || "Existing Booking";
      const start = fmtTimeShort(row.start_time);
      const end = fmtTimeShort(row.end_time);
      return {
        venue,
        conflict: {
          kind,
          title,
          start,
          end,
          bookingId: row.booking_id,
          organizerId: row.requested_by,
          message: `${venue.venue_name} conflicts with ${kind.toLowerCase()} "${title}" (${start}–${end}, including ${buffer}-minute transition buffer).`,
        },
      };
    }
  }

  // Also check meetings directly in case older meetings lack a bookings row
  const meetingsRes = await client.query(
    `SELECT m.meeting_id, m.title, m.start_time, m.end_time, m.organizer_id
     FROM public.meetings m
     WHERE m.venue_id = $1
       AND m.meeting_date = $2
       AND COALESCE(m.status, '') NOT IN ('Cancelled', 'Declined')
       AND ($3::int IS NULL OR m.meeting_id <> $3)`,
    [venueId, date, ignoreMeetingId]
  );

  for (const m of meetingsRes.rows) {
    const mStart = toMin(m.start_time);
    const mEnd = toMin(m.end_time);
    if (mStart - buffer < reqEnd && mEnd + buffer > reqStart) {
      const start = fmtTimeShort(m.start_time);
      const end = fmtTimeShort(m.end_time);
      return {
        venue,
        conflict: {
          kind: "Meeting",
          title: m.title,
          start,
          end,
          meetingId: m.meeting_id,
          organizerId: m.organizer_id,
          message: `${venue.venue_name} conflicts with meeting "${m.title}" (${start}–${end}, including ${buffer}-minute transition buffer).`,
        },
      };
    }
  }

  return { venue, conflict: null };
}

module.exports = { checkVenueConflict, toMin, fmtTimeShort };
