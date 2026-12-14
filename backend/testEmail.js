const path = require("path");
const dotenv = require("dotenv");
const nodemailer = require("nodemailer");

dotenv.config({ path: path.join(__dirname, "..", ".env.local") });
dotenv.config({ path: path.join(__dirname, ".env") });

async function run() {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const to = (process.argv[2] || process.env.TEST_EMAIL_TO || "").trim();

  console.log("SMTP env check:", {
    host,
    port,
    userSet: Boolean(user),
    passLength: pass ? pass.length : 0,
    fromSet: Boolean(from),
    recipientProvided: Boolean(to),
  });

  if (!user || !pass) {
    console.error("Missing SMTP_USER or SMTP_PASS in backend/.env");
    process.exit(1);
  }
  if (!to) {
    console.error("Usage: node testEmail.js recipient@example.com (or set TEST_EMAIL_TO)");
    process.exit(1);
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === "true" || port === 465,
    auth: { user, pass },
  });

  console.log("Verifying SMTP connection...");
  await transporter.verify();
  console.log("SMTP verify succeeded.");

  const info = await transporter.sendMail({
    from: `"CampusSync Test" <${from}>`,
    to,
    subject: "CampusSync SMTP Verification Test",
    html: `
      <div style="font-family: Segoe UI, sans-serif; padding: 20px; background: #F8F3EC; color: #30211D;">
        <h2 style="margin-top: 0;">CampusSync SMTP Working</h2>
        <p>This direct email confirms that Gmail SMTP authentication and delivery are working.</p>
        <p style="font-size: 13px; color: #70513E;">Sent at ${new Date().toISOString()}</p>
      </div>
    `,
    text: `CampusSync SMTP Working. Sent at ${new Date().toISOString()}.`,
  });

  console.log("Test email sent:", {
    messageId: info.messageId,
    accepted: info.accepted,
    rejected: info.rejected,
  });
}

run().catch((err) => {
  console.error("SMTP test failed:", err.code || "", err.message);
  if (err.response) {
    console.error("SMTP server response:", err.response);
  }
  process.exit(1);
});
