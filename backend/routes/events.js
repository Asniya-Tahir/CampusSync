const express = require("express");
const jwt = require("jsonwebtoken");
const pool = require("../db/pool");
const { requireAuth, requireRole } = require("../middleware/auth");
const { getUserIdsByRole, notifyUsers } = require("../services/notificationService");
const { checkVenueConflict } = require("../utils/conflicts");

const router = express.Router();

async function fetchEventsWithDetails(whereSql = "", params = []) {
  const res = await pool.query(
    `SELECT e.*,
            TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str,
            v.venue_name,
            v.capacity AS venue_capacity,
            v.buffer_minutes,
            d.department_name,
            org.full_name AS organizer_name,
            org.email AS organizer_email,
            hod.full_name AS requested_hod_name,
            hod.email AS requested_hod_email,
            b.booking_id,
            b.status AS booking_status,
            b.requested_end_time,
            b.extension_status,
            b.extension_remarks
     FROM public.events e
     LEFT JOIN public.venues v ON e.venue_id = v.venue_id
     LEFT JOIN public.departments d ON e.department_id = d.department_id
     LEFT JOIN public.users org ON e.organizer_id = org.user_id
     LEFT JOIN public.users hod ON e.requested_hod_id = hod.user_id
     LEFT JOIN public.bookings b ON b.event_id = e.event_id
     ${whereSql}
     ORDER BY e.event_id DESC`,
    params
  );

  const eventIds = res.rows.map((r) => r.event_id);
  const historyMap = {};

  if (eventIds.length > 0) {
    const histRes = await pool.query(
      `SELECT a.booking_id,
              b.event_id,
              ah.previous_decision,
              ah.new_decision,
              ah.comments,
              ah.action_at,
              u.full_name AS actor_name,
              u.role AS actor_role
       FROM public.approvals a
       JOIN public.bookings b ON a.booking_id = b.booking_id
       JOIN public.approval_history ah ON ah.approval_id = a.approval_id
       LEFT JOIN public.users u ON ah.action_by = u.user_id
       WHERE b.event_id = ANY($1::int[])
       ORDER BY ah.action_at ASC, ah.history_id ASC`,
      [eventIds]
    );
    for (const h of histRes.rows) {
      (historyMap[h.event_id] ||= []).push({
        at: new Date(h.action_at).getTime(),
        by: h.actor_name || "System",
        role: h.actor_role || "",
        action: h.new_decision,
        note: h.comments || "",
      });
    }
  }

  return res.rows.map((e) => ({
    ...e,
    id: e.event_id,
    date: e.event_date_str,
    start: String(e.start_time || "").slice(0, 5),
    end: String(e.end_time || "").slice(0, 5),
    venue: e.venue_name || "",
    department: e.department_name || "",
    type: e.event_type || "Technical",
    expectedParticipants: e.expected_attendees,
    participantType: e.participant_type || "all_students",
    participantDepartments: e.participant_departments || [],
    participantYears: e.participant_years || [],
    invitedStudents: e.invited_students || "",
    customAudience: e.custom_audience || "",
    participationMethod: e.participation_method || "announcement",
    requirements: e.requirements || [],
    otherRequirements: e.other_requirements || "",
    ownerId: e.organizer_id,
    ownerName: e.organizer_name,
    decisionNote: e.remarks || "",
    createdAt: e.created_at ? new Date(e.created_at).getTime() : Date.now(),
    history:
      historyMap[e.event_id] && historyMap[e.event_id].length > 0
        ? historyMap[e.event_id]
        : [{ at: Date.now(), by: e.organizer_name || "Faculty", role: "Faculty", action: "Submitted for review" }],
  }));
}

async function pickMaintenanceAssignee(client, departmentId) {
  const res = await client.query(
    `SELECT u.user_id,
            COUNT(sr.setup_request_id) FILTER (WHERE sr.status IN ('Pending', 'Preparing')) AS active_tasks
     FROM public.users u
     LEFT JOIN public.setup_requests sr ON sr.assigned_to = u.user_id
     WHERE LOWER(u.role) = 'maintenance'
     GROUP BY u.user_id, u.department_id
     ORDER BY (CASE WHEN u.department_id = $1 THEN 0 ELSE 1 END), active_tasks ASC, u.user_id ASC
     LIMIT 1`,
    [departmentId || null]
  );
  return res.rows[0]?.user_id || null;
}

router.get("/events", requireAuth, async (req, res) => {
  try {
    const isDeptScopedHod = String(req.user.role) === "HOD" && req.user.department_id;
    const events = isDeptScopedHod
      ? await fetchEventsWithDetails(
          "WHERE (e.department_id = $1 OR e.requested_hod_id = $2)",
          [req.user.department_id, req.user.user_id]
        )
      : await fetchEventsWithDetails();
    res.json(events);
  } catch (err) {
    console.error("Failed to fetch events:", err.message);
    res.status(500).json({ message: "Failed to load events." });
  }
});

router.post(
  "/events",
  requireAuth,
  requireRole("Faculty", "Coordinator", "Admin"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      const {
        title,
        description,
        type,
        otherType,
        departmentId,
        department,
        date,
        start,
        end,
        venueId,
        venue,
        requestedHodId,
        expectedParticipants,
        requirements = [],
        otherRequirements = "",
        participantType = "all_students",
        participantDepartments = [],
        participantYears = [],
        invitedStudents = "",
        customAudience = "",
        participationMethod = "announcement",
      } = req.body || {};

      if (!title?.trim() || !date || !start || !end) {
        return res.status(400).json({ message: "Title, date, start time, and end time are required." });
      }
      if (end <= start) {
        return res.status(400).json({ message: "End time must be later than start time." });
      }

      // Resolve venueId from either venueId or venue name
      let resolvedVenueId = venueId ? Number(venueId) : null;
      if (!resolvedVenueId && venue) {
        const vRes = await client.query(`SELECT venue_id FROM public.venues WHERE venue_name = $1`, [venue]);
        resolvedVenueId = vRes.rows[0]?.venue_id || null;
      }
      if (!resolvedVenueId) {
        return res.status(400).json({ message: "Please select a valid campus venue." });
      }

      // Resolve departmentId
      let resolvedDeptId = departmentId ? Number(departmentId) : req.user.department_id || null;
      if (!resolvedDeptId && department) {
        const dRes = await client.query(`SELECT department_id FROM public.departments WHERE department_name = $1`, [
          department,
        ]);
        resolvedDeptId = dRes.rows[0]?.department_id || null;
      }

      // Resolve respective HOD automatically from the selected department (or explicit requestedHodId)
      let targetHod = null;
      if (requestedHodId) {
        const hodRes = await client.query(
          `SELECT user_id, full_name, email, department_id FROM public.users WHERE user_id = $1 AND LOWER(role) = 'hod'`,
          [Number(requestedHodId)]
        );
        if (hodRes.rows.length === 0) {
          return res.status(400).json({ message: "Selected HOD user is invalid." });
        }
        targetHod = hodRes.rows[0];
      } else if (resolvedDeptId) {
        const deptHodRes = await client.query(
          `SELECT user_id, full_name, email, department_id
           FROM public.users
           WHERE LOWER(role) = 'hod' AND department_id = $1
           ORDER BY user_id ASC
           LIMIT 1`,
          [resolvedDeptId]
        );
        targetHod = deptHodRes.rows[0] || null;
      }

      // Check venue conflict before inserting
      const check = await checkVenueConflict(client, {
        venueId: resolvedVenueId,
        date,
        startTime: start,
        endTime: end,
      });
      if (check.error) {
        return res.status(400).json({ message: check.error });
      }
      if (check.conflict) {
        await notifyUsers({
          recipientIds: [req.user.user_id],
          title: `Venue Scheduling Conflict: ${check.venue.venue_name}`,
          message: `Your submission "${title.trim()}" could not be booked. ${check.conflict.message}`,
          category: "Venue",
          notificationType: "Venue",
          actionUrl: "/?nav=venues",
          dedupKey: `conflict:submit:${req.user.user_id}:${resolvedVenueId}:${date}:${start}:${end}:${Date.now()}`,
          emailSubject: `Venue Conflict Detected: ${check.venue.venue_name}`,
          emailTriggerStatus: "Conflict Detected",
          emailDetails: [
            { label: "Requested Event", value: title.trim() },
            { label: "Venue", value: check.venue.venue_name },
            { label: "Date", value: date },
            { label: "Requested Time", value: `${start} – ${end}` },
            { label: "Conflict Details", value: check.conflict.message },
          ],
        });
        return res.status(409).json({
          message: check.conflict.message,
          conflict: check.conflict,
        });
      }

      await client.query("BEGIN");

      const eventType = type === "Other" ? otherType?.trim() || "Other" : type || "Technical";
      const evInsert = await client.query(
        `INSERT INTO public.events
           (title, description, organizer_id, department_id, event_date, start_time, end_time,
            expected_attendees, status, event_type, venue_id, requested_hod_id,
            participant_type, participant_departments, participant_years,
            invited_students, custom_audience, participation_method,
            requirements, other_requirements, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'hod_review',$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
         RETURNING *`,
        [
          title.trim(),
          description?.trim() || "",
          req.user.user_id,
          resolvedDeptId,
          date,
          start,
          end,
          expectedParticipants ? Number(expectedParticipants) : null,
          eventType,
          resolvedVenueId,
          targetHod ? targetHod.user_id : null,
          participantType,
          participantDepartments,
          participantYears,
          invitedStudents,
          customAudience,
          participationMethod,
          requirements,
          otherRequirements?.trim() || "",
        ]
      );
      const createdEvent = evInsert.rows[0];

      const bookingRes = await client.query(
        `INSERT INTO public.bookings
           (venue_id, event_id, booking_date, start_time, end_time, status, requested_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,'Pending',$6,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
         RETURNING *`,
        [resolvedVenueId, createdEvent.event_id, date, start, end, req.user.user_id]
      );
      const booking = bookingRes.rows[0];

      for (const reqItem of requirements) {
        await client.query(
          `INSERT INTO public.event_requirements (event_id, facility_name, quantity, special_instructions, status)
           VALUES ($1, $2, 1, $3, 'Requested')`,
          [createdEvent.event_id, reqItem, otherRequirements || null]
        );
      }

      const approvalRes = await client.query(
        `INSERT INTO public.approvals (booking_id, approver_id, approval_role, decision, created_at)
         VALUES ($1, $2, 'HOD', 'Pending', CURRENT_TIMESTAMP)
         RETURNING approval_id`,
        [booking.booking_id, targetHod ? targetHod.user_id : req.user.user_id]
      );

      await client.query(
        `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
         VALUES ($1, $2, NULL, 'Event created', $3, CURRENT_TIMESTAMP)`,
        [
          approvalRes.rows[0].approval_id,
          req.user.user_id,
          targetHod ? `Assigned to department HOD: ${targetHod.full_name}` : "Awaiting department HOD",
        ]
      );

      await client.query("COMMIT");

      const deptRes = resolvedDeptId
        ? await pool.query(`SELECT department_name FROM public.departments WHERE department_id = $1`, [resolvedDeptId])
        : { rows: [] };
      const deptName = deptRes.rows[0]?.department_name || req.user.department_name || "General";
      const timeRange = `${start} – ${end}`;

      // 1. Notify ONLY the respective HOD of the event's department (in-app + email with Accept/Decline links)
      if (targetHod) {
        const apiBase = (process.env.API_URL || process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(
          /\/$/,
          ""
        );
        const actionToken = process.env.JWT_SECRET
          ? jwt.sign(
              { purpose: "event_email_action", eventId: createdEvent.event_id, hodId: targetHod.user_id },
              process.env.JWT_SECRET,
              { expiresIn: "7d" }
            )
          : null;

        const extraActions = actionToken
          ? [
              {
                label: "Accept Event",
                url: `${apiBase}/api/events/${createdEvent.event_id}/email-action?decision=approve&token=${encodeURIComponent(
                  actionToken
                )}`,
                tone: "accept",
              },
              {
                label: "Decline Event",
                url: `${apiBase}/api/events/${createdEvent.event_id}/email-action?decision=reject&token=${encodeURIComponent(
                  actionToken
                )}`,
                tone: "decline",
              },
            ]
          : [];

        await notifyUsers({
          recipientIds: [targetHod.user_id],
          title: `New Department Event: ${createdEvent.title}`,
          message: `${req.user.full_name} created "${createdEvent.title}" for ${deptName} on ${date} (${timeRange}) at ${check.venue.venue_name}. Please accept or decline this event.`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: booking.booking_id,
          relatedEventId: createdEvent.event_id,
          actionUrl: "/?nav=queue",
          dedupKey: `event_submit_hod:${createdEvent.event_id}:${targetHod.user_id}`,
          essential: true,
          emailSubject: `Action Required — Accept or Decline Event: "${createdEvent.title}" (${deptName})`,
          emailTriggerStatus: "Awaiting HOD Response",
          emailExtraActions: extraActions,
          emailDetails: [
            { label: "Event Title", value: createdEvent.title },
            { label: "Created By", value: req.user.full_name },
            { label: "Department", value: deptName },
            { label: "Venue", value: check.venue.venue_name },
            { label: "Date", value: date },
            { label: "Time", value: timeRange },
            { label: "Expected Turnout", value: expectedParticipants ? `${expectedParticipants} attendees` : "Not stated" },
          ],
        });
      }

      // 2. Notify Coordinator for venue booking screening (department-scoped first)
      const coordinatorIds = (await getUserIdsByRole("Coordinator", resolvedDeptId)).filter(
        (id) => id !== req.user.user_id
      );
      if (coordinatorIds.length > 0) {
        await notifyUsers({
          recipientIds: coordinatorIds,
          title: `New Venue Booking & Event Request: ${createdEvent.title}`,
          message: `${req.user.full_name} requested ${check.venue.venue_name} on ${date} (${timeRange}) for "${createdEvent.title}".`,
          category: "Venue",
          notificationType: "Venue",
          relatedBookingId: booking.booking_id,
          relatedEventId: createdEvent.event_id,
          actionUrl: "/?nav=queue",
          dedupKey: `event_submit_coord:${createdEvent.event_id}`,
          essential: true,
          emailSubject: `New Venue Booking Submitted: ${check.venue.venue_name}`,
          emailTriggerStatus: "Pending Screening",
          emailDetails: [
            { label: "Event Title", value: createdEvent.title },
            { label: "Venue", value: check.venue.venue_name },
            { label: "Requested By", value: req.user.full_name },
            { label: "Department", value: deptName },
            { label: "Date & Time", value: `${date} · ${timeRange}` },
          ],
        });
      }

      const [hydrated] = await fetchEventsWithDetails("WHERE e.event_id = $1", [createdEvent.event_id]);
      res.status(201).json({
        message: targetHod
          ? `Event created. ${targetHod.full_name} (${deptName} HOD) has been notified.`
          : `Event created for ${deptName}.`,
        event: hydrated,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Create event error:", err.message);
      res.status(500).json({ message: err.message || "Failed to create event." });
    } finally {
      client.release();
    }
  }
);

router.get("/events/:id/email-action", async (req, res) => {
  const client = await pool.connect();
  const renderPage = (title, body, ok = true) => `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:40px 20px;background:#F8F3EC;font-family:'Segoe UI',Arial,sans-serif;color:#30211D;">
  <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E6D9C9;border-radius:16px;overflow:hidden;box-shadow:0 12px 30px rgba(48,33,29,0.1);">
    <div style="background:linear-gradient(135deg,#30211D,#4B332B);padding:20px 26px;border-bottom:3px solid #DE9E48;">
      <strong style="color:#F8F3EC;font-size:18px;">CampusSync</strong>
    </div>
    <div style="padding:26px;">
      <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${ok ? "#E5F3EC" : "#FCE8EB"};color:${ok ? "#1F6B4B" : "#A32738"};font-size:12px;font-weight:700;">${ok ? "Recorded" : "Notice"}</div>
      <h1 style="margin:14px 0 8px;font-size:22px;">${title}</h1>
      <p style="font-size:15px;line-height:1.6;color:#4B332B;">${body}</p>
    </div>
  </div>
</body></html>`;

  try {
    const eventId = Number(req.params.id);
    const { decision, token } = req.query;
    if (!token || !["approve", "reject"].includes(decision) || !process.env.JWT_SECRET) {
      return res.status(400).send(renderPage("Invalid Action Link", "This action link is invalid or incomplete.", false));
    }

    const decoded = jwt.verify(String(token), process.env.JWT_SECRET);
    if (decoded.purpose !== "event_email_action" || Number(decoded.eventId) !== eventId) {
      return res.status(403).send(renderPage("Unauthorized Action", "This link does not match the requested event.", false));
    }

    const evRes = await client.query(
      `SELECT e.*, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str,
              v.venue_name, d.department_name,
              hod.full_name AS hod_name,
              b.booking_id
       FROM public.events e
       LEFT JOIN public.venues v ON e.venue_id = v.venue_id
       LEFT JOIN public.departments d ON e.department_id = d.department_id
       LEFT JOIN public.users hod ON hod.user_id = $2
       LEFT JOIN public.bookings b ON b.event_id = e.event_id
       WHERE e.event_id = $1`,
      [eventId, decoded.hodId]
    );
    if (evRes.rows.length === 0) {
      return res.status(404).send(renderPage("Event Not Found", "This event no longer exists.", false));
    }
    const ev = evRes.rows[0];
    if (ev.requested_hod_id && Number(ev.requested_hod_id) !== Number(decoded.hodId)) {
      return res.status(403).send(renderPage("Not Assigned", "You are not the assigned HOD for this event.", false));
    }
    if (["approved", "rejected", "cancelled"].includes(ev.status)) {
      return res.send(renderPage("Already Decided", `"${ev.title}" has already been marked as ${ev.status}.`, true));
    }

    const hodName = ev.hod_name || "Department HOD";
    const timeRange = `${String(ev.start_time).slice(0, 5)} – ${String(ev.end_time).slice(0, 5)}`;

    await client.query("BEGIN");
    const approvalLookup = await client.query(
      `SELECT approval_id FROM public.approvals WHERE booking_id = $1 ORDER BY approval_id DESC LIMIT 1`,
      [ev.booking_id]
    );
    const approvalId = approvalLookup.rows[0]?.approval_id;

    if (decision === "approve") {
      await client.query(
        `UPDATE public.events SET status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE event_id = $1`,
        [eventId]
      );
      await client.query(
        `UPDATE public.bookings SET status = 'Approved', approved_by = $1, updated_at = CURRENT_TIMESTAMP WHERE booking_id = $2`,
        [decoded.hodId, ev.booking_id]
      );
      if (approvalId) {
        await client.query(
          `UPDATE public.approvals SET approver_id = $1, decision = 'Approved', decided_at = CURRENT_TIMESTAMP WHERE approval_id = $2`,
          [decoded.hodId, approvalId]
        );
        await client.query(
          `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
           VALUES ($1, $2, $3, 'Accepted via email', 'Accepted by HOD via email link', CURRENT_TIMESTAMP)`,
          [approvalId, decoded.hodId, ev.status]
        );
      }
      const assigneeId = await pickMaintenanceAssignee(client, ev.department_id);
      const reqList = [
        ...(Array.isArray(ev.requirements) ? ev.requirements : []),
        ev.other_requirements || "",
      ]
        .map((s) => String(s).trim())
        .filter(Boolean);
      const setupDescription =
        reqList.length > 0
          ? `Open ${ev.venue_name} and prepare: ${reqList.join(", ")}`
          : `Open ${ev.venue_name} and verify room readiness`;

      const existingSetup = await client.query(
        `SELECT setup_request_id FROM public.setup_requests WHERE booking_id = $1 LIMIT 1`,
        [ev.booking_id]
      );
      let setupRequestId = existingSetup.rows[0]?.setup_request_id;
      if (!setupRequestId) {
        const setupInsert = await client.query(
          `INSERT INTO public.setup_requests
             (booking_id, assigned_to, requested_by, setup_description, priority, status, requested_at)
           VALUES ($1, $2, $3, $4, 'Normal', 'Pending', CURRENT_TIMESTAMP)
           RETURNING setup_request_id`,
          [ev.booking_id, assigneeId, ev.organizer_id, setupDescription]
        );
        setupRequestId = setupInsert.rows[0].setup_request_id;
      }
      await client.query("COMMIT");

      await notifyUsers({
        recipientIds: [ev.organizer_id],
        title: `Event Accepted by HOD: ${ev.title}`,
        message: `${hodName} accepted "${ev.title}" at ${ev.venue_name} on ${ev.event_date_str} (${timeRange}).`,
        category: "Approvals",
        notificationType: "Approvals",
        relatedBookingId: ev.booking_id,
        relatedEventId: eventId,
        actionUrl: "/?nav=events",
        dedupKey: `event_email_accept:${eventId}`,
        emailSubject: `Accepted: "${ev.title}" (${ev.venue_name})`,
        emailTriggerStatus: "Accepted",
        emailDetails: [
          { label: "Event Title", value: ev.title },
          { label: "Accepted By", value: hodName },
          { label: "Venue", value: ev.venue_name },
          { label: "Date & Time", value: `${ev.event_date_str} · ${timeRange}` },
        ],
      });

      if (assigneeId) {
        await notifyUsers({
          recipientIds: [assigneeId],
          title: `Venue Setup Assigned: ${ev.venue_name} (${ev.event_date_str})`,
          message: `Prepare ${ev.venue_name} for "${ev.title}" on ${ev.event_date_str} before ${String(ev.start_time).slice(0, 5)}.`,
          category: "Setup",
          notificationType: "Setup",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          relatedSetupId: setupRequestId,
          actionUrl: "/?nav=tasks",
          dedupKey: `setup_assigned:${setupRequestId}:${assigneeId}`,
          essential: true,
        });
      }

      return res.send(
        renderPage(
          "Event Accepted",
          `"${ev.title}" (${ev.event_date_str}, ${timeRange} at ${ev.venue_name}) has been accepted. The organizer and maintenance team have been notified.`,
          true
        )
      );
    }

    const remarks = "Declined by department HOD via email";
    await client.query(
      `UPDATE public.events SET status = 'rejected', remarks = $1, updated_at = CURRENT_TIMESTAMP WHERE event_id = $2`,
      [remarks, eventId]
    );
    await client.query(
      `UPDATE public.bookings SET status = 'Rejected', updated_at = CURRENT_TIMESTAMP WHERE booking_id = $1`,
      [ev.booking_id]
    );
    if (approvalId) {
      await client.query(
        `UPDATE public.approvals SET approver_id = $1, decision = 'Rejected', comments = $2, decided_at = CURRENT_TIMESTAMP WHERE approval_id = $3`,
        [decoded.hodId, remarks, approvalId]
      );
      await client.query(
        `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
         VALUES ($1, $2, $3, 'Declined via email', $4, CURRENT_TIMESTAMP)`,
        [approvalId, decoded.hodId, ev.status, remarks]
      );
    }
    await client.query("COMMIT");

    await notifyUsers({
      recipientIds: [ev.organizer_id],
      title: `Event Declined by HOD: ${ev.title}`,
      message: `${hodName} declined "${ev.title}" (${ev.venue_name}, ${ev.event_date_str}). Remarks: ${remarks}`,
      category: "Approvals",
      notificationType: "Approvals",
      relatedBookingId: ev.booking_id,
      relatedEventId: eventId,
      actionUrl: "/?nav=events",
      dedupKey: `event_email_decline:${eventId}`,
      emailSubject: `Declined: "${ev.title}"`,
      emailTriggerStatus: "Declined",
      emailDetails: [
        { label: "Event Title", value: ev.title },
        { label: "Declined By", value: hodName },
        { label: "Venue & Date", value: `${ev.venue_name} · ${ev.event_date_str}` },
        { label: "Remarks", value: remarks },
      ],
    });

    return res.send(
      renderPage(
        "Event Declined",
        `"${ev.title}" has been declined and the organizer has been notified.`,
        false
      )
    );
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    return res
      .status(400)
      .send(renderPage("Link Expired or Invalid", err.message || "Unable to process this action.", false));
  } finally {
    client.release();
  }
});

router.patch(
  "/events/:id/decide",
  requireAuth,
  requireRole("Coordinator", "HOD", "Admin"),
  async (req, res) => {
    const client = await pool.connect();
    try {
      const eventId = Number(req.params.id);
      const { action, remarks = "", newHodId } = req.body || {};
      const validActions = ["forward", "approve", "reject", "request_changes", "reassign_hod"];
      if (!validActions.includes(action)) {
        return res.status(400).json({ message: "Invalid workflow action." });
      }

      const evRes = await client.query(
        `SELECT e.*, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str,
                v.venue_name, d.department_name,
                org.full_name AS organizer_name,
                b.booking_id, b.status AS booking_status
         FROM public.events e
         LEFT JOIN public.venues v ON e.venue_id = v.venue_id
         LEFT JOIN public.departments d ON e.department_id = d.department_id
         LEFT JOIN public.users org ON e.organizer_id = org.user_id
         LEFT JOIN public.bookings b ON b.event_id = e.event_id
         WHERE e.event_id = $1`,
        [eventId]
      );
      if (evRes.rows.length === 0) {
        return res.status(404).json({ message: "Event request not found." });
      }
      const ev = evRes.rows[0];
      const userRole = String(req.user.role);
      const trimmedRemarks = String(remarks || "").trim();

      if (["reject", "request_changes"].includes(action) && !trimmedRemarks) {
        return res.status(400).json({ message: "Remarks are required when rejecting or returning for correction." });
      }

      if (userRole === "HOD" && ev.requested_hod_id && Number(ev.requested_hod_id) !== Number(req.user.user_id)) {
        return res.status(403).json({
          message: "This event is assigned to a different HOD.",
        });
      }
      if (
        userRole === "HOD" &&
        ev.department_id &&
        req.user.department_id &&
        Number(ev.department_id) !== Number(req.user.department_id) &&
        Number(ev.requested_hod_id) !== Number(req.user.user_id)
      ) {
        return res.status(403).json({
          message: "HOD access is restricted to events within your department.",
        });
      }

      if (action === "forward" && !["Coordinator", "Admin"].includes(userRole)) {
        return res.status(403).json({ message: "Only a Coordinator can forward requests to the HOD." });
      }

      await client.query("BEGIN");

      const approvalLookup = await client.query(
        `SELECT approval_id FROM public.approvals WHERE booking_id = $1 ORDER BY approval_id DESC LIMIT 1`,
        [ev.booking_id]
      );
      const approvalId = approvalLookup.rows[0]?.approval_id;
      const timeRange = `${String(ev.start_time).slice(0, 5)} – ${String(ev.end_time).slice(0, 5)}`;
      const actionTs = Date.now();

      if (action === "forward") {
        let hodId = ev.requested_hod_id;
        if (!hodId && ev.department_id) {
          const deptHod = await client.query(
            `SELECT user_id FROM public.users WHERE LOWER(role) = 'hod' AND department_id = $1 ORDER BY user_id ASC LIMIT 1`,
            [ev.department_id]
          );
          hodId = deptHod.rows[0]?.user_id || null;
        }
        await client.query(
          `UPDATE public.events SET status = 'hod_review', coordinator_id = $1, requested_hod_id = COALESCE(requested_hod_id, $2), updated_at = CURRENT_TIMESTAMP WHERE event_id = $3`,
          [req.user.user_id, hodId, eventId]
        );
        if (approvalId) {
          await client.query(
            `UPDATE public.approvals SET approval_role = 'HOD', approver_id = $1, decision = 'Pending', comments = $2 WHERE approval_id = $3`,
            [hodId || req.user.user_id, trimmedRemarks || null, approvalId]
          );
          await client.query(
            `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
             VALUES ($1, $2, $3, 'Forwarded to HOD', $4, CURRENT_TIMESTAMP)`,
            [approvalId, req.user.user_id, ev.status, trimmedRemarks || null]
          );
        }
        await client.query("COMMIT");

        if (hodId) {
          await notifyUsers({
            recipientIds: [hodId],
            title: `Ready for HOD Approval: ${ev.title}`,
            message: `Coordinator ${req.user.full_name} verified and forwarded "${ev.title}" (${ev.venue_name}, ${ev.event_date_str}) for your final HOD decision.`,
            category: "Approvals",
            notificationType: "Approvals",
            relatedBookingId: ev.booking_id,
            relatedEventId: eventId,
            actionUrl: "/?nav=queue",
            dedupKey: `event_forward_hod:${eventId}:${actionTs}`,
            essential: true,
            emailSubject: `Coordinator Approved & Forwarded: ${ev.title}`,
            emailTriggerStatus: "Awaiting HOD Decision",
            emailDetails: [
              { label: "Event Title", value: ev.title },
              { label: "Requested By", value: ev.organizer_name },
              { label: "Coordinator", value: req.user.full_name },
              { label: "Venue", value: ev.venue_name },
              { label: "Date & Time", value: `${ev.event_date_str} · ${timeRange}` },
            ],
          });
        }

        await notifyUsers({
          recipientIds: [ev.organizer_id],
          title: `Forwarded to HOD: ${ev.title}`,
          message: `Coordinator ${req.user.full_name} approved screening for "${ev.title}" and sent it to the HOD.`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          actionUrl: "/?nav=events",
          dedupKey: `event_forward_req:${eventId}:${actionTs}`,
          emailSubject: `Stage Update: "${ev.title}" Sent to HOD`,
          emailTriggerStatus: "Coordinator Cleared",
          emailDetails: [
            { label: "Event Title", value: ev.title },
            { label: "Venue", value: ev.venue_name },
            { label: "Date & Time", value: `${ev.event_date_str} · ${timeRange}` },
          ],
        });
      } else if (action === "approve") {
        await client.query(
          `UPDATE public.events SET status = 'approved', remarks = $1, updated_at = CURRENT_TIMESTAMP WHERE event_id = $2`,
          [trimmedRemarks || ev.remarks || "", eventId]
        );
        await client.query(
          `UPDATE public.bookings SET status = 'Approved', approved_by = $1, updated_at = CURRENT_TIMESTAMP WHERE booking_id = $2`,
          [req.user.user_id, ev.booking_id]
        );
        if (approvalId) {
          await client.query(
            `UPDATE public.approvals SET approver_id = $1, decision = 'Approved', comments = $2, decided_at = CURRENT_TIMESTAMP WHERE approval_id = $3`,
            [req.user.user_id, trimmedRemarks || null, approvalId]
          );
          await client.query(
            `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
             VALUES ($1, $2, $3, 'Approved', $4, CURRENT_TIMESTAMP)`,
            [approvalId, req.user.user_id, ev.status, trimmedRemarks || null]
          );
        }

        // Create persistent setup request assigned to an appropriate Maintenance staff member
        const assigneeId = await pickMaintenanceAssignee(client, ev.department_id);
        const reqList = [
          ...(Array.isArray(ev.requirements) ? ev.requirements : []),
          ev.other_requirements || "",
        ]
          .map((s) => String(s).trim())
          .filter(Boolean);
        const setupDescription =
          reqList.length > 0
            ? `Open ${ev.venue_name} and prepare: ${reqList.join(", ")}`
            : `Open ${ev.venue_name} and verify room readiness`;

        const existingSetup = await client.query(
          `SELECT setup_request_id FROM public.setup_requests WHERE booking_id = $1 LIMIT 1`,
          [ev.booking_id]
        );
        let setupRequestId = existingSetup.rows[0]?.setup_request_id;
        if (!setupRequestId) {
          const setupInsert = await client.query(
            `INSERT INTO public.setup_requests
               (booking_id, assigned_to, requested_by, setup_description, priority, status, requested_at)
             VALUES ($1, $2, $3, $4, 'Normal', 'Pending', CURRENT_TIMESTAMP)
             RETURNING setup_request_id`,
            [ev.booking_id, assigneeId, ev.organizer_id, setupDescription]
          );
          setupRequestId = setupInsert.rows[0].setup_request_id;
        }

        await client.query("COMMIT");

        // Notify original requester
        await notifyUsers({
          recipientIds: [ev.organizer_id],
          title: `Event & Booking Approved: ${ev.title}`,
          message: `${req.user.full_name} (${userRole}) approved "${ev.title}" at ${ev.venue_name} on ${ev.event_date_str} (${timeRange}).`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          actionUrl: "/?nav=events",
          dedupKey: `event_approved_req:${eventId}:${actionTs}`,
          emailSubject: `Approved: "${ev.title}" (${ev.venue_name})`,
          emailTriggerStatus: "Approved",
          emailDetails: [
            { label: "Event Title", value: ev.title },
            { label: "Approved By", value: `${req.user.full_name} (${userRole})` },
            { label: "Venue", value: ev.venue_name },
            { label: "Date & Time", value: `${ev.event_date_str} · ${timeRange}` },
            ...(trimmedRemarks ? [{ label: "Remarks", value: trimmedRemarks }] : []),
          ],
        });

        // Notify assigned Maintenance staff ONLY (strictly Setup category, not academic approvals)
        if (assigneeId) {
          await notifyUsers({
            recipientIds: [assigneeId],
            title: `Venue Setup Assigned: ${ev.venue_name} (${ev.event_date_str})`,
            message: `Prepare ${ev.venue_name} for "${ev.title}" on ${ev.event_date_str} before ${String(ev.start_time).slice(0, 5)}. Requirements: ${setupDescription}.`,
            category: "Setup",
            notificationType: "Setup",
            relatedBookingId: ev.booking_id,
            relatedEventId: eventId,
            relatedSetupId: setupRequestId,
            actionUrl: "/?nav=tasks",
            dedupKey: `setup_assigned:${setupRequestId}:${assigneeId}`,
            essential: true,
            emailSubject: `Setup Task Assigned: ${ev.title} at ${ev.venue_name}`,
            emailTriggerStatus: "Assigned · Pending",
            emailDetails: [
              { label: "Event Name", value: ev.title },
              { label: "Venue", value: ev.venue_name },
              { label: "Event Date", value: ev.event_date_str },
              { label: "Required Setup Time", value: `Ready prior to ${String(ev.start_time).slice(0, 5)}` },
              { label: "Setup Requirements", value: reqList.length ? reqList.join(", ") : "Standard room layout" },
              { label: "Assigned Task", value: setupDescription },
              { label: "Current Status", value: "Pending" },
            ],
          });
        }
      } else if (action === "reject") {
        await client.query(
          `UPDATE public.events SET status = 'rejected', remarks = $1, updated_at = CURRENT_TIMESTAMP WHERE event_id = $2`,
          [trimmedRemarks, eventId]
        );
        await client.query(
          `UPDATE public.bookings SET status = 'Rejected', updated_at = CURRENT_TIMESTAMP WHERE booking_id = $1`,
          [ev.booking_id]
        );
        if (approvalId) {
          await client.query(
            `UPDATE public.approvals SET approver_id = $1, decision = 'Rejected', comments = $2, decided_at = CURRENT_TIMESTAMP WHERE approval_id = $3`,
            [req.user.user_id, trimmedRemarks, approvalId]
          );
          await client.query(
            `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
             VALUES ($1, $2, $3, 'Rejected', $4, CURRENT_TIMESTAMP)`,
            [approvalId, req.user.user_id, ev.status, trimmedRemarks]
          );
        }
        await client.query("COMMIT");

        await notifyUsers({
          recipientIds: [ev.organizer_id],
          title: `Event Request Rejected: ${ev.title}`,
          message: `${req.user.full_name} (${userRole}) rejected "${ev.title}" (${ev.venue_name}, ${ev.event_date_str}). Remarks: ${trimmedRemarks}`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          actionUrl: "/?nav=events",
          dedupKey: `event_rejected:${eventId}:${actionTs}`,
          emailSubject: `Rejected: "${ev.title}" — Remarks Attached`,
          emailTriggerStatus: "Rejected",
          emailDetails: [
            { label: "Event Title", value: ev.title },
            { label: "Decision By", value: `${req.user.full_name} (${userRole})` },
            { label: "Venue & Date", value: `${ev.venue_name} · ${ev.event_date_str}` },
            { label: "Rejection Remarks", value: trimmedRemarks },
          ],
        });
      } else if (action === "request_changes") {
        await client.query(
          `UPDATE public.events SET status = 'changes_requested', remarks = $1, updated_at = CURRENT_TIMESTAMP WHERE event_id = $2`,
          [trimmedRemarks, eventId]
        );
        if (approvalId) {
          await client.query(
            `UPDATE public.approvals SET approver_id = $1, decision = 'Changes Requested', comments = $2 WHERE approval_id = $3`,
            [req.user.user_id, trimmedRemarks, approvalId]
          );
          await client.query(
            `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
             VALUES ($1, $2, $3, 'Returned for correction', $4, CURRENT_TIMESTAMP)`,
            [approvalId, req.user.user_id, ev.status, trimmedRemarks]
          );
        }
        await client.query("COMMIT");

        await notifyUsers({
          recipientIds: [ev.organizer_id],
          title: `Correction Requested: ${ev.title}`,
          message: `${req.user.full_name} (${userRole}) returned "${ev.title}" for corrections. Remarks: ${trimmedRemarks}`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          actionUrl: "/?nav=events",
          dedupKey: `event_changes:${eventId}:${actionTs}`,
          emailSubject: `Action Needed — Corrections Requested for "${ev.title}"`,
          emailTriggerStatus: "Returned for Correction",
          emailDetails: [
            { label: "Event Title", value: ev.title },
            { label: "Reviewed By", value: `${req.user.full_name} (${userRole})` },
            { label: "Venue & Date", value: `${ev.venue_name} · ${ev.event_date_str}` },
            { label: "Corrections Needed", value: trimmedRemarks },
          ],
        });
      } else if (action === "reassign_hod") {
        if (!newHodId) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: "Select a valid HOD to reassign this request." });
        }
        const newHodRes = await client.query(
          `SELECT user_id, full_name, email FROM public.users WHERE user_id = $1 AND LOWER(role) = 'hod'`,
          [Number(newHodId)]
        );
        if (newHodRes.rows.length === 0) {
          await client.query("ROLLBACK");
          return res.status(400).json({ message: "Target user is not a valid HOD." });
        }
        const newHod = newHodRes.rows[0];
        await client.query(
          `UPDATE public.events SET requested_hod_id = $1, updated_at = CURRENT_TIMESTAMP WHERE event_id = $2`,
          [newHod.user_id, eventId]
        );
        if (approvalId) {
          await client.query(
            `UPDATE public.approvals SET approver_id = $1 WHERE approval_id = $2`,
            [newHod.user_id, approvalId]
          );
          await client.query(
            `INSERT INTO public.approval_history (approval_id, action_by, previous_decision, new_decision, comments, action_at)
             VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
            [
              approvalId,
              req.user.user_id,
              ev.status,
              `Reassigned to HOD ${newHod.full_name}`,
              trimmedRemarks || null,
            ]
          );
        }
        await client.query("COMMIT");

        // Notify newly assigned HOD ONLY
        await notifyUsers({
          recipientIds: [newHod.user_id],
          title: `Event Request Assigned to You: ${ev.title}`,
          message: `"${ev.title}" (${ev.department_name || "Campus"}, ${ev.event_date_str} at ${ev.venue_name}) has been reassigned to you for HOD approval.`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          actionUrl: "/?nav=queue",
          dedupKey: `event_reassign_hod:${eventId}:${newHod.user_id}:${actionTs}`,
          essential: true,
          emailSubject: `Reassigned Approval Request: "${ev.title}"`,
          emailTriggerStatus: "Reassigned to HOD",
          emailDetails: [
            { label: "Event Title", value: ev.title },
            { label: "Requested By", value: ev.organizer_name },
            { label: "Reassigned By", value: req.user.full_name },
            { label: "Venue & Date", value: `${ev.venue_name} · ${ev.event_date_str} (${timeRange})` },
          ],
        });

        // Notify requester
        await notifyUsers({
          recipientIds: [ev.organizer_id],
          title: `HOD Reassigned for "${ev.title}"`,
          message: `Your request "${ev.title}" has been reassigned to HOD ${newHod.full_name}.`,
          category: "Approvals",
          notificationType: "Approvals",
          relatedBookingId: ev.booking_id,
          relatedEventId: eventId,
          actionUrl: "/?nav=events",
          dedupKey: `event_reassign_req:${eventId}:${newHod.user_id}:${actionTs}`,
          emailSubject: `Update: "${ev.title}" Reassigned to ${newHod.full_name}`,
          emailTriggerStatus: "Reassigned",
          emailDetails: [
            { label: "Event Title", value: ev.title },
            { label: "New Assigned HOD", value: newHod.full_name },
          ],
        });
      }

      const [hydrated] = await fetchEventsWithDetails("WHERE e.event_id = $1", [eventId]);
      res.json({ message: "Decision recorded.", event: hydrated });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Event decision error:", err.message);
      res.status(500).json({ message: err.message || "Failed to process decision." });
    } finally {
      client.release();
    }
  }
);

router.patch("/events/:id/schedule", requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const eventId = Number(req.params.id);
    const { date, start, end, venueId } = req.body || {};
    if (!date || !start || !end || end <= start) {
      return res.status(400).json({ message: "Valid date, start time, and end time are required." });
    }

    const evRes = await client.query(
      `SELECT e.*, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS old_date_str, v.venue_name AS old_venue_name,
              b.booking_id, sr.setup_request_id, sr.assigned_to AS maintenance_id
       FROM public.events e
       LEFT JOIN public.venues v ON e.venue_id = v.venue_id
       LEFT JOIN public.bookings b ON b.event_id = e.event_id
       LEFT JOIN public.setup_requests sr ON sr.booking_id = b.booking_id
       WHERE e.event_id = $1`,
      [eventId]
    );
    if (evRes.rows.length === 0) return res.status(404).json({ message: "Event not found." });
    const ev = evRes.rows[0];

    const isAllowed =
      ev.organizer_id === req.user.user_id || ["Coordinator", "Admin"].includes(req.user.role);
    if (!isAllowed) {
      return res.status(403).json({ message: "You do not have permission to reschedule this event." });
    }

    const targetVenueId = Number(venueId || ev.venue_id);
    const check = await checkVenueConflict(client, {
      venueId: targetVenueId,
      date,
      startTime: start,
      endTime: end,
      ignoreEventId: eventId,
      ignoreBookingId: ev.booking_id,
    });
    if (check.error) return res.status(400).json({ message: check.error });
    if (check.conflict) {
      await notifyUsers({
        recipientIds: [req.user.user_id],
        title: `Schedule Change Conflict: ${ev.title}`,
        message: `Cannot move "${ev.title}" to ${check.venue.venue_name} on ${date} (${start}–${end}). ${check.conflict.message}`,
        category: "Venue",
        notificationType: "Venue",
        relatedBookingId: ev.booking_id,
        relatedEventId: eventId,
        dedupKey: `sched_conflict:${eventId}:${Date.now()}`,
      });
      return res.status(409).json({ message: check.conflict.message, conflict: check.conflict });
    }

    await client.query("BEGIN");
    await client.query(
      `UPDATE public.events
       SET event_date = $1, start_time = $2, end_time = $3, venue_id = $4,
           status = CASE WHEN status = 'changes_requested' THEN 'coordinator_review' ELSE status END,
           updated_at = CURRENT_TIMESTAMP
       WHERE event_id = $5`,
      [date, start, end, targetVenueId, eventId]
    );
    await client.query(
      `UPDATE public.bookings
       SET booking_date = $1, start_time = $2, end_time = $3, venue_id = $4, updated_at = CURRENT_TIMESTAMP
       WHERE booking_id = $5`,
      [date, start, end, targetVenueId, ev.booking_id]
    );
    await client.query("COMMIT");

    const recipients = new Set([ev.organizer_id]);
    if (ev.requested_hod_id) recipients.add(ev.requested_hod_id);
    if (ev.maintenance_id) recipients.add(ev.maintenance_id);
    (await getUserIdsByRole("Coordinator", ev.department_id)).forEach((id) => recipients.add(id));
    recipients.delete(req.user.user_id);

    if (recipients.size > 0) {
      await notifyUsers({
        recipientIds: [...recipients],
        title: `Schedule Updated: ${ev.title}`,
        message: `"${ev.title}" moved from ${ev.old_venue_name} (${ev.old_date_str} ${String(ev.start_time).slice(0, 5)}–${String(ev.end_time).slice(0, 5)}) to ${check.venue.venue_name} (${date} ${start}–${end}).`,
        category: "Venue",
        notificationType: "Venue",
        relatedBookingId: ev.booking_id,
        relatedEventId: eventId,
        actionUrl: "/?nav=events",
        dedupKey: `event_resched:${eventId}:${Date.now()}`,
        emailSubject: `Booking Schedule Changed: ${ev.title}`,
        emailTriggerStatus: "Rescheduled",
        emailDetails: [
          { label: "Event Title", value: ev.title },
          { label: "New Venue", value: check.venue.venue_name },
          { label: "New Date & Time", value: `${date} · ${start} – ${end}` },
          { label: "Previous Schedule", value: `${ev.old_venue_name} · ${ev.old_date_str}` },
        ],
      });
    }

    const [hydrated] = await fetchEventsWithDetails("WHERE e.event_id = $1", [eventId]);
    res.json({ message: "Schedule updated.", event: hydrated });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Schedule update error:", err.message);
    res.status(500).json({ message: "Failed to update event schedule." });
  } finally {
    client.release();
  }
});

router.post("/events/:id/extension", requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const eventId = Number(req.params.id);
    const { newEndTime } = req.body || {};
    if (!newEndTime) return res.status(400).json({ message: "New end time is required." });

    const evRes = await client.query(
      `SELECT e.*, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str, v.venue_name,
              b.booking_id, sr.assigned_to AS maintenance_id
       FROM public.events e
       LEFT JOIN public.venues v ON e.venue_id = v.venue_id
       LEFT JOIN public.bookings b ON b.event_id = e.event_id
       LEFT JOIN public.setup_requests sr ON sr.booking_id = b.booking_id
       WHERE e.event_id = $1`,
      [eventId]
    );
    if (evRes.rows.length === 0) return res.status(404).json({ message: "Event not found." });
    const ev = evRes.rows[0];
    if (ev.organizer_id !== req.user.user_id && req.user.role !== "Admin") {
      return res.status(403).json({ message: "Only the organizer can request an extension." });
    }
    if (newEndTime <= String(ev.end_time).slice(0, 5)) {
      return res.status(400).json({ message: "Extended end time must be later than the current end time." });
    }

    const check = await checkVenueConflict(client, {
      venueId: ev.venue_id,
      date: ev.event_date_str,
      startTime: String(ev.start_time).slice(0, 5),
      endTime: newEndTime,
      ignoreEventId: eventId,
      ignoreBookingId: ev.booking_id,
    });

    if (check.conflict) {
      await client.query(
        `UPDATE public.bookings
         SET requested_end_time = $1, extension_status = 'Conflict', extension_remarks = $2, updated_at = CURRENT_TIMESTAMP
         WHERE booking_id = $3`,
        [newEndTime, check.conflict.message, ev.booking_id]
      );

      // Notify requester explaining the exact conflict
      await notifyUsers({
        recipientIds: [ev.organizer_id],
        title: `Extension Blocked by Venue Conflict: ${ev.title}`,
        message: `Your request to extend "${ev.title}" until ${newEndTime} at ${ev.venue_name} conflicts with another booking. ${check.conflict.message}`,
        category: "Venue",
        notificationType: "Venue",
        relatedBookingId: ev.booking_id,
        relatedEventId: eventId,
        dedupKey: `ext_conflict_req:${eventId}:${Date.now()}`,
        emailSubject: `Extension Request Conflict: ${ev.title}`,
        emailTriggerStatus: "Extension Conflict",
        emailDetails: [
          { label: "Event", value: ev.title },
          { label: "Venue", value: ev.venue_name },
          { label: "Requested End Time", value: newEndTime },
          { label: "Blocking Booking", value: check.conflict.message },
        ],
      });

      // Notify affected organizer if another booking is impacted
      if (check.conflict.organizerId && check.conflict.organizerId !== ev.organizer_id) {
        await notifyUsers({
          recipientIds: [check.conflict.organizerId],
          title: `Venue Extension Alert: ${ev.venue_name}`,
          message: `An extension request for "${ev.title}" on ${ev.event_date_str} overlaps your scheduled slot for "${check.conflict.title}" (${check.conflict.start}–${check.conflict.end}) and was blocked.`,
          category: "Venue",
          notificationType: "Venue",
          relatedBookingId: check.conflict.bookingId || null,
          dedupKey: `ext_conflict_other:${eventId}:${check.conflict.organizerId}:${Date.now()}`,
        });
      }

      return res.status(409).json({ message: check.conflict.message, conflict: check.conflict });
    }

    await client.query("BEGIN");
    await client.query(`UPDATE public.events SET end_time = $1, updated_at = CURRENT_TIMESTAMP WHERE event_id = $2`, [
      newEndTime,
      eventId,
    ]);
    await client.query(
      `UPDATE public.bookings
       SET end_time = $1, requested_end_time = $1, extension_status = 'Approved', updated_at = CURRENT_TIMESTAMP
       WHERE booking_id = $2`,
      [newEndTime, ev.booking_id]
    );
    await client.query("COMMIT");

    const recipients = new Set();
    if (ev.requested_hod_id) recipients.add(ev.requested_hod_id);
    if (ev.maintenance_id) recipients.add(ev.maintenance_id);
    (await getUserIdsByRole("Coordinator", ev.department_id)).forEach((id) => recipients.add(id));
    recipients.delete(req.user.user_id);

    if (recipients.size > 0) {
      await notifyUsers({
        recipientIds: [...recipients],
        title: `Event Extended: ${ev.title}`,
        message: `"${ev.title}" at ${ev.venue_name} on ${ev.event_date_str} has been extended until ${newEndTime}.`,
        category: "Venue",
        notificationType: "Venue",
        relatedBookingId: ev.booking_id,
        relatedEventId: eventId,
        dedupKey: `ext_ok:${eventId}:${Date.now()}`,
      });
    }

    const [hydrated] = await fetchEventsWithDetails("WHERE e.event_id = $1", [eventId]);
    res.json({ message: "Event extended successfully.", event: hydrated });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Extension error:", err.message);
    res.status(500).json({ message: "Failed to extend event." });
  } finally {
    client.release();
  }
});

router.delete("/events/:id", requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const eventId = Number(req.params.id);
    const evRes = await client.query(
      `SELECT e.*, TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str, v.venue_name,
              b.booking_id, sr.assigned_to AS maintenance_id
       FROM public.events e
       LEFT JOIN public.venues v ON e.venue_id = v.venue_id
       LEFT JOIN public.bookings b ON b.event_id = e.event_id
       LEFT JOIN public.setup_requests sr ON sr.booking_id = b.booking_id
       WHERE e.event_id = $1`,
      [eventId]
    );
    if (evRes.rows.length === 0) return res.status(404).json({ message: "Event not found." });
    const ev = evRes.rows[0];
    if (ev.organizer_id !== req.user.user_id && req.user.role !== "Admin") {
      return res.status(403).json({ message: "You cannot cancel another user's event." });
    }

    await client.query("BEGIN");
    await client.query(`UPDATE public.events SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE event_id = $1`, [
      eventId,
    ]);
    await client.query(
      `UPDATE public.bookings SET status = 'Cancelled', updated_at = CURRENT_TIMESTAMP WHERE booking_id = $1`,
      [ev.booking_id]
    );
    await client.query(
      `UPDATE public.setup_requests SET status = 'Cancelled' WHERE booking_id = $1 AND status IN ('Pending', 'Preparing')`,
      [ev.booking_id]
    );
    await client.query("COMMIT");

    const recipients = new Set();
    if (ev.requested_hod_id) recipients.add(ev.requested_hod_id);
    if (ev.maintenance_id) recipients.add(ev.maintenance_id);
    (await getUserIdsByRole("Coordinator", ev.department_id)).forEach((id) => recipients.add(id));
    recipients.delete(req.user.user_id);

    if (recipients.size > 0) {
      await notifyUsers({
        recipientIds: [...recipients],
        title: `Booking Cancelled: ${ev.title}`,
        message: `"${ev.title}" scheduled at ${ev.venue_name} on ${ev.event_date_str} has been cancelled by ${req.user.full_name}. The venue slot is now released.`,
        category: "Venue",
        notificationType: "Venue",
        relatedBookingId: ev.booking_id,
        relatedEventId: eventId,
        dedupKey: `event_cancel:${eventId}`,
        emailSubject: `Cancelled: "${ev.title}" (${ev.venue_name})`,
        emailTriggerStatus: "Cancelled",
        emailDetails: [
          { label: "Event Title", value: ev.title },
          { label: "Venue", value: ev.venue_name },
          { label: "Date", value: ev.event_date_str },
          { label: "Cancelled By", value: req.user.full_name },
        ],
      });
    }

    res.json({ message: "Event and venue booking cancelled." });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Cancel event error:", err.message);
    res.status(500).json({ message: "Failed to cancel event." });
  } finally {
    client.release();
  }
});

module.exports = router;
