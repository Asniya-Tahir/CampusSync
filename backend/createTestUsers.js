const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env.local") });
require("dotenv").config({ path: path.join(__dirname, ".env") });
const bcrypt = require("bcryptjs");
const pool = require("./db/pool");
const { ensureSchema } = require("./db/migrate");
const { getPreferences } = require("./services/notificationService");

const DEMO_ACCOUNTS = [
  {
    full_name: "Demo Faculty",
    email: "demo.faculty@campussync.demo",
    role: "Faculty",
    department_code: "CSE",
  },
  {
    full_name: "Demo Coordinator",
    email: "demo.coordinator@campussync.demo",
    role: "Coordinator",
    department_code: "CSE",
  },
  {
    full_name: "Demo HOD",
    email: "demo.hod@campussync.demo",
    role: "HOD",
    department_code: "CSE",
  },
  {
    full_name: "Demo Admin",
    email: "demo.admin@campussync.demo",
    role: "Admin",
    department_code: null,
  },
  {
    full_name: "Demo Maintenance",
    email: "demo.maintenance@campussync.demo",
    role: "Maintenance",
    department_code: null,
  },
];

async function createDemoUsers() {
  const demoPassword = process.env.DEMO_USER_PASSWORD;
  if (!demoPassword || demoPassword.length < 8) {
    console.error(
      "Set DEMO_USER_PASSWORD (at least 8 characters) in backend/.env or your shell before running this seed script."
    );
    process.exit(1);
  }

  try {
    await ensureSchema();
    const passwordHash = await bcrypt.hash(demoPassword, 12);

    const departments = await pool.query(
      "SELECT department_id, department_code FROM public.departments"
    );
    const deptByCode = new Map(
      departments.rows.map((d) => [String(d.department_code || "").toUpperCase(), d.department_id])
    );

    for (const account of DEMO_ACCOUNTS) {
      const deptId = account.department_code
        ? deptByCode.get(account.department_code) || null
        : null;

      const result = await pool.query(
        `INSERT INTO public.users
          (full_name, email, password_hash, role, department_id, is_demo)
         VALUES ($1, $2, $3, $4, $5, true)
         ON CONFLICT (email)
         DO UPDATE SET is_demo = true
         RETURNING user_id, email, role, is_demo`,
        [account.full_name, account.email, passwordHash, account.role, deptId]
      );

      if (result.rows[0]) {
        await getPreferences(result.rows[0].user_id);
        console.log("Ready demo user:", result.rows[0].email, `(${result.rows[0].role})`);
      }
    }
  } catch (error) {
    console.error("Failed to seed demo users:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

createDemoUsers();
