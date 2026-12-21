import crypto from "node:crypto";
import { sendMail } from "../utils/mailer.js";

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateAccessCode(prefix = "CP") {
  const cleanPrefix = String(prefix || "CP")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4) || "CP";
  let body = "";
  for (let i = 0; i < 6; i += 1) {
    body += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return `${cleanPrefix}-${body}`;
}

export function getAdminAlertEmails() {
  return (
    process.env.ADMIN_ALERT_EMAIL ||
    process.env.ADMIN_EMAILS ||
    process.env.ADMIN_EMAIL ||
    "ankityadav08022008@gmail.com"
  )
    .split(",")
    .map((s) => s.toLowerCase().trim())
    .filter(Boolean);
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CATEGORY_LABELS = {
  question_issue: "Question / Option / Answer Issue",
  diagram_not_loading: "Diagram / Image Not Loading",
  timer_sync: "Timer / Auto-Submit Issue",
  portal_crash: "Test Portal Not Working / Crash",
  slow_loading: "Portal Slow / Not Loading on Time",
  other: "Other CBT Issue",
};

export async function sendAdminIssueAlert({ report, testTitle = "", questionPrompt = "" }) {
  const recipients = getAdminAlertEmails();
  if (!recipients.length) return { sent: false, error: "No admin alert email configured" };

  const catLabel = CATEGORY_LABELS[report.report_category] || report.report_category || "CBT Issue";
  const whenIst = new Date(report.created_at || Date.now()).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
  });
  const qBadge = report.qno ? `Q#${report.qno}` : report.question_id ? "Question" : "Portal / General";

  const subject = `[URGENT CBT ISSUE] ${catLabel} — ${testTitle || "Test Portal"} (${report.student_id || report.reported_by_email})`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #fed7aa;border-radius:12px;overflow:hidden;">
      <div style="background:#ea580c;color:#fff;padding:16px 20px;">
        <h2 style="margin:0;font-size:18px;">Campus Point CBT — Student Issue Reported</h2>
        <p style="margin:4px 0 0;font-size:13px;opacity:0.92;">Immediate attention requested · ${escHtml(whenIst)} IST</p>
      </div>
      <div style="padding:20px;background:#ffffff;color:#1f2937;font-size:14px;line-height:1.6;">
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
          <tr><td style="padding:6px 0;color:#6b7280;width:150px;">Category</td><td style="padding:6px 0;font-weight:700;">${escHtml(catLabel)}</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Student</td><td style="padding:6px 0;">${escHtml(report.student_name)} (${escHtml(report.student_id || "N/A")})</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Email / Batch</td><td style="padding:6px 0;">${escHtml(report.reported_by_email)} · ${escHtml(report.batch_plan || "N/A")}</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Test</td><td style="padding:6px 0;font-weight:600;">${escHtml(testTitle || "General CBT Portal")}</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Target</td><td style="padding:6px 0;">${escHtml(qBadge)}</td></tr>
          <tr><td style="padding:6px 0;color:#6b7280;">Reason</td><td style="padding:6px 0;">${escHtml(report.reason)}</td></tr>
        </table>
        <div style="background:#fff7ed;border-left:4px solid #f97316;padding:12px 14px;border-radius:6px;margin-bottom:14px;">
          <div style="font-size:12px;font-weight:700;color:#9a3412;margin-bottom:4px;">STUDENT DESCRIPTION</div>
          <div>${escHtml(report.details || "(No additional details provided)")}</div>
        </div>
        ${questionPrompt ? `<div style="background:#f9fafb;padding:10px 12px;border-radius:6px;font-size:12px;color:#4b5563;"><strong>Question snippet:</strong> ${escHtml(questionPrompt.slice(0, 220))}</div>` : ""}
        <p style="margin-top:16px;font-size:12px;color:#6b7280;">Report ID: <code>${escHtml(report.id)}</code>. Editing the question or resolving this report in the Admin CBT Panel reflects live in the student's active exam session.</p>
      </div>
    </div>
  `;

  const text = [
    `Campus Point CBT — Student Issue Reported (${whenIst} IST)`,
    `Category: ${catLabel}`,
    `Student: ${report.student_name} (${report.student_id}) <${report.reported_by_email}>`,
    `Batch: ${report.batch_plan}`,
    `Test: ${testTitle || "General CBT Portal"} | Target: ${qBadge}`,
    `Reason: ${report.reason}`,
    `Details: ${report.details || "(none)"}`,
    `Report ID: ${report.id}`,
  ].join("\n");

  try {
    const res = await sendMail({
      to: recipients.join(", "),
      subject,
      html,
      text,
    });
    return { sent: Boolean(res?.ok), dev: Boolean(res?.dev), error: "" };
  } catch (err) {
    console.error("[cbt/alerts] Failed to email admin:", err?.message || err);
    return { sent: false, error: err?.message || "Email dispatch failed" };
  }
}
