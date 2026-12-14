const pool = require("../db/pool");
const { isEmailConfigured, sendEmailNotification } = require("./emailService");

const CATEGORY_TO_PREF_KEY = {
  Approvals: "approvals",
  Events: "events",
  Venue: "venue",
  Meetings: "meetings",
  Setup: "setup",
  Reminders: "reminders",
  System: "system",
};

const VALID_CATEGORIES = new Set(["Approvals", "Venue", "Events", "Setup", "System"]);

function normalizeUiCategory(category, notificationType) {
  if (VALID_CATEGORIES.has(category)) return category;
  if (category === "Meetings" || category === "Reminders") return "Events";
  if (notificationType && VALID_CATEGORIES.has(notificationType)) return notificationType;
  return "System";
}

async function getPreferences(userId, client = pool) {
  await client.query(
    `INSERT INTO public.notification_preferences (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
  const res = await client.query(
    `SELECT * FROM public.notification_preferences WHERE user_id = $1`,
    [userId]
  );
  return res.rows[0];
}

async function updatePreferences(userId, patch) {
  await getPreferences(userId);
  const boolFields = [
    "in_app_approvals",
    "email_approvals",
    "in_app_events",
    "email_events",
    "in_app_venue",
    "email_venue",
    "in_app_meetings",
    "email_meetings",
    "in_app_setup",
    "email_setup",
    "in_app_reminders",
    "email_reminders",
    "in_app_system",
    "email_system",
  ];

  const updates = [];
  const values = [];
  let idx = 1;

  for (const field of boolFields) {
    if (typeof patch[field] === "boolean") {
      updates.push(`${field} = $${idx++}`);
      values.push(patch[field]);
    }
  }

  for (const numField of ["pending_reminder_hours", "event_reminder_hours"]) {
    if (patch[numField] !== undefined) {
      const val = Number(patch[numField]);
      if (Number.isInteger(val) && val >= 1 && val <= 168) {
        updates.push(`${numField} = $${idx++}`);
        values.push(val);
      }
    }
  }

  if (updates.length === 0) {
    return getPreferences(userId);
  }

  updates.push(`updated_at = CURRENT_TIMESTAMP`);
  values.push(userId);

  const res = await pool.query(
    `UPDATE public.notification_preferences
     SET ${updates.join(", ")}
     WHERE user_id = $${idx}
     RETURNING *`,
    values
  );
  return res.rows[0];
}

function isChannelEnabled(prefs, prefCategoryKey, channel, isEssential = false) {
  // Essential workflow assignments (e.g. an assigned HOD approval or assigned setup task)
  // always ensure in-app awareness unless strictly optional; optional preferences always govern delivery.
  const key = CATEGORY_TO_PREF_KEY[prefCategoryKey] || "system";
  const column = `${channel}_${key}`;
  if (channel === "in_app" && isEssential) {
    return prefs?.[column] !== false;
  }
  return Boolean(prefs?.[column]);
}

async function notifyUsers({
  recipientIds = [],
  title,
  message,
  category = "System",
  prefCategory,
  notificationType,
  relatedBookingId = null,
  relatedEventId = null,
  relatedMeetingId = null,
  relatedSetupId = null,
  actionUrl = "/?nav=notifications",
  metadata = {},
  dedupKey = null,
  essential = false,
  emailSubject = null,
  emailTriggerStatus = null,
  emailDetails = [],
  emailActionLabel = "Open CampusSync",
  emailExtraActions = [],
}) {
  const uniqueIds = [...new Set(recipientIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
  if (uniqueIds.length === 0) return { inAppCreated: 0, emails: [] };

  const uiCategory = normalizeUiCategory(category, notificationType);
  const prefKey = prefCategory || category || uiCategory;
  const typeLabel = notificationType || uiCategory;

  const usersRes = await pool.query(
    `SELECT user_id, full_name, email, role FROM public.users WHERE user_id = ANY($1::int[])`,
    [uniqueIds]
  );

  let inAppCreated = 0;
  const emailResults = [];

  for (const recipient of usersRes.rows) {
    const prefs = await getPreferences(recipient.user_id);

    // 1. In-App Notification Channel
    const allowInApp = isChannelEnabled(prefs, prefKey, "in_app", essential);
    if (allowInApp) {
      const insertRes = await pool.query(
        `INSERT INTO public.notifications
           (user_id, title, message, notification_type, category, related_booking_id, related_event_id, related_meeting_id, related_setup_id, action_url, metadata, dedup_key, is_read, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, false, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING
         RETURNING notification_id`,
        [
          recipient.user_id,
          title,
          message,
          typeLabel,
          uiCategory,
          relatedBookingId,
          relatedEventId,
          relatedMeetingId,
          relatedSetupId,
          actionUrl,
          JSON.stringify(metadata || {}),
          dedupKey,
        ]
      );
      if (insertRes.rowCount > 0) inAppCreated += 1;
    }

    // 2. Email Notification Channel (independent of in-app!)
    const allowEmail = isChannelEnabled(prefs, prefKey, "email", false);
    const emailDedup = dedupKey ? `email:${dedupKey}` : null;

    console.log(
      `[Notify] recipient=${recipient.user_id} (${recipient.email}, ${recipient.role}) category=${uiCategory} inApp=${allowInApp} emailPref=${allowEmail}`
    );

    if (emailDedup) {
      const existingEmail = await pool.query(
        `SELECT log_id FROM public.email_delivery_logs WHERE user_id = $1 AND dedup_key = $2`,
        [recipient.user_id, emailDedup]
      );
      if (existingEmail.rows.length > 0) {
        console.log(`[Email] Skipped duplicate for user=${recipient.user_id} dedup=${emailDedup}`);
        emailResults.push({ userId: recipient.user_id, status: "skipped_duplicate" });
        continue;
      }
    }

    const subj = emailSubject || title;
    if (!allowEmail) {
      console.log(`[Email] Skipped by user preference -> user=${recipient.user_id} (${recipient.email}) category=${prefKey}`);
      await pool.query(
        `INSERT INTO public.email_delivery_logs (user_id, recipient_email, subject, category, status, dedup_key)
         VALUES ($1, $2, $3, $4, 'skipped_preference', $5)
         ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
        [recipient.user_id, recipient.email, subj, uiCategory, emailDedup]
      );
      emailResults.push({ userId: recipient.user_id, status: "skipped_preference" });
      continue;
    }

    // Send email asynchronously/safely so SMTP issues never fail workflow or in-app creation
    const delivery = await sendEmailNotification({
      to: recipient.email,
      recipientName: recipient.full_name,
      subject: subj,
      category: uiCategory,
      triggerStatus: emailTriggerStatus,
      description: message,
      details: emailDetails,
      actionUrl,
      actionLabel: emailActionLabel,
      extraActions: emailExtraActions,
    });

    await pool.query(
      `INSERT INTO public.email_delivery_logs (user_id, recipient_email, subject, category, status, error_message, dedup_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
      [
        recipient.user_id,
        recipient.email,
        subj,
        uiCategory,
        delivery.status,
        delivery.error || null,
        emailDedup,
      ]
    );
    emailResults.push({ userId: recipient.user_id, email: recipient.email, ...delivery });
  }

  return {
    inAppCreated,
    emails: emailResults,
    smtpConfigured: isEmailConfigured(),
  };
}

async function getUserNotifications(userId, { category = "All", unreadOnly = false, limit = 50 } = {}) {
  const params = [userId];
  let where = `WHERE n.user_id = $1`;
  let idx = 2;

  if (category && category !== "All") {
    where += ` AND n.category = $${idx++}`;
    params.push(category);
  }
  if (unreadOnly) {
    where += ` AND n.is_read = false`;
  }
  params.push(Math.min(Math.max(Number(limit) || 50, 1), 200));

  const listRes = await pool.query(
    `SELECT n.*
     FROM public.notifications n
     ${where}
     ORDER BY n.created_at DESC, n.notification_id DESC
     LIMIT $${idx}`,
    params
  );

  const countRes = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE is_read = false)::int AS unread
     FROM public.notifications
     WHERE user_id = $1`,
    [userId]
  );

  return {
    notifications: listRes.rows,
    total: countRes.rows[0]?.total || 0,
    unread: countRes.rows[0]?.unread || 0,
  };
}

async function markNotificationRead(userId, notificationId) {
  const res = await pool.query(
    `UPDATE public.notifications
     SET is_read = true, read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
     WHERE notification_id = $1 AND user_id = $2
     RETURNING *`,
    [notificationId, userId]
  );
  return res.rows[0] || null;
}

async function markAllNotificationsRead(userId) {
  const res = await pool.query(
    `UPDATE public.notifications
     SET is_read = true, read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
     WHERE user_id = $1 AND is_read = false
     RETURNING notification_id`,
    [userId]
  );
  return res.rowCount;
}

async function getUserIdsByRole(role, departmentId = null) {
  if (departmentId) {
    const deptMatch = await pool.query(
      `SELECT user_id FROM public.users WHERE LOWER(role) = LOWER($1) AND department_id = $2`,
      [role, departmentId]
    );
    if (deptMatch.rows.length > 0) return deptMatch.rows.map((r) => r.user_id);
  }
  const allMatch = await pool.query(
    `SELECT user_id FROM public.users WHERE LOWER(role) = LOWER($1)`,
    [role]
  );
  return allMatch.rows.map((r) => r.user_id);
}

module.exports = {
  getPreferences,
  updatePreferences,
  notifyUsers,
  getUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getUserIdsByRole,
};
