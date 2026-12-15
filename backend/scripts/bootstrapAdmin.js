const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env.local") });
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const bcrypt = require("bcryptjs");
const pool = require("../db/pool");
const { ensureSchema } = require("../db/migrate");
const { getPreferences, notifyUsers } = require("../services/notificationService");

/**
 * Safe, idempotent one-time CLI utility to establish the first real Admin account.
 * Usage:
 *   node scripts/bootstrapAdmin.js <email> [fullName]
 * Note: For an existing account, promotes role -> Admin without altering its password hash.
 */
async function run() {
  const email = (process.argv[2] || process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  if (!email) {
    console.error("Usage: node scripts/bootstrapAdmin.js <primary-admin-email>");
    process.exit(1);
  }

  await ensureSchema();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const lockRes = await client.query(
      `SELECT setting_value FROM public.system_settings WHERE setting_key = 'primary_admin_bootstrapped' FOR UPDATE`
    );
    if (lockRes.rows[0]?.setting_value === "true") {
      await client.query("ROLLBACK");
      console.log("Primary Admin bootstrap is already locked.");
      return;
    }

    const existingRealAdmins = await client.query(
      `SELECT user_id, email FROM public.users
       WHERE LOWER(role) = 'admin' AND is_demo = false AND COALESCE(is_active, true) = true AND LOWER(email) <> 'admin@test.com'
       LIMIT 1`
    );
    if (existingRealAdmins.rows.length > 0) {
      await client.query(
        `INSERT INTO public.system_settings (setting_key, setting_value)
         VALUES ('primary_admin_bootstrapped', 'true')
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = 'true', updated_at = CURRENT_TIMESTAMP`
      );
      await client.query("COMMIT");
      console.log("Verified existing non-demo Admin:", existingRealAdmins.rows[0].email);
      return;
    }

    const userRes = await client.query(
      `SELECT user_id, full_name, email, role, department_id, is_demo
       FROM public.users
       WHERE LOWER(email) = $1`,
      [email]
    );

    let adminUser;
    if (userRes.rows.length > 0) {
      const existing = userRes.rows[0];
      if (existing.is_demo) {
        await client.query("ROLLBACK");
        console.error("Refusing to promote a demo account as primary Admin.");
        process.exit(1);
      }

      const upd = await client.query(
        `UPDATE public.users
         SET role = 'Admin', is_active = true
         WHERE user_id = $1
         RETURNING user_id, full_name, email, role, department_id, is_active`,
        [existing.user_id]
      );
      adminUser = upd.rows[0];

      await client.query(
        `INSERT INTO public.role_audit_logs
          (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
         VALUES ($1, $1, $2, 'Admin', $3, $3)`,
        [existing.user_id, existing.role, existing.department_id]
      );
      console.log(
        `Promoted existing account ${adminUser.email} (${existing.role} -> Admin, password hash preserved).`
      );
    } else {
      const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
      const fullName = (process.argv[3] || process.env.BOOTSTRAP_ADMIN_NAME || "CampusSync Admin").trim();
      if (!password || password.length < 8) {
        await client.query("ROLLBACK");
        console.error(
          "Account not found. Set BOOTSTRAP_ADMIN_PASSWORD (min 8 chars) in shell to create new primary Admin."
        );
        process.exit(1);
      }
      const passwordHash = await bcrypt.hash(password, 12);
      const ins = await client.query(
        `INSERT INTO public.users
          (full_name, email, password_hash, role, department_id, is_demo, is_active, created_at)
         VALUES ($1, $2, $3, 'Admin', NULL, false, true, CURRENT_TIMESTAMP)
         RETURNING user_id, full_name, email, role, department_id, is_active`,
        [fullName, email, passwordHash]
      );
      adminUser = ins.rows[0];
      await client.query(
        `INSERT INTO public.role_audit_logs
          (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
         VALUES ($1, $1, 'Bootstrap', 'Admin', NULL, NULL)`,
        [adminUser.user_id]
      );
      console.log(`Created new primary Admin account: ${adminUser.email}`);
    }

    await client.query(
      `INSERT INTO public.system_settings (setting_key, setting_value)
       VALUES ('primary_admin_bootstrapped', 'true')
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = 'true', updated_at = CURRENT_TIMESTAMP`
    );
    await client.query("COMMIT");

    await getPreferences(adminUser.user_id);
    await notifyUsers({
      recipientIds: [adminUser.user_id],
      title: "Primary Admin Access Established",
      message: "Your CampusSync account is now configured as Primary Administrator. You can access the Admin Dashboard and User Management.",
      category: "System",
      notificationType: "System",
      actionUrl: "/?nav=users",
      dedupKey: `primary-admin-bootstrap:${adminUser.user_id}`,
      emailSubject: "CampusSync Primary Administrator Ready",
      emailTriggerStatus: "Admin Established",
      emailDetails: [
        { label: "Account", value: adminUser.email },
        { label: "Role", value: "Admin" },
      ],
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Bootstrap error:", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
