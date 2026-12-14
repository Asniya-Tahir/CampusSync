const express = require("express");
const pool = require("../db/pool");
const { requireAuth, requireRole } = require("../middleware/auth");
const { isEmailConfigured } = require("../services/emailService");
const {
  getPreferences,
  getUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updatePreferences,
} = require("../services/notificationService");
const { getRules, runAllReminders, updateRule } = require("../services/reminderService");

const router = express.Router();

router.get("/notifications", requireAuth, async (req, res) => {
  try {
    const category = req.query.category || "All";
    const unreadOnly = req.query.unreadOnly === "true";
    const limit = req.query.limit || 50;
    const data = await getUserNotifications(req.user.user_id, {
      category,
      unreadOnly,
      limit,
    });
    res.json(data);
  } catch (err) {
    console.error("Failed to load notifications:", err.message);
    res.status(500).json({ message: "Failed to load notifications." });
  }
});

router.patch("/notifications/:id/read", requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: "Invalid notification ID." });
    }
    const updated = await markNotificationRead(req.user.user_id, id);
    if (!updated) {
      return res.status(404).json({ message: "Notification not found." });
    }
    res.json({ notification: updated });
  } catch (err) {
    console.error("Failed to mark notification read:", err.message);
    res.status(500).json({ message: "Failed to update notification." });
  }
});

router.post("/notifications/read-all", requireAuth, async (req, res) => {
  try {
    const count = await markAllNotificationsRead(req.user.user_id);
    res.json({ markedRead: count });
  } catch (err) {
    console.error("Failed to mark all notifications read:", err.message);
    res.status(500).json({ message: "Failed to mark all notifications as read." });
  }
});

router.get("/notifications/preferences", requireAuth, async (req, res) => {
  try {
    const prefs = await getPreferences(req.user.user_id);
    res.json({
      preferences: prefs,
      smtpConfigured: isEmailConfigured(),
    });
  } catch (err) {
    console.error("Failed to fetch notification preferences:", err.message);
    res.status(500).json({ message: "Failed to load notification preferences." });
  }
});

router.put("/notifications/preferences", requireAuth, async (req, res) => {
  try {
    const prefs = await updatePreferences(req.user.user_id, req.body || {});
    res.json({
      message: "Notification preferences saved.",
      preferences: prefs,
      smtpConfigured: isEmailConfigured(),
    });
  } catch (err) {
    console.error("Failed to update notification preferences:", err.message);
    res.status(500).json({ message: "Failed to save notification preferences." });
  }
});

router.get("/notifications/email-logs", requireAuth, async (req, res) => {
  try {
    const isAdmin = String(req.user.role).toLowerCase() === "admin";
    const result = isAdmin
      ? await pool.query(
          `SELECT l.*, u.full_name, u.role
           FROM public.email_delivery_logs l
           LEFT JOIN public.users u ON l.user_id = u.user_id
           ORDER BY l.created_at DESC
           LIMIT 50`
        )
      : await pool.query(
          `SELECT * FROM public.email_delivery_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
          [req.user.user_id]
        );
    res.json({ logs: result.rows, smtpConfigured: isEmailConfigured() });
  } catch (err) {
    console.error("Failed to fetch email logs:", err.message);
    res.status(500).json({ message: "Failed to load email logs." });
  }
});

router.get("/notification-rules", requireAuth, async (req, res) => {
  try {
    const rules = await getRules();
    res.json({ rules, smtpConfigured: isEmailConfigured() });
  } catch (err) {
    console.error("Failed to load notification rules:", err.message);
    res.status(500).json({ message: "Failed to load reminder rules." });
  }
});

router.put("/notification-rules/:ruleKey", requireAuth, requireRole("Admin"), async (req, res) => {
  try {
    const { threshold_hours, repeat_interval_hours, enabled } = req.body || {};
    const updated = await updateRule(
      req.params.ruleKey,
      {
        threshold_hours: threshold_hours !== undefined ? Number(threshold_hours) : null,
        repeat_interval_hours:
          repeat_interval_hours !== undefined ? Number(repeat_interval_hours) : null,
        enabled: typeof enabled === "boolean" ? enabled : null,
      },
      req.user.user_id
    );
    if (!updated) {
      return res.status(404).json({ message: "Reminder rule not found." });
    }
    res.json({ message: "Reminder rule updated.", rule: updated });
  } catch (err) {
    console.error("Failed to update reminder rule:", err.message);
    res.status(500).json({ message: "Failed to update reminder rule." });
  }
});

router.all("/reminders/run", async (req, res) => {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const headerSecret = req.headers["x-cron-secret"] || req.query.secret;
    const bearer = (req.headers.authorization || "").startsWith("Bearer ")
      ? req.headers.authorization.slice(7).trim()
      : "";
    const isCron = Boolean(cronSecret && (headerSecret === cronSecret || bearer === cronSecret));

    if (!isCron) {
      // Fall back to authenticated Admin/Coordinator/HOD
      const { loadUserFromToken } = require("../middleware/auth");
      const user = await loadUserFromToken(req);
      if (!user || !["Admin", "Coordinator", "HOD"].includes(user.role)) {
        return res.status(403).json({ message: "Admin authorization required to trigger reminders." });
      }
    }

    const summary = await runAllReminders();
    res.json({ message: "Reminder check completed.", summary });
  } catch (err) {
    console.error("Reminder execution error:", err.message);
    res.status(500).json({ message: "Failed to run reminder check." });
  }
});

module.exports = router;
