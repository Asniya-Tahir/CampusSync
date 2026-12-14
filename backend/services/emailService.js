const nodemailer = require("nodemailer");

let cachedTransporter = null;

function isEmailConfigured() {
  const host = (process.env.SMTP_HOST || "").trim();
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").replace(/\s+/g, "");
  return Boolean(host && user && pass);
}

function getTransporter() {
  if (!isEmailConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;

  const host = (process.env.SMTP_HOST || "").trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465;
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").replace(/\s+/g, "");

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
  return cachedTransporter;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildEmailHtml({
  recipientName,
  subject,
  category,
  triggerStatus,
  description,
  details = [],
  actionUrl,
  actionLabel = "Open in CampusSync",
  extraActions = [],
}) {
  const appBase = (process.env.APP_URL || process.env.FRONTEND_URL || "").replace(/\/$/, "");
  const resolveUrl = (raw) =>
    raw
      ? /^https?:\/\//i.test(raw)
        ? raw
        : appBase
          ? `${appBase}${raw.startsWith("/") ? "" : "/"}${raw}`
          : ""
      : "";
  const fullUrl = actionUrl ? resolveUrl(actionUrl) : appBase;

  const extraBtns = (extraActions || [])
    .map((btn) => {
      const href = resolveUrl(btn.url);
      if (!href) return "";
      const bg =
        btn.tone === "accept" ? "#1F6B4B" : btn.tone === "decline" ? "#A32738" : "#4B332B";
      return `<a href="${escapeHtml(href)}" style="display:inline-block;margin-right:10px;margin-bottom:8px;padding:11px 18px;background:${bg};color:#F8F3EC;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">${escapeHtml(btn.label)}</a>`;
    })
    .filter(Boolean)
    .join("");

  const detailRows = details
    .filter((d) => d && d.value !== undefined && d.value !== null && String(d.value).trim() !== "")
    .map(
      (d) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #E6D9C9;color:#70513E;font-size:13px;font-weight:600;width:36%;">${escapeHtml(d.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #E6D9C9;color:#30211D;font-size:13px;">${escapeHtml(d.value)}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background-color:#F8F3EC;font-family:'Segoe UI',Arial,sans-serif;color:#30211D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E6D9C9;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:linear-gradient(135deg,#30211D 0%,#4B332B 100%);padding:22px 28px;border-bottom:3px solid #DE9E48;">
        <div style="font-size:18px;font-weight:700;color:#F8F3EC;letter-spacing:0.3px;">CampusSync</div>
        <div style="font-size:12px;color:#EBD5B3;margin-top:2px;">College Event, Meeting &amp; Venue Management</div>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px;">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#F3E9DD;color:#4B332B;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">
          ${escapeHtml(category || "Notification")}${triggerStatus ? ` · ${escapeHtml(triggerStatus)}` : ""}
        </div>
        <h1 style="margin:14px 0 8px;font-size:20px;line-height:1.3;color:#30211D;">${escapeHtml(subject)}</h1>
        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#4B332B;">
          Hello ${escapeHtml(recipientName || "Team Member")},
        </p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#30211D;">
          ${escapeHtml(description)}
        </p>
        ${
          detailRows
            ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E6D9C9;border-radius:10px;background:#FAF6F2;margin-bottom:20px;">
                ${detailRows}
              </table>`
            : ""
        }
        ${
          extraBtns || fullUrl
            ? `<div style="margin:22px 0 8px;">
                ${extraBtns}
                ${
                  fullUrl
                    ? `<a href="${escapeHtml(fullUrl)}" style="display:inline-block;margin-bottom:8px;padding:11px 20px;background:#4B332B;color:#F8F3EC;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;border-bottom:2px solid #DE9E48;">
                        ${escapeHtml(actionLabel)}
                      </a>`
                    : ""
                }
              </div>`
            : ""
        }
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background:#F4EDE3;border-top:1px solid #E6D9C9;font-size:12px;color:#70513E;">
        You received this automated CampusSync workflow notification based on your account role and notification preferences.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendEmailNotification({
  to,
  recipientName,
  subject,
  category,
  triggerStatus,
  description,
  details,
  actionUrl,
  actionLabel,
  extraActions,
}) {
  if (!to) {
    console.warn(`[Email] Failed: recipient email is missing for subject="${subject}"`);
    return { status: "failed", error: "Recipient email is missing." };
  }
  if (!isEmailConfigured()) {
    console.warn(`[Email] Skipped (SMTP unconfigured) -> to=${to} subject="${subject}"`);
    return {
      status: "skipped_unconfigured",
      error: "SMTP is not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS).",
    };
  }

  const transporter = getTransporter();
  const smtpUser = (process.env.SMTP_USER || "").trim();
  const from = (process.env.SMTP_FROM || "").trim() || `CampusSync <${smtpUser}>`;
  const html = buildEmailHtml({
    recipientName,
    subject,
    category,
    triggerStatus,
    description,
    details,
    actionUrl,
    actionLabel,
    extraActions,
  });

  const textLines = [
    `CampusSync — ${subject}`,
    "",
    `Hello ${recipientName || "Team Member"},`,
    description,
    "",
    ...(details || [])
      .filter((d) => d && d.value)
      .map((d) => `${d.label}: ${d.value}`),
  ];

  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject: `[CampusSync] ${subject}`,
      text: textLines.join("\n"),
      html,
    });
    console.log(`[Email] SENT -> to=${to} subject="${subject}" messageId=${info.messageId}`);
    return { status: "sent", error: null, messageId: info.messageId };
  } catch (err) {
    console.error(`[Email] FAILED -> to=${to} subject="${subject}" error=${err.message}`);
    return { status: "failed", error: err.message || "Email delivery failed." };
  }
}

module.exports = {
  isEmailConfigured,
  buildEmailHtml,
  sendEmailNotification,
};
