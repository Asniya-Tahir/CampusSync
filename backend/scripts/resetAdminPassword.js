const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env.local") });
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const bcrypt = require("bcryptjs");
const pool = require("../db/pool");
const { ensureSchema } = require("../db/migrate");

/**
 * Interactive server-side CLI script to securely reset an existing active non-demo Admin password.
 * Usage:
 *   node scripts/resetAdminPassword.js [admin-email]
 * Prompts securely without echoing the password to terminal, logs, or source code.
 */
function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);

    if (!stdin.isTTY) {
      let buf = "";
      stdin.setEncoding("utf8");
      const onData = (chunk) => {
        buf += chunk;
        const idx = buf.search(/\r?\n/);
        if (idx >= 0) {
          stdin.removeListener("data", onData);
          resolve(buf.slice(0, idx));
        }
      };
      stdin.on("data", onData);
      stdin.once("error", reject);
      return;
    }

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let password = "";

    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onKey);
    };

    const onKey = (ch) => {
      if (ch === "\r" || ch === "\n") {
        cleanup();
        stdout.write("\n");
        resolve(password);
      } else if (ch === "\u0003") {
        cleanup();
        stdout.write("\nCancelled.\n");
        process.exit(1);
      } else if (ch === "\u007f" || ch === "\b") {
        if (password.length > 0) {
          password = password.slice(0, -1);
          stdout.write("\b \b");
        }
      } else {
        password += ch;
        stdout.write("*");
      }
    };

    stdin.on("data", onKey);
  });
}

async function main() {
  const targetEmail = (process.argv[2] || "asniya.24ad007@sode-edu.in").trim().toLowerCase();

  try {
    await ensureSchema();
    const res = await pool.query(
      `SELECT user_id, full_name, email, role, is_demo, COALESCE(is_active, true) AS is_active
       FROM public.users
       WHERE LOWER(email) = $1`,
      [targetEmail]
    );

    if (res.rows.length === 0) {
      console.error(`Account not found for ${targetEmail}. Aborting without creating a new Admin.`);
      process.exit(1);
    }

    const admin = res.rows[0];
    if (String(admin.role).toLowerCase() !== "admin" || admin.is_demo || !admin.is_active) {
      console.error(
        `Account ${admin.email} is not an active, non-demo Admin (role=${admin.role}, is_demo=${admin.is_demo}, is_active=${admin.is_active}). Aborting.`
      );
      process.exit(1);
    }

    console.log(`Verified active non-demo Admin account: ${admin.email} (user_id=${admin.user_id})`);

    const newPassword = await promptHidden("Enter new password (min 8 chars): ");
    if (newPassword.length < 8) {
      console.error("Password must be at least 8 characters. No changes made.");
      process.exit(1);
    }

    const confirmPassword = await promptHidden("Confirm new password: ");
    if (newPassword !== confirmPassword) {
      console.error("Passwords do not match. No changes made.");
      process.exit(1);
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await pool.query(
      `UPDATE public.users
       SET password_hash = $1,
           token_version = COALESCE(token_version, 1) + 1,
           password_changed_at = CURRENT_TIMESTAMP
       WHERE user_id = $2`,
      [passwordHash, admin.user_id]
    );

    console.log(`Password updated securely for ${admin.email}. Previous login sessions invalidated.`);
  } catch (err) {
    console.error("Admin password reset failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
