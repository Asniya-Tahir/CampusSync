const crypto = require("crypto");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../.env.local") });
dotenv.config({ path: path.resolve(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const pool = require("./db/pool");
const { ensureSchema } = require("./db/migrate");
const { requireAuth, requireRole } = require("./middleware/auth");
const { isEmailConfigured } = require("./services/emailService");
const { getPreferences, notifyUsers } = require("./services/notificationService");
const { runAllReminders } = require("./services/reminderService");

const notificationRoutes = require("./routes/notifications");
const eventRoutes = require("./routes/events");
const meetingRoutes = require("./routes/meetings");
const setupRoutes = require("./routes/setup");
const passwordResetRoutes = require("./routes/passwordReset");

const app = express();
app.set("trust proxy", 1);

const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean)
  : true;

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "x-cron-secret"],
  })
);
app.use(express.json());

// Ensure database schema & sequences are ready before handling API routes
app.use(async (req, res, next) => {
  try {
    await ensureSchema();
    next();
  } catch (err) {
    console.error("Schema initialization failed:", err.message);
    res.status(500).json({ message: "Database initialization failed." });
  }
});

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

app.get("/", (req, res) => {
  res.json({
    message: "CampusSync API is running!",
    smtpConfigured: isEmailConfigured(),
  });
});

app.get("/api/db-check", async (req, res) => {
  try {
    const result = await pool.query("SELECT current_database() AS database");
    res.json({
      message: "Database connected successfully!",
      database: result.rows[0].database,
      smtpConfigured: isEmailConfigured(),
    });
  } catch (error) {
    console.error("Database connection failed:", error.message);
    res.status(500).json({
      message: "Database connection failed. Check your configuration.",
    });
  }
});

app.get("/api/departments", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT department_id, department_name FROM public.departments ORDER BY department_id"
    );
    res.json(result.rows);
  } catch (error) {
    console.error("Failed to fetch departments:", error.message);
    res.status(500).json({ message: "Failed to fetch departments" });
  }
});

app.get("/api/venues", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        v.venue_id,
        v.venue_name,
        v.venue_type,
        v.location,
        v.capacity,
        v.buffer_minutes,
        v.is_available,
        d.department_name
      FROM public.venues v
      LEFT JOIN public.departments d ON v.department_id = d.department_id
      ORDER BY v.venue_id
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Failed to fetch venues:", error.message);
    res.status(500).json({ message: "Failed to fetch venues" });
  }
});

const ALL_ROLES = ["Faculty", "Coordinator", "HOD", "Admin", "Maintenance"];

async function resolveOptionalDepartmentId(department_id) {
  if (department_id === undefined || department_id === null || department_id === "") {
    return { departmentId: null };
  }
  const departmentId = Number(department_id);
  if (!Number.isInteger(departmentId) || departmentId <= 0) {
    return { error: "Invalid department." };
  }
  const department = await pool.query(
    "SELECT department_id FROM public.departments WHERE department_id = $1",
    [departmentId]
  );
  if (department.rows.length === 0) {
    return { error: "Selected department does not exist." };
  }
  return { departmentId };
}

app.post("/api/auth/register", async (req, res) => {
  try {
    const { full_name, email, password, confirm_password, role, department_id } = req.body || {};

    if (!full_name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({
        message: "Name, email, and password are required.",
      });
    }
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({
        message: "Authentication is not configured on the server.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Please enter a valid email address (e.g., name@domain.edu).",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must be at least 8 characters.",
      });
    }
    if (confirm_password !== undefined && password !== confirm_password) {
      return res.status(400).json({
        message: "Password and Confirm Password must match.",
      });
    }

    if (role !== undefined && role !== null && role !== "" && role !== "Faculty") {
      return res.status(403).json({
        message:
          "Privileged roles cannot be self-assigned during registration. New accounts start as Faculty; an administrator can update your role later.",
      });
    }
    const assignedRole = "Faculty";

    const existingUser = await pool.query(
      "SELECT user_id FROM public.users WHERE LOWER(email) = $1",
      [normalizedEmail]
    );
    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    const deptResult = await resolveOptionalDepartmentId(department_id);
    if (deptResult.error) {
      return res.status(400).json({ message: deptResult.error });
    }
    const departmentId = deptResult.departmentId;

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO public.users
        (full_name, email, password_hash, role, department_id, is_demo, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, false, true, CURRENT_TIMESTAMP)
       RETURNING user_id, full_name, email, role, department_id, is_demo, is_active, COALESCE(token_version, 1) AS token_version`,
      [full_name.trim(), normalizedEmail, passwordHash, assignedRole, departmentId]
    );
    const { token_version, ...user } = result.rows[0];

    await getPreferences(user.user_id);
    await notifyUsers({
      recipientIds: [user.user_id],
      title: `Welcome to CampusSync, ${user.full_name}`,
      message: `Your ${user.role} workspace is active. Configure your in-app and email alerts anytime in Settings.`,
      category: "System",
      notificationType: "System",
      actionUrl: "/?nav=settings",
      dedupKey: `welcome:${user.user_id}`,
      emailSubject: "Welcome to CampusSync",
      emailTriggerStatus: "Account Created",
      emailDetails: [
        { label: "Account Name", value: user.full_name },
        { label: "Email", value: user.email },
        { label: "Role", value: user.role },
      ],
    });

    const token = jwt.sign(
      { userId: user.user_id, role: user.role, tokenVersion: Number(token_version || 1) },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.status(201).json({
      message: "Registration successful.",
      token,
      user,
    });
  } catch (error) {
    console.error("Registration error:", error.message);
    if (error.code === "23505") {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }
    return res.status(500).json({
      message: "Registration failed. Please try again.",
    });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email?.trim() || !password) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    const result = await pool.query(
      `SELECT u.user_id, u.full_name, u.email, u.password_hash, u.role, u.department_id, u.is_demo,
              COALESCE(u.is_active, true) AS is_active,
              COALESCE(u.token_version, 1) AS token_version,
              d.department_name
       FROM public.users u
       LEFT JOIN public.departments d ON u.department_id = d.department_id
       WHERE LOWER(u.email) = $1`,
      [email.trim().toLowerCase()]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const dbUser = result.rows[0];
    if (dbUser.is_active === false) {
      return res.status(403).json({
        message: "This account has been deactivated. Contact an administrator.",
      });
    }
    const passwordMatches = await bcrypt.compare(password, dbUser.password_hash);
    if (!passwordMatches) {
      return res.status(401).json({ message: "Invalid email or password." });
    }
    if (!process.env.JWT_SECRET) {
      return res.status(500).json({ message: "Authentication is not configured on the server." });
    }

    const token = jwt.sign(
      { userId: dbUser.user_id, role: dbUser.role, tokenVersion: Number(dbUser.token_version || 1) },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    const { password_hash, token_version, ...user } = dbUser;

    return res.json({
      message: "Login successful.",
      token,
      user,
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({ message: "Login failed. Please try again." });
  }
});

app.post("/api/auth/bootstrap-admin", async (req, res) => {
  const configuredSecret = (process.env.ADMIN_BOOTSTRAP_SECRET || "").trim();
  if (!configuredSecret) {
    return res.status(503).json({
      message: "One-time Admin bootstrap is not enabled on this server.",
    });
  }

  const providedSecret = String(
    req.headers["x-bootstrap-secret"] || req.body?.bootstrap_secret || ""
  ).trim();
  const a = Buffer.from(providedSecret);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ message: "Invalid bootstrap authorization." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lockRes = await client.query(
      `SELECT setting_value FROM public.system_settings WHERE setting_key = 'primary_admin_bootstrapped' FOR UPDATE`
    );
    if (lockRes.rows[0]?.setting_value === "true") {
      await client.query("ROLLBACK");
      return res.status(403).json({
        message: "Primary Admin bootstrap is already completed and locked.",
      });
    }

    const existingRealAdmins = await client.query(
      `SELECT user_id FROM public.users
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
      return res.status(409).json({
        message: "An active non-demo Administrator already exists. Bootstrap locked.",
      });
    }

    const { email, full_name, password, department_id } = req.body || {};
    const normalizedEmail = String(email || "").trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: "Valid primary Admin email is required." });
    }

    const deptResult = await resolveOptionalDepartmentId(department_id);
    if (deptResult.error) {
      await client.query("ROLLBACK");
      return res.status(400).json({ message: deptResult.error });
    }

    const existingUser = await client.query(
      `SELECT user_id, full_name, email, role, department_id FROM public.users WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    let adminUser;
    if (existingUser.rows.length > 0) {
      const target = existingUser.rows[0];
      const updated = await client.query(
        `UPDATE public.users
         SET role = 'Admin',
             is_active = true,
             department_id = COALESCE($1, department_id)
         WHERE user_id = $2
         RETURNING user_id, full_name, email, role, department_id, is_demo, is_active`,
        [deptResult.departmentId, target.user_id]
      );
      adminUser = updated.rows[0];
      await client.query(
        `INSERT INTO public.role_audit_logs
          (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
         VALUES ($1, $1, $2, 'Admin', $3, $4)`,
        [target.user_id, target.role, target.department_id, adminUser.department_id]
      );
    } else {
      if (!full_name?.trim() || !password || password.length < 8) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "Full name and password (minimum 8 characters) are required to create a new Admin.",
        });
      }
      const passwordHash = await bcrypt.hash(password, 12);
      const inserted = await client.query(
        `INSERT INTO public.users
          (full_name, email, password_hash, role, department_id, is_demo, is_active, created_at)
         VALUES ($1, $2, $3, 'Admin', $4, false, true, CURRENT_TIMESTAMP)
         RETURNING user_id, full_name, email, role, department_id, is_demo, is_active`,
        [full_name.trim(), normalizedEmail, passwordHash, deptResult.departmentId]
      );
      adminUser = inserted.rows[0];
      await client.query(
        `INSERT INTO public.role_audit_logs
          (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
         VALUES ($1, $1, 'Bootstrap', 'Admin', NULL, $2)`,
        [adminUser.user_id, deptResult.departmentId]
      );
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
      message: "Your CampusSync account is configured as Primary Administrator. You can now manage users and roles in User Management.",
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

    return res.json({
      message: `Primary Admin established for ${adminUser.email}.`,
      user: adminUser,
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Admin bootstrap failed:", err.message);
    return res.status(500).json({ message: "Admin bootstrap failed." });
  } finally {
    client.release();
  }
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.get("/api/faculty", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        u.user_id,
        u.full_name,
        u.email,
        u.role,
        u.department_id,
        d.department_name
      FROM public.users u
      LEFT JOIN public.departments d ON u.department_id = d.department_id
      WHERE u.role = 'Faculty' AND COALESCE(u.is_active, true) = true
      ORDER BY u.full_name
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Failed to fetch faculty:", error.message);
    res.status(500).json({ message: "Failed to fetch faculty members" });
  }
});

app.get("/api/hods", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        u.user_id,
        u.full_name,
        u.email,
        u.department_id,
        d.department_name
      FROM public.users u
      LEFT JOIN public.departments d ON u.department_id = d.department_id
      WHERE LOWER(u.role) = 'hod' AND COALESCE(u.is_active, true) = true
      ORDER BY u.full_name
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Failed to fetch HODs:", error.message);
    res.status(500).json({ message: "Failed to fetch HOD list" });
  }
});

app.get("/api/maintenance-staff", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        u.user_id,
        u.full_name,
        u.email,
        u.department_id,
        d.department_name
      FROM public.users u
      LEFT JOIN public.departments d ON u.department_id = d.department_id
      WHERE LOWER(u.role) = 'maintenance' AND COALESCE(u.is_active, true) = true
      ORDER BY u.full_name
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Failed to fetch maintenance staff:", error.message);
    res.status(500).json({ message: "Failed to fetch maintenance staff" });
  }
});

app.get(
  "/api/users",
  requireAuth,
  requireRole("Admin", "Coordinator", "HOD"),
  async (req, res) => {
    try {
      const isDeptScopedHod = String(req.user.role) === "HOD" && req.user.department_id;
      const result = isDeptScopedHod
        ? await pool.query(
            `SELECT
              u.user_id,
              u.full_name,
              u.email,
              u.role,
              u.department_id,
              u.is_demo,
              COALESCE(u.is_active, true) AS is_active,
              d.department_name,
              u.created_at
            FROM public.users u
            LEFT JOIN public.departments d ON u.department_id = d.department_id
            WHERE u.department_id = $1
            ORDER BY u.role, u.full_name`,
            [req.user.department_id]
          )
        : await pool.query(`
            SELECT
              u.user_id,
              u.full_name,
              u.email,
              u.role,
              u.department_id,
              u.is_demo,
              COALESCE(u.is_active, true) AS is_active,
              d.department_name,
              u.created_at
            FROM public.users u
            LEFT JOIN public.departments d ON u.department_id = d.department_id
            ORDER BY u.role, u.full_name
          `);
      res.json(result.rows);
    } catch (error) {
      console.error("Failed to fetch users:", error.message);
      res.status(500).json({ message: "Failed to fetch user directory" });
    }
  }
);

app.post(
  "/api/users",
  requireAuth,
  requireRole("Admin"),
  async (req, res) => {
    try {
      const { full_name, email, password, confirm_password, role = "Faculty", department_id } = req.body || {};

      if (!full_name?.trim() || !email?.trim() || !password) {
        return res.status(400).json({
          message: "Full name, email, and initial password are required.",
        });
      }

      const normalizedEmail = email.trim().toLowerCase();
      if (!EMAIL_REGEX.test(normalizedEmail)) {
        return res.status(400).json({
          message: "Please enter a valid email address.",
        });
      }

      if (password.length < 8) {
        return res.status(400).json({
          message: "Password must be at least 8 characters.",
        });
      }
      if (confirm_password !== undefined && password !== confirm_password) {
        return res.status(400).json({
          message: "Password and Confirm Password must match.",
        });
      }

      if (!ALL_ROLES.includes(role)) {
        return res.status(400).json({
          message: "Invalid role. Choose Faculty, Coordinator, HOD, Admin, or Maintenance.",
        });
      }

      const existing = await pool.query(
        "SELECT user_id FROM public.users WHERE LOWER(email) = $1",
        [normalizedEmail]
      );
      if (existing.rows.length > 0) {
        return res.status(409).json({
          message: "An account with this email already exists.",
        });
      }

      const deptResult = await resolveOptionalDepartmentId(department_id);
      if (deptResult.error) {
        return res.status(400).json({ message: deptResult.error });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const inserted = await pool.query(
        `INSERT INTO public.users
          (full_name, email, password_hash, role, department_id, is_demo, is_active, created_at)
         VALUES ($1, $2, $3, $4, $5, false, true, CURRENT_TIMESTAMP)
         RETURNING user_id, full_name, email, role, department_id, is_demo, is_active, created_at`,
        [full_name.trim(), normalizedEmail, passwordHash, role, deptResult.departmentId]
      );
      const createdUser = inserted.rows[0];
      const deptNameRes = deptResult.departmentId
        ? await pool.query("SELECT department_name FROM public.departments WHERE department_id = $1", [deptResult.departmentId])
        : { rows: [] };
      createdUser.department_name = deptNameRes.rows[0]?.department_name || null;

      await pool.query(
        `INSERT INTO public.role_audit_logs
          (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
         VALUES ($1, $2, 'None', $3, NULL, $4)`,
        [createdUser.user_id, req.user.user_id, role, deptResult.departmentId]
      );

      await getPreferences(createdUser.user_id);
      await notifyUsers({
        recipientIds: [createdUser.user_id],
        title: `Your CampusSync ${createdUser.role} account is ready`,
        message: `An administrator created your ${createdUser.role} account. Sign in with your college email to access your workspace.`,
        category: "System",
        notificationType: "System",
        actionUrl: "/?nav=settings",
        dedupKey: `admin-created:${createdUser.user_id}`,
        emailSubject: `CampusSync ${createdUser.role} Account Created`,
        emailTriggerStatus: "Account Provisioned",
        emailDetails: [
          { label: "Account Name", value: createdUser.full_name },
          { label: "Email", value: createdUser.email },
          { label: "Assigned Role", value: createdUser.role },
          { label: "Provisioned By", value: req.user.full_name },
        ],
      });

      return res.status(201).json({
        message: `Created ${createdUser.role} account for ${createdUser.full_name}.`,
        user: createdUser,
      });
    } catch (error) {
      console.error("Failed to create user:", error.message);
      if (error.code === "23505") {
        return res.status(409).json({ message: "An account with this email already exists." });
      }
      return res.status(500).json({ message: "Failed to create user account." });
    }
  }
);

app.patch(
  "/api/users/:id/role",
  requireAuth,
  requireRole("Admin"),
  async (req, res) => {
    try {
      const targetUserId = Number(req.params.id);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        return res.status(400).json({ message: "Invalid user ID." });
      }

      const { role, department_id, reason } = req.body || {};
      if (!ALL_ROLES.includes(role)) {
        return res.status(400).json({
          message: "Invalid role. Choose Faculty, Coordinator, HOD, Admin, or Maintenance.",
        });
      }

      const existing = await pool.query(
        "SELECT user_id, full_name, email, role, department_id, is_demo FROM public.users WHERE user_id = $1",
        [targetUserId]
      );
      if (existing.rows.length === 0) {
        return res.status(404).json({ message: "User not found." });
      }
      const targetUser = existing.rows[0];

      if (targetUser.user_id === req.user.user_id && role !== "Admin") {
        return res.status(400).json({
          message: "Administrators cannot remove their own Admin role.",
        });
      }

      let nextDepartmentId = targetUser.department_id;
      if (department_id !== undefined) {
        const deptResult = await resolveOptionalDepartmentId(department_id);
        if (deptResult.error) {
          return res.status(400).json({ message: deptResult.error });
        }
        nextDepartmentId = deptResult.departmentId;
      }

      const updated = await pool.query(
        `UPDATE public.users
         SET role = $1, department_id = $2
         WHERE user_id = $3
         RETURNING user_id, full_name, email, role, department_id, is_demo, COALESCE(is_active, true) AS is_active, created_at`,
        [role, nextDepartmentId, targetUserId]
      );
      const updatedUser = updated.rows[0];

      const deptNameRes = nextDepartmentId
        ? await pool.query("SELECT department_name FROM public.departments WHERE department_id = $1", [nextDepartmentId])
        : { rows: [] };
      updatedUser.department_name = deptNameRes.rows[0]?.department_name || null;

      await pool.query(
        `INSERT INTO public.role_audit_logs
          (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          targetUserId,
          req.user.user_id,
          targetUser.role,
          role,
          targetUser.department_id,
          nextDepartmentId,
        ]
      );

      if (targetUser.role !== role) {
        await notifyUsers({
          recipientIds: [targetUserId],
          title: `Your role was updated to ${role}`,
          message: `${req.user.full_name} updated your CampusSync role from ${targetUser.role} to ${role}.`,
          category: "System",
          notificationType: "System",
          actionUrl: "/?nav=settings",
          dedupKey: `role-change:${targetUserId}:${targetUser.role}:${role}:${Date.now()}`,
          emailSubject: `CampusSync Role Updated to ${role}`,
          emailTriggerStatus: "Role Updated",
          emailDetails: [
            { label: "Previous Role", value: targetUser.role },
            { label: "New Role", value: role },
            { label: "Department", value: updatedUser.department_name || "Institution-wide" },
            { label: "Updated By", value: req.user.full_name },
          ],
        });
      }

      return res.json({
        message: `Updated ${updatedUser.full_name} to ${role}.`,
        user: updatedUser,
      });
    } catch (error) {
      console.error("Failed to update user role:", error.message);
      return res.status(500).json({ message: "Failed to update user role." });
    }
  }
);

app.patch(
  "/api/users/:id",
  requireAuth,
  requireRole("Admin"),
  async (req, res) => {
    try {
      const targetUserId = Number(req.params.id);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        return res.status(400).json({ message: "Invalid user ID." });
      }

      const existingRes = await pool.query(
        `SELECT user_id, full_name, email, role, department_id, is_demo, COALESCE(is_active, true) AS is_active
         FROM public.users WHERE user_id = $1`,
        [targetUserId]
      );
      if (existingRes.rows.length === 0) {
        return res.status(404).json({ message: "User not found." });
      }
      const target = existingRes.rows[0];

      const { full_name, role, department_id, is_active } = req.body || {};
      const nextName = full_name !== undefined ? String(full_name).trim() : target.full_name;
      if (!nextName) {
        return res.status(400).json({ message: "Full name cannot be empty." });
      }

      const nextRole = role !== undefined ? role : target.role;
      if (!ALL_ROLES.includes(nextRole)) {
        return res.status(400).json({
          message: "Invalid role. Choose Faculty, Coordinator, HOD, Admin, or Maintenance.",
        });
      }

      const nextActive = is_active !== undefined ? Boolean(is_active) : target.is_active;

      if (target.user_id === req.user.user_id && (nextRole !== "Admin" || nextActive === false)) {
        return res.status(400).json({
          message: "Administrators cannot remove their own Admin role or deactivate their own account.",
        });
      }

      if (target.role === "Admin" && target.is_active && (nextRole !== "Admin" || !nextActive)) {
        const otherAdmins = await pool.query(
          `SELECT COUNT(*)::int AS cnt FROM public.users
           WHERE LOWER(role) = 'admin' AND COALESCE(is_active, true) = true AND is_demo = false AND user_id <> $1`,
          [targetUserId]
        );
        if ((otherAdmins.rows[0]?.cnt || 0) === 0) {
          return res.status(400).json({
            message: "Cannot remove or deactivate the last active non-demo Administrator.",
          });
        }
      }

      let nextDepartmentId = target.department_id;
      if (department_id !== undefined) {
        const deptResult = await resolveOptionalDepartmentId(department_id);
        if (deptResult.error) {
          return res.status(400).json({ message: deptResult.error });
        }
        nextDepartmentId = deptResult.departmentId;
      }

      const updated = await pool.query(
        `UPDATE public.users
         SET full_name = $1, role = $2, department_id = $3, is_active = $4
         WHERE user_id = $5
         RETURNING user_id, full_name, email, role, department_id, is_demo, COALESCE(is_active, true) AS is_active, created_at`,
        [nextName, nextRole, nextDepartmentId, nextActive, targetUserId]
      );
      const updatedUser = updated.rows[0];
      const deptNameRes = nextDepartmentId
        ? await pool.query("SELECT department_name FROM public.departments WHERE department_id = $1", [nextDepartmentId])
        : { rows: [] };
      updatedUser.department_name = deptNameRes.rows[0]?.department_name || null;

      if (target.role !== nextRole || target.department_id !== nextDepartmentId) {
        await pool.query(
          `INSERT INTO public.role_audit_logs
            (target_user_id, changed_by, previous_role, new_role, previous_department_id, new_department_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [targetUserId, req.user.user_id, target.role, nextRole, target.department_id, nextDepartmentId]
        );
      }

      if (target.role !== nextRole) {
        await notifyUsers({
          recipientIds: [targetUserId],
          title: `Your role was updated to ${nextRole}`,
          message: `${req.user.full_name} updated your CampusSync role from ${target.role} to ${nextRole}.`,
          category: "System",
          notificationType: "System",
          actionUrl: "/?nav=settings",
          dedupKey: `role-change:${targetUserId}:${target.role}:${nextRole}:${Date.now()}`,
          emailSubject: `CampusSync Role Updated to ${nextRole}`,
          emailTriggerStatus: "Role Updated",
          emailDetails: [
            { label: "Previous Role", value: target.role },
            { label: "New Role", value: nextRole },
            { label: "Department", value: updatedUser.department_name || "Institution-wide" },
            { label: "Updated By", value: req.user.full_name },
          ],
        });
      }

      return res.json({
        message: `Updated account for ${updatedUser.full_name}.`,
        user: updatedUser,
      });
    } catch (error) {
      console.error("Failed to update user:", error.message);
      return res.status(500).json({ message: "Failed to update user account." });
    }
  }
);

app.use("/api", notificationRoutes);
app.use("/api", eventRoutes);
app.use("/api", meetingRoutes);
app.use("/api", setupRoutes);
app.use("/api", passwordResetRoutes);

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  ensureSchema()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`CampusSync API running on port ${PORT}`);
        console.log(
          isEmailConfigured()
            ? `[SMTP] Configured (${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 587}, user=${process.env.SMTP_USER})`
            : "[SMTP] NOT configured — outbound emails will be skipped"
        );
      });
      // Periodically evaluate pending approval & upcoming event reminders every 15 minutes
      setInterval(() => {
        runAllReminders().catch((err) => console.error("Reminder tick failed:", err.message));
      }, 15 * 60 * 1000);
    })
    .catch((err) => {
      console.error("Failed to initialize database schema:", err);
      process.exit(1);
    });
}

module.exports = app;
