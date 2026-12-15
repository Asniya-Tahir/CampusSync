const express = require("express");
const pool = require("../db/pool");
const { requireAuth, requireRole } = require("../middleware/auth");
const { notifyUsers } = require("../services/notificationService");

const router = express.Router();

router.get("/setup-requests", requireAuth, async (req, res) => {
  try {
    const role = String(req.user.role || "").toLowerCase();
    const params = [];
    let where = "";
    if (role === "faculty") {
      where = "WHERE e.organizer_id = $1";
      params.push(req.user.user_id);
    }

    const result = await pool.query(
      `SELECT sr.*,
              b.booking_date,
              TO_CHAR(b.booking_date, 'YYYY-MM-DD') AS event_date_str,
              b.start_time,
              b.end_time,
              v.venue_id,
              v.venue_name,
              e.event_id,
              e.title AS event_title,
              e.requirements,
              e.other_requirements,
              e.organizer_id,
              org.full_name AS organizer_name,
              assignee.full_name AS assigned_to_name,
              assignee.email AS assigned_to_email
       FROM public.setup_requests sr
       JOIN public.bookings b ON sr.booking_id = b.booking_id
       LEFT JOIN public.events e ON b.event_id = e.event_id
       LEFT JOIN public.venues v ON b.venue_id = v.venue_id
       LEFT JOIN public.users org ON e.organizer_id = org.user_id
       LEFT JOIN public.users assignee ON sr.assigned_to = assignee.user_id
       ${where}
       ORDER BY b.booking_date ASC, b.start_time ASC, sr.setup_request_id DESC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Failed to fetch setup requests:", err.message);
    res.status(500).json({ message: "Failed to load setup requests." });
  }
});

router.patch(
  "/setup-requests/:id",
  requireAuth,
  requireRole("Maintenance", "Admin", "Coordinator"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status, remarks, assigned_to } = req.body || {};
      const allowedStatuses = ["Pending", "Preparing", "Ready", "Completed", "Cancelled"];

      if (status && !allowedStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid setup status." });
      }

      const existingRes = await pool.query(
        `SELECT sr.*,
                TO_CHAR(b.booking_date, 'YYYY-MM-DD') AS event_date_str,
                b.start_time,
                b.end_time,
                v.venue_name,
                e.event_id,
                e.title AS event_title,
                e.organizer_id
         FROM public.setup_requests sr
         JOIN public.bookings b ON sr.booking_id = b.booking_id
         LEFT JOIN public.events e ON b.event_id = e.event_id
         LEFT JOIN public.venues v ON b.venue_id = v.venue_id
         WHERE sr.setup_request_id = $1`,
        [id]
      );
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ message: "Setup request not found." });
      }
      const existing = existingRes.rows[0];

      let nextAssignee = existing.assigned_to;
      if (assigned_to !== undefined && assigned_to !== null) {
        const assigneeRes = await pool.query(
          `SELECT user_id, full_name FROM public.users WHERE user_id = $1 AND LOWER(role) = 'maintenance'`,
          [Number(assigned_to)]
        );
        if (assigneeRes.rows.length === 0) {
          return res.status(400).json({ message: "Selected assignee must be a Maintenance staff member." });
        }
        nextAssignee = assigneeRes.rows[0].user_id;
      }

      const nextStatus = status || existing.status;
      const completedAt = nextStatus === "Completed" || nextStatus === "Ready" ? new Date() : existing.completed_at;

      const updatedRes = await pool.query(
        `UPDATE public.setup_requests
         SET status = $1,
             remarks = COALESCE($2, remarks),
             assigned_to = $3,
             completed_at = $4
         WHERE setup_request_id = $5
         RETURNING *`,
        [nextStatus, remarks ?? null, nextAssignee, completedAt, id]
      );
      const updated = updatedRes.rows[0];

      const setupTime = `${String(existing.start_time).slice(0, 5)} – ${String(existing.end_time).slice(0, 5)}`;

      // If reassigned to a different maintenance staff member, notify them
      if (nextAssignee && nextAssignee !== existing.assigned_to) {
        await notifyUsers({
          recipientIds: [nextAssignee],
          title: `Setup Task Assigned: ${existing.event_title}`,
          message: `You have been assigned setup work at ${existing.venue_name} for "${existing.event_title}" on ${existing.event_date_str} (${setupTime}).`,
          category: "Setup",
          notificationType: "Setup",
          relatedBookingId: existing.booking_id,
          relatedEventId: existing.event_id,
          relatedSetupId: id,
          actionUrl: "/?nav=tasks",
          dedupKey: `setup_assign:${id}:${nextAssignee}:${Date.now()}`,
          essential: true,
          emailSubject: `Setup Assignment: ${existing.event_title} at ${existing.venue_name}`,
          emailTriggerStatus: `Assigned · ${nextStatus}`,
          emailDetails: [
            { label: "Event Name", value: existing.event_title },
            { label: "Venue", value: existing.venue_name },
            { label: "Event Date", value: existing.event_date_str },
            { label: "Setup Window", value: setupTime },
            { label: "Requirements", value: existing.setup_description },
            { label: "Status", value: nextStatus },
          ],
        });
      }

      // If status changed, notify the event organizer (and assigned maintenance if modified by Admin/Coordinator)
      if (status && status !== existing.status) {
        const recipients = [existing.organizer_id];
        if (nextAssignee && nextAssignee !== req.user.user_id) {
          recipients.push(nextAssignee);
        }
        await notifyUsers({
          recipientIds: recipients,
          title: `Venue Setup ${nextStatus}: ${existing.event_title}`,
          message: `Setup status for "${existing.event_title}" at ${existing.venue_name} (${existing.event_date_str}) is now ${nextStatus}.${remarks ? ` Note: ${remarks}` : ""}`,
          category: "Setup",
          notificationType: "Setup",
          relatedBookingId: existing.booking_id,
          relatedEventId: existing.event_id,
          relatedSetupId: id,
          actionUrl: "/?nav=events",
          dedupKey: `setup_status:${id}:${nextStatus}:${Date.now()}`,
          emailSubject: `Setup Update (${nextStatus}): ${existing.event_title}`,
          emailTriggerStatus: nextStatus,
          emailDetails: [
            { label: "Event Name", value: existing.event_title },
            { label: "Venue", value: existing.venue_name },
            { label: "Event Date", value: existing.event_date_str },
            { label: "Setup Requirements", value: existing.setup_description },
            { label: "Task Status", value: nextStatus },
            ...(remarks ? [{ label: "Remarks", value: remarks }] : []),
          ],
        });
      }

      res.json({ message: "Setup request updated.", setupRequest: updated });
    } catch (err) {
      console.error("Failed to update setup request:", err.message);
      res.status(500).json({ message: "Failed to update setup request." });
    }
  }
);

/* ------------------------------------------------------------------ */
/* Venue Maintenance Requests (separate from Event Approvals)         */
/* ------------------------------------------------------------------ */

const MAINTENANCE_STATUSES = ["Pending", "Accepted", "Rejected", "In Progress", "Completed"];
const MAINTENANCE_PRIORITIES = ["Low", "Normal", "High", "Urgent"];

async function fetchMaintenanceRequests(whereSql = "", params = []) {
  const result = await pool.query(
    `SELECT mr.*,
            v.venue_name,
            v.venue_type,
            v.location AS venue_location,
            v.capacity AS venue_capacity,
            req.full_name AS requester_name,
            req.email AS requester_email,
            d.department_name,
            staff.full_name AS assigned_to_name,
            staff.email AS assigned_to_email
     FROM public.maintenance_requests mr
     JOIN public.venues v ON mr.venue_id = v.venue_id
     JOIN public.users req ON mr.requested_by = req.user_id
     LEFT JOIN public.departments d ON mr.department_id = d.department_id
     LEFT JOIN public.users staff ON mr.assigned_to = staff.user_id
     ${whereSql}
     ORDER BY
       CASE mr.status
         WHEN 'Pending' THEN 0
         WHEN 'Accepted' THEN 1
         WHEN 'In Progress' THEN 2
         WHEN 'Completed' THEN 3
         ELSE 4
       END,
       mr.request_id DESC`,
    params
  );
  return result.rows;
}

router.get("/maintenance-requests", requireAuth, async (req, res) => {
  try {
    const role = String(req.user.role || "").toLowerCase();
    let whereSql = "";
    const params = [];

    if (role === "maintenance" || role === "admin") {
      whereSql = "";
    } else if (role === "hod" && req.user.department_id) {
      whereSql = "WHERE mr.department_id = $1 OR mr.requested_by = $2";
      params.push(req.user.department_id, req.user.user_id);
    } else {
      whereSql = "WHERE mr.requested_by = $1";
      params.push(req.user.user_id);
    }

    const rows = await fetchMaintenanceRequests(whereSql, params);
    res.json(rows);
  } catch (err) {
    console.error("Failed to fetch maintenance requests:", err.message);
    res.status(500).json({ message: "Failed to load maintenance requests." });
  }
});

router.post(
  "/maintenance-requests",
  requireAuth,
  requireRole("Faculty", "Coordinator", "HOD", "Admin"),
  async (req, res) => {
    try {
      const {
        venue_id,
        title,
        issue_category = "General Maintenance",
        description,
        priority = "Normal",
      } = req.body || {};

      const venueId = Number(venue_id);
      if (!Number.isInteger(venueId) || venueId <= 0 || !title?.trim() || !description?.trim()) {
        return res.status(400).json({
          message: "Venue, issue title, and problem description are required.",
        });
      }
      if (!MAINTENANCE_PRIORITIES.includes(priority)) {
        return res.status(400).json({ message: "Invalid maintenance priority." });
      }

      const venueRes = await pool.query(
        "SELECT venue_id, venue_name, location FROM public.venues WHERE venue_id = $1",
        [venueId]
      );
      if (venueRes.rows.length === 0) {
        return res.status(404).json({ message: "Selected venue not found." });
      }
      const venue = venueRes.rows[0];

      const initialHistory = [
        {
          at: new Date().toISOString(),
          by: req.user.full_name,
          role: req.user.role,
          action: "Pending",
          note: description.trim(),
        },
      ];

      const inserted = await pool.query(
        `INSERT INTO public.maintenance_requests
          (venue_id, requested_by, department_id, title, issue_category, description, priority, status, history)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'Pending', $8::jsonb)
         RETURNING request_id`,
        [
          venueId,
          req.user.user_id,
          req.user.department_id || null,
          title.trim(),
          String(issue_category || "General Maintenance").trim(),
          description.trim(),
          priority,
          JSON.stringify(initialHistory),
        ]
      );
      const requestId = inserted.rows[0].request_id;
      const created = (await fetchMaintenanceRequests("WHERE mr.request_id = $1", [requestId]))[0];

      const staffRes = await pool.query(
        `SELECT user_id FROM public.users
         WHERE LOWER(role) = 'maintenance' AND is_demo = false AND COALESCE(is_active, true) = true`
      );
      const staffIds = staffRes.rows.map((r) => r.user_id);

      if (staffIds.length > 0) {
        await notifyUsers({
          recipientIds: staffIds,
          title: `New Maintenance Request: ${title.trim()} (${venue.venue_name})`,
          message: `${req.user.full_name} reported a ${priority} priority ${issue_category} issue in ${venue.venue_name}: ${description.trim()}`,
          category: "Setup",
          notificationType: "Setup",
          actionUrl: "/?nav=maintenance",
          dedupKey: `maint_req_new:${requestId}`,
          essential: true,
          emailSubject: `Maintenance Request (${priority}): ${venue.venue_name}`,
          emailTriggerStatus: "Pending Maintenance Review",
          emailDetails: [
            { label: "Venue", value: `${venue.venue_name}${venue.location ? ` (${venue.location})` : ""}` },
            { label: "Issue", value: title.trim() },
            { label: "Category", value: String(issue_category || "General Maintenance") },
            { label: "Priority", value: priority },
            { label: "Reported By", value: req.user.full_name },
          ],
        });
      }

      res.status(201).json({
        message: "Maintenance request submitted.",
        maintenanceRequest: created,
      });
    } catch (err) {
      console.error("Failed to create maintenance request:", err.message);
      res.status(500).json({ message: "Failed to submit maintenance request." });
    }
  }
);

router.patch(
  "/maintenance-requests/:id",
  requireAuth,
  requireRole("Maintenance", "Admin"),
  async (req, res) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ message: "Invalid maintenance request ID." });
      }

      const { status, staff_remarks } = req.body || {};
      if (!MAINTENANCE_STATUSES.includes(status)) {
        return res.status(400).json({
          message: `Status must be one of: ${MAINTENANCE_STATUSES.join(", ")}.`,
        });
      }
      const trimmedRemarks = String(staff_remarks || "").trim();
      if (status === "Rejected" && !trimmedRemarks) {
        return res.status(400).json({
          message: "Remarks are required when rejecting a maintenance request.",
        });
      }

      const existingRows = await fetchMaintenanceRequests("WHERE mr.request_id = $1", [requestId]);
      if (existingRows.length === 0) {
        return res.status(404).json({ message: "Maintenance request not found." });
      }
      const existing = existingRows[0];

      const nextHistory = [
        ...(Array.isArray(existing.history) ? existing.history : []),
        {
          at: new Date().toISOString(),
          by: req.user.full_name,
          role: req.user.role,
          action: status,
          note: trimmedRemarks || `Status updated to ${status}`,
        },
      ];
      const nextAssignedTo = existing.assigned_to || req.user.user_id;
      const completedAt = status === "Completed" ? new Date() : existing.completed_at;

      await pool.query(
        `UPDATE public.maintenance_requests
         SET status = $1,
             staff_remarks = CASE WHEN $2 <> '' THEN $2 ELSE staff_remarks END,
             assigned_to = $3,
             history = $4::jsonb,
             completed_at = $5,
             updated_at = CURRENT_TIMESTAMP
         WHERE request_id = $6`,
        [status, trimmedRemarks, nextAssignedTo, JSON.stringify(nextHistory), completedAt, requestId]
      );

      const updated = (await fetchMaintenanceRequests("WHERE mr.request_id = $1", [requestId]))[0];

      if (existing.requested_by !== req.user.user_id) {
        await notifyUsers({
          recipientIds: [existing.requested_by],
          title: `Maintenance ${status}: ${existing.venue_name}`,
          message: `${req.user.full_name} marked "${existing.title}" at ${existing.venue_name} as ${status}.${trimmedRemarks ? ` Note: ${trimmedRemarks}` : ""}`,
          category: "Setup",
          notificationType: "Setup",
          actionUrl: "/?nav=maintenance",
          dedupKey: `maint_req_status:${requestId}:${status}:${Date.now()}`,
          emailSubject: `Maintenance Update (${status}): ${existing.title}`,
          emailTriggerStatus: status,
          emailDetails: [
            { label: "Venue", value: existing.venue_name },
            { label: "Issue", value: existing.title },
            { label: "Status", value: status },
            { label: "Updated By", value: req.user.full_name },
            ...(trimmedRemarks ? [{ label: "Remarks", value: trimmedRemarks }] : []),
          ],
        });
      }

      res.json({
        message: `Maintenance request marked ${status}.`,
        maintenanceRequest: updated,
      });
    } catch (err) {
      console.error("Failed to update maintenance request:", err.message);
      res.status(500).json({ message: "Failed to update maintenance request." });
    }
  }
);

module.exports = router;
