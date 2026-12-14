const express = require("express");
const pool = require("../db/pool");
const { loadUserFromToken, requireAuth } = require("../middleware/auth");
const { notifyUsers } = require("../services/notificationService");
const { checkVenueConflict } = require("../utils/conflicts");

const router = express.Router();

router.get("/meetings", async (req, res) => {
  try {
    let viewer = null;
    try {
      viewer = await loadUserFromToken(req);
    } catch {
      viewer = null;
    }

    const result = await pool.query(`
      SELECT
        m.*,
        TO_CHAR(m.meeting_date, 'YYYY-MM-DD') AS meeting_date_str,
        v.venue_name AS venue,
        u.full_name AS organizer_name,
        u.email AS organizer_email
      FROM public.meetings m
      LEFT JOIN public.venues v ON m.venue_id = v.venue_id
      LEFT JOIN public.users u ON m.organizer_id = u.user_id
      ORDER BY m.meeting_id DESC
    `);

    const meetingIds = result.rows.map((r) => r.meeting_id);
    const invMap = {};
    if (meetingIds.length > 0) {
      const invRes = await pool.query(
        `SELECT mi.*, u.full_name, u.email, d.department_name
         FROM public.meeting_invitations mi
         JOIN public.users u ON mi.faculty_id = u.user_id
         LEFT JOIN public.departments d ON u.department_id = d.department_id
         WHERE mi.meeting_id = ANY($1::int[])
         ORDER BY u.full_name ASC`,
        [meetingIds]
      );
      for (const inv of invRes.rows) {
        (invMap[inv.meeting_id] ||= []).push(inv);
      }
    }

    const enriched = result.rows.map((m) => {
      const invitations = invMap[m.meeting_id] || [];
      const myInv = viewer
        ? invitations.find((i) => Number(i.faculty_id) === Number(viewer.user_id))
        : null;
      return {
        ...m,
        meeting_date: m.meeting_date_str,
        invitations,
        my_response: myInv ? myInv.response_status : null,
      };
    });

    res.json(enriched);
  } catch (error) {
    console.error("Failed to fetch meetings:", error.message);
    res.status(500).json({ message: "Failed to fetch meetings" });
  }
});

router.post("/meetings", requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      title,
      description,
      date,
      startTime,
      endTime,
      venue_id,
      venue,
      department_id,
      invitedFaculty = [],
    } = req.body || {};

    const resolvedVenueId = Number(venue_id || venue);
    if (!title?.trim() || !date || !startTime || !endTime || !resolvedVenueId) {
      return res.status(400).json({ message: "Please fill in all required meeting details." });
    }
    if (endTime <= startTime) {
      return res.status(400).json({ message: "End time must be later than start time." });
    }

    const check = await checkVenueConflict(client, {
      venueId: resolvedVenueId,
      date,
      startTime,
      endTime,
    });
    if (check.error) {
      return res.status(400).json({ message: check.error });
    }
    if (check.conflict) {
      await notifyUsers({
        recipientIds: [req.user.user_id],
        title: `Meeting Venue Conflict: ${check.venue.venue_name}`,
        message: `Could not schedule "${title.trim()}" on ${date} (${startTime}–${endTime}). ${check.conflict.message}`,
        category: "Venue",
        notificationType: "Venue",
        dedupKey: `meeting_conflict:${req.user.user_id}:${Date.now()}`,
      });
      return res.status(409).json({ message: check.conflict.message, conflict: check.conflict });
    }

    await client.query("BEGIN");

    const meetingResult = await client.query(
      `INSERT INTO public.meetings
         (title, agenda, organizer_id, department_id, meeting_date, start_time, end_time, venue_id, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending', CURRENT_TIMESTAMP)
       RETURNING *`,
      [
        title.trim(),
        description || "",
        req.user.user_id,
        department_id || req.user.department_id || null,
        date,
        startTime,
        endTime,
        resolvedVenueId,
      ]
    );
    const meeting = meetingResult.rows[0];

    const bookingRes = await client.query(
      `INSERT INTO public.bookings
         (venue_id, meeting_id, booking_date, start_time, end_time, status, requested_by, approved_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'Approved', $6, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING booking_id`,
      [resolvedVenueId, meeting.meeting_id, date, startTime, endTime, req.user.user_id]
    );

    const facultyIds = [...new Set(invitedFaculty.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
    for (const facultyId of facultyIds) {
      const fRes = await client.query(`SELECT user_id FROM public.users WHERE user_id = $1`, [facultyId]);
      if (fRes.rows.length === 0) {
        throw new Error("One of the selected invitees does not exist.");
      }
      await client.query(
        `INSERT INTO public.meeting_invitations (meeting_id, faculty_id, response_status, invited_at)
         VALUES ($1, $2, 'Pending', CURRENT_TIMESTAMP)`,
        [meeting.meeting_id, facultyId]
      );
    }

    await client.query("COMMIT");

    const notifyIds = facultyIds.filter((id) => id !== req.user.user_id);
    if (notifyIds.length > 0) {
      await notifyUsers({
        recipientIds: notifyIds,
        title: `Meeting Invitation: ${meeting.title}`,
        message: `${req.user.full_name} invited you to "${meeting.title}" on ${date} (${startTime}–${endTime}) at ${check.venue.venue_name}.`,
        category: "Events",
        prefCategory: "Meetings",
        notificationType: "Meetings",
        relatedBookingId: bookingRes.rows[0].booking_id,
        relatedMeetingId: meeting.meeting_id,
        actionUrl: "/?nav=meetings",
        dedupKey: `meeting_invite:${meeting.meeting_id}`,
        emailSubject: `Meeting Invitation: ${meeting.title}`,
        emailTriggerStatus: "Invited",
        emailDetails: [
          { label: "Meeting Title", value: meeting.title },
          { label: "Organizer", value: req.user.full_name },
          { label: "Date", value: date },
          { label: "Time", value: `${startTime} – ${endTime}` },
          { label: "Venue", value: check.venue.venue_name },
          ...(description ? [{ label: "Agenda", value: description }] : []),
        ],
      });
    }

    res.status(201).json({
      message: "Meeting created successfully!",
      meeting,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Meeting creation error:", error.message);
    res.status(400).json({ message: error.message || "Failed to create meeting." });
  } finally {
    client.release();
  }
});

router.patch("/meetings/:id/respond", requireAuth, async (req, res) => {
  try {
    const meetingId = Number(req.params.id);
    const { response_status } = req.body || {};
    if (!["Accepted", "Declined"].includes(response_status)) {
      return res.status(400).json({ message: "Response must be Accepted or Declined." });
    }

    const invRes = await pool.query(
      `SELECT mi.*, m.title, m.organizer_id, TO_CHAR(m.meeting_date, 'YYYY-MM-DD') AS date_str,
              m.start_time, m.end_time, v.venue_name
       FROM public.meeting_invitations mi
       JOIN public.meetings m ON mi.meeting_id = m.meeting_id
       LEFT JOIN public.venues v ON m.venue_id = v.venue_id
       WHERE mi.meeting_id = $1 AND mi.faculty_id = $2`,
      [meetingId, req.user.user_id]
    );
    if (invRes.rows.length === 0) {
      return res.status(403).json({ message: "You are not listed as an invitee on this meeting." });
    }
    const inv = invRes.rows[0];

    await pool.query(
      `UPDATE public.meeting_invitations
       SET response_status = $1, responded_at = CURRENT_TIMESTAMP
       WHERE invitation_id = $2`,
      [response_status, inv.invitation_id]
    );

    if (inv.organizer_id !== req.user.user_id) {
      await notifyUsers({
        recipientIds: [inv.organizer_id],
        title: `Meeting ${response_status}: ${inv.title}`,
        message: `${req.user.full_name} ${response_status.toLowerCase()} your invitation to "${inv.title}" (${inv.date_str} at ${inv.venue_name}).`,
        category: "Events",
        prefCategory: "Meetings",
        notificationType: "Meetings",
        relatedMeetingId: meetingId,
        actionUrl: "/?nav=meetings",
        dedupKey: `meeting_rsvp:${meetingId}:${req.user.user_id}:${response_status}:${Date.now()}`,
        emailSubject: `RSVP (${response_status}): ${inv.title}`,
        emailTriggerStatus: response_status,
        emailDetails: [
          { label: "Meeting Title", value: inv.title },
          { label: "Invitee", value: req.user.full_name },
          { label: "Response", value: response_status },
          { label: "Date & Time", value: `${inv.date_str} · ${String(inv.start_time).slice(0, 5)}–${String(inv.end_time).slice(0, 5)}` },
          { label: "Venue", value: inv.venue_name },
        ],
      });
    }

    res.json({ message: `Invitation ${response_status.toLowerCase()}.`, response_status });
  } catch (err) {
    console.error("Meeting respond error:", err.message);
    res.status(500).json({ message: "Failed to record meeting response." });
  }
});

router.patch("/meetings/:id", requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const meetingId = Number(req.params.id);
    const { title, description, date, startTime, endTime, venue_id, status } = req.body || {};

    const mRes = await client.query(
      `SELECT m.*, TO_CHAR(m.meeting_date, 'YYYY-MM-DD') AS old_date_str, v.venue_name AS old_venue_name
       FROM public.meetings m
       LEFT JOIN public.venues v ON m.venue_id = v.venue_id
       WHERE m.meeting_id = $1`,
      [meetingId]
    );
    if (mRes.rows.length === 0) return res.status(404).json({ message: "Meeting not found." });
    const existing = mRes.rows[0];

    if (existing.organizer_id !== req.user.user_id && req.user.role !== "Admin") {
      return res.status(403).json({ message: "Only the organizer can modify or cancel this meeting." });
    }

    const invRes = await client.query(
      `SELECT faculty_id FROM public.meeting_invitations WHERE meeting_id = $1`,
      [meetingId]
    );
    const inviteeIds = invRes.rows.map((r) => r.faculty_id).filter((id) => id !== req.user.user_id);

    if (status === "Cancelled") {
      await client.query("BEGIN");
      await client.query(`UPDATE public.meetings SET status = 'Cancelled' WHERE meeting_id = $1`, [meetingId]);
      await client.query(`UPDATE public.bookings SET status = 'Cancelled', updated_at = CURRENT_TIMESTAMP WHERE meeting_id = $1`, [
        meetingId,
      ]);
      await client.query("COMMIT");

      if (inviteeIds.length > 0) {
        await notifyUsers({
          recipientIds: inviteeIds,
          title: `Meeting Cancelled: ${existing.title}`,
          message: `"${existing.title}" scheduled on ${existing.old_date_str} at ${existing.old_venue_name} was cancelled by ${req.user.full_name}.`,
          category: "Events",
          prefCategory: "Meetings",
          notificationType: "Meetings",
          relatedMeetingId: meetingId,
          actionUrl: "/?nav=meetings",
          dedupKey: `meeting_cancel:${meetingId}`,
          emailSubject: `Meeting Cancelled: ${existing.title}`,
          emailTriggerStatus: "Cancelled",
          emailDetails: [
            { label: "Meeting Title", value: existing.title },
            { label: "Organizer", value: req.user.full_name },
            { label: "Original Date", value: existing.old_date_str },
            { label: "Venue", value: existing.old_venue_name },
          ],
        });
      }
      return res.json({ message: "Meeting cancelled." });
    }

    const nextDate = date || existing.old_date_str;
    const nextStart = startTime || String(existing.start_time).slice(0, 5);
    const nextEnd = endTime || String(existing.end_time).slice(0, 5);
    const nextVenueId = Number(venue_id || existing.venue_id);
    if (nextEnd <= nextStart) {
      return res.status(400).json({ message: "End time must be later than start time." });
    }

    const check = await checkVenueConflict(client, {
      venueId: nextVenueId,
      date: nextDate,
      startTime: nextStart,
      endTime: nextEnd,
      ignoreMeetingId: meetingId,
    });
    if (check.error) return res.status(400).json({ message: check.error });
    if (check.conflict) {
      return res.status(409).json({ message: check.conflict.message, conflict: check.conflict });
    }

    await client.query("BEGIN");
    await client.query(
      `UPDATE public.meetings
       SET title = COALESCE($1, title),
           agenda = COALESCE($2, agenda),
           meeting_date = $3,
           start_time = $4,
           end_time = $5,
           venue_id = $6
       WHERE meeting_id = $7`,
      [title?.trim() || null, description ?? null, nextDate, nextStart, nextEnd, nextVenueId, meetingId]
    );
    await client.query(
      `UPDATE public.bookings
       SET booking_date = $1, start_time = $2, end_time = $3, venue_id = $4, updated_at = CURRENT_TIMESTAMP
       WHERE meeting_id = $5`,
      [nextDate, nextStart, nextEnd, nextVenueId, meetingId]
    );
    await client.query("COMMIT");

    if (inviteeIds.length > 0) {
      await notifyUsers({
        recipientIds: inviteeIds,
        title: `Meeting Rescheduled: ${title?.trim() || existing.title}`,
        message: `${req.user.full_name} updated "${title?.trim() || existing.title}" to ${nextDate} (${nextStart}–${nextEnd}) at ${check.venue.venue_name}.`,
        category: "Events",
        prefCategory: "Meetings",
        notificationType: "Meetings",
        relatedMeetingId: meetingId,
        actionUrl: "/?nav=meetings",
        dedupKey: `meeting_resched:${meetingId}:${Date.now()}`,
        emailSubject: `Meeting Rescheduled: ${title?.trim() || existing.title}`,
        emailTriggerStatus: "Rescheduled",
        emailDetails: [
          { label: "Meeting Title", value: title?.trim() || existing.title },
          { label: "Organizer", value: req.user.full_name },
          { label: "New Date & Time", value: `${nextDate} · ${nextStart} – ${nextEnd}` },
          { label: "New Venue", value: check.venue.venue_name },
          { label: "Previous Schedule", value: `${existing.old_date_str} · ${existing.old_venue_name}` },
        ],
      });
    }

    res.json({ message: "Meeting updated successfully." });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Meeting update error:", err.message);
    res.status(500).json({ message: "Failed to update meeting." });
  } finally {
    client.release();
  }
});

module.exports = router;
