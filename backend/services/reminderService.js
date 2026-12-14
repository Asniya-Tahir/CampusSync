const pool = require("../db/pool");
const { getUserIdsByRole, notifyUsers } = require("./notificationService");

async function getRules() {
  const res = await pool.query(`SELECT * FROM public.notification_rules ORDER BY rule_key`);
  return res.rows;
}

async function updateRule(ruleKey, { threshold_hours, repeat_interval_hours, enabled }, userId) {
  const res = await pool.query(
    `UPDATE public.notification_rules
     SET threshold_hours = COALESCE($1, threshold_hours),
         repeat_interval_hours = COALESCE($2, repeat_interval_hours),
         enabled = COALESCE($3, enabled),
         updated_by = $4,
         updated_at = CURRENT_TIMESTAMP
     WHERE rule_key = $5
     RETURNING *`,
    [threshold_hours, repeat_interval_hours, enabled, userId, ruleKey]
  );
  return res.rows[0] || null;
}

async function runPendingApprovalReminders() {
  const ruleRes = await pool.query(
    `SELECT * FROM public.notification_rules WHERE rule_key = 'pending_approval_reminder'`
  );
  const rule = ruleRes.rows[0];
  if (!rule || !rule.enabled) return { checked: 0, sent: 0, skipped: "rule_disabled" };

  const defaultThreshold = Number(rule.threshold_hours || 24);
  const repeatHours = Math.max(1, Number(rule.repeat_interval_hours || 24));

  const pendingRes = await pool.query(
    `SELECT e.*,
            TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str,
            d.department_name,
            v.venue_name,
            org.full_name AS organizer_name,
            hod.user_id AS hod_user_id,
            COALESCE(np.pending_reminder_hours, $1) AS effective_threshold
     FROM public.events e
     LEFT JOIN public.departments d ON e.department_id = d.department_id
     LEFT JOIN public.venues v ON e.venue_id = v.venue_id
     LEFT JOIN public.users org ON e.organizer_id = org.user_id
     LEFT JOIN public.users hod ON e.requested_hod_id = hod.user_id
     LEFT JOIN public.notification_preferences np ON np.user_id = e.requested_hod_id
     WHERE e.status IN ('coordinator_review', 'hod_review')`,
    [defaultThreshold]
  );

  let sentCount = 0;
  const nowMs = Date.now();

  for (const ev of pendingRes.rows) {
    const refTime = new Date(ev.updated_at || ev.created_at || nowMs).getTime();
    const ageHours = (nowMs - refTime) / 3600000;
    const threshold = Number(ev.effective_threshold || defaultThreshold);
    if (ageHours < threshold) continue;

    // Bucket reminders by repeat interval so repeated unnecessary reminders are prevented
    const bucket = Math.floor((ageHours - threshold) / repeatHours);
    let recipientIds = [];
    let stageLabel = "";

    if (ev.status === "hod_review" && ev.hod_user_id) {
      recipientIds = [ev.hod_user_id];
      stageLabel = "HOD Approval";
    } else if (ev.status === "coordinator_review") {
      recipientIds = await getUserIdsByRole("Coordinator", ev.department_id);
      stageLabel = "Coordinator Screening";
    }

    if (recipientIds.length === 0) continue;

    const eventDateStr = ev.event_date_str;
    const result = await notifyUsers({
      recipientIds,
      title: `Reminder: "${ev.title}" pending ${stageLabel}`,
      message: `Event request "${ev.title}" submitted by ${ev.organizer_name || "Faculty"} has been awaiting ${stageLabel} for ${Math.floor(ageHours)} hours.`,
      category: "Approvals",
      prefCategory: "Reminders",
      notificationType: "Approvals",
      relatedEventId: ev.event_id,
      actionUrl: "/?nav=queue",
      dedupKey: `pending_reminder:event:${ev.event_id}:${ev.status}:bucket:${bucket}`,
      emailSubject: `Action Reminder: Event Request "${ev.title}" Awaiting Approval`,
      emailTriggerStatus: "Pending Reminder",
      emailDetails: [
        { label: "Event Title", value: ev.title },
        { label: "Requested By", value: ev.organizer_name },
        { label: "Department", value: ev.department_name || "General" },
        { label: "Venue", value: ev.venue_name || "TBD" },
        { label: "Event Date", value: eventDateStr },
        { label: "Pending Stage", value: stageLabel },
      ],
    });
    sentCount += result.inAppCreated;
  }

  return { checked: pendingRes.rows.length, sent: sentCount };
}

async function runUpcomingEventReminders() {
  const ruleRes = await pool.query(
    `SELECT * FROM public.notification_rules WHERE rule_key = 'upcoming_event_reminder'`
  );
  const rule = ruleRes.rows[0];
  if (!rule || !rule.enabled) return { checked: 0, sent: 0, skipped: "rule_disabled" };

  const defaultLeadHours = Number(rule.threshold_hours || 24);

  // Only APPROVED events (never rejected or cancelled) starting within window
  const eventsRes = await pool.query(
    `SELECT e.*,
            TO_CHAR(e.event_date, 'YYYY-MM-DD') AS event_date_str,
            d.department_name,
            v.venue_name,
            org.full_name AS organizer_name,
            COALESCE(np.event_reminder_hours, $1) AS lead_hours
     FROM public.events e
     LEFT JOIN public.departments d ON e.department_id = d.department_id
     LEFT JOIN public.venues v ON e.venue_id = v.venue_id
     LEFT JOIN public.users org ON e.organizer_id = org.user_id
     LEFT JOIN public.notification_preferences np ON np.user_id = e.organizer_id
     WHERE e.status = 'approved'
       AND (e.event_date::timestamp + e.start_time) > CURRENT_TIMESTAMP`,
    [defaultLeadHours]
  );

  let sentCount = 0;
  const nowMs = Date.now();

  for (const ev of eventsRes.rows) {
    const dateIso = ev.event_date_str;
    const startDt = new Date(`${dateIso}T${String(ev.start_time).slice(0, 8)}`);
    const hoursUntil = (startDt.getTime() - nowMs) / 3600000;
    const leadHours = Number(ev.lead_hours || defaultLeadHours);

    if (hoursUntil <= 0 || hoursUntil > leadHours) continue;

    // Identify organizer + relevant department faculty/HOD participants
    const recipients = new Set([ev.organizer_id]);
    if (ev.requested_hod_id) recipients.add(ev.requested_hod_id);

    if (ev.participant_type === "faculty_only" || ev.participant_type === "all_students") {
      const deptUsers = await pool.query(
        `SELECT user_id FROM public.users WHERE department_id = $1 AND role IN ('Faculty', 'HOD', 'Coordinator')`,
        [ev.department_id]
      );
      deptUsers.rows.forEach((u) => recipients.add(u.user_id));
    }

    const result = await notifyUsers({
      recipientIds: [...recipients],
      title: `Upcoming Event Reminder: ${ev.title}`,
      message: `"${ev.title}" begins on ${dateIso} at ${String(ev.start_time).slice(0, 5)} in ${ev.venue_name || "the scheduled venue"}.`,
      category: "Events",
      prefCategory: "Reminders",
      notificationType: "Events",
      relatedEventId: ev.event_id,
      actionUrl: "/?nav=events",
      dedupKey: `event_reminder:${ev.event_id}:${dateIso}`,
      emailSubject: `Reminder: Upcoming Event "${ev.title}"`,
      emailTriggerStatus: "Upcoming Event",
      emailDetails: [
        { label: "Event Title", value: ev.title },
        { label: "Organizer", value: ev.organizer_name },
        { label: "Department", value: ev.department_name || "General" },
        { label: "Venue", value: ev.venue_name || "TBD" },
        { label: "Date", value: dateIso },
        { label: "Time", value: `${String(ev.start_time).slice(0, 5)} – ${String(ev.end_time).slice(0, 5)}` },
      ],
    });
    sentCount += result.inAppCreated;
  }

  return { checked: eventsRes.rows.length, sent: sentCount };
}

async function runAllReminders() {
  const pending = await runPendingApprovalReminders();
  const upcoming = await runUpcomingEventReminders();
  return { pending, upcoming };
}

module.exports = {
  getRules,
  updateRule,
  runPendingApprovalReminders,
  runUpcomingEventReminders,
  runAllReminders,
};
