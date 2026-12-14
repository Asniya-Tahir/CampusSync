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

module.exports = router;
