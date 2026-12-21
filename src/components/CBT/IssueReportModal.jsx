import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Send, X } from "lucide-react";

const ISSUE_CATEGORIES = [
  { id: "question_issue", label: "Question / Option / Answer Error" },
  { id: "diagram_not_loading", label: "Diagram / Image Not Loading" },
  { id: "timer_sync", label: "Timer Sync / Time Issue" },
  { id: "portal_crash", label: "Test Portal Not Working" },
  { id: "slow_loading", label: "Slow Loading / Not Loading on Time" },
  { id: "other", label: "Other Technical Issue" },
];

export default function IssueReportModal({
  open,
  mode = "question", // 'question' | 'portal'
  question = null,
  testId = null,
  attemptId = null,
  onSubmitReport,
  onClose,
}) {
  const [category, setCategory] = useState(mode === "portal" ? "slow_loading" : "question_issue");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [sentInfo, setSentInfo] = useState(null);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSend = async (e) => {
    e.preventDefault();
    setError("");
    if (!details.trim()) {
      setError("Please describe the issue briefly so Admin can fix it immediately.");
      return;
    }
    setSending(true);
    try {
      const res = await onSubmitReport({
        question_id: question?.id || null,
        test_id: testId || null,
        attempt_id: attemptId || null,
        report_category: category,
        qno: question?.qno || null,
        reason: category,
        details: details.trim(),
        browser_info: {
          userAgent: navigator.userAgent,
          url: window.location.pathname,
          timestamp: new Date().toISOString(),
        },
      });
      setSentInfo(res);
    } catch (err) {
      setError(err?.message || "Failed to send issue report");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="cbt-modal-backdrop" role="dialog" aria-modal="true">
      <div className="cbt-modal">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <AlertTriangle size={18} color="#ea580c" />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
              {question ? `Report Issue — Question No. ${question.qno || ""}` : "Report Test Portal Issue"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        {sentInfo ? (
          <div style={{ padding: "12px 0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#15803d", fontWeight: 700, fontSize: 15, marginBottom: 8 }}>
              <CheckCircle2 size={20} /> Report Sent to Admin
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: "#334155", lineHeight: 1.55 }}>
              Your issue has been logged and an urgent notification has been emailed to Admin.
              As soon as Admin updates the question or resolves the issue, your active test will sync automatically.
            </p>
            <div style={{ marginTop: 16, textAlign: "right" }}>
              <button type="button" className="cbt-btn cbt-btn--primary" onClick={onClose}>
                Back to Test
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSend} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                Issue Type
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{ width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13.5 }}
              >
                {ISSUE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 5 }}>
                Describe the issue
              </label>
              <textarea
                rows={4}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={
                  question
                    ? "Example: Option (B) sign seems wrong / circuit diagram not clear..."
                    : "Example: Question 14 diagram took too long to load / portal froze..."
                }
                style={{ width: "100%", padding: "9px 11px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13.5, resize: "vertical" }}
              />
            </div>

            {error && (
              <div style={{ fontSize: 12.5, color: "#dc2626", background: "#fef2f2", padding: "7px 10px", borderRadius: 6 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 4 }}>
              <button type="button" className="cbt-btn" onClick={onClose} disabled={sending}>
                Cancel
              </button>
              <button type="submit" className="cbt-btn cbt-btn--coral" disabled={sending}>
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {sending ? "Sending to Admin..." : "Send Report to Admin"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
