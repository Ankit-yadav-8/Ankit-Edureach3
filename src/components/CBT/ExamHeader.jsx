import React from "react";
import { AlertTriangle, BookOpen, Clock, FileText, Hash, LogOut, Search, UserCheck, User } from "lucide-react";

export function formatHms(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export default function ExamHeader({
  testTitle,
  testNumber,
  studentName,
  studentId,
  mentorName,
  remainingSeconds,
  zoomPct,
  onCycleZoom,
  onOpenInstructions,
  onOpenPaper,
  onOpenReport,
  onRequestSubmit,
}) {
  const isUrgent = remainingSeconds > 0 && remainingSeconds <= 300;

  return (
    <header>
      <div className="cbt-topbar">
        <div className="cbt-brand">
          <span className="cbt-cp-badge">CP</span>
          <span className="cbt-brand-name">CampusPoint</span>
          <span className="cbt-brand-sep" />
          <span className="cbt-test-title-top" title={testTitle}>
            {testTitle || "JEE Mock Test"}
          </span>
        </div>

        <div className="cbt-topbar-actions">
          <button
            type="button"
            className="cbt-top-btn cbt-top-btn--warn"
            onClick={() => onOpenReport("portal")}
            title="Report portal, timer, or diagram loading issue to admin"
          >
            <AlertTriangle size={14} />
            Report Issue
          </button>
          <button
            type="button"
            className="cbt-top-btn"
            onClick={onCycleZoom}
            title="Adjust question text & diagram zoom"
          >
            <Search size={14} />
            Zoom {zoomPct}%
          </button>
          <button type="button" className="cbt-top-btn" onClick={onOpenInstructions}>
            <BookOpen size={14} />
            Instructions
          </button>
          <button type="button" className="cbt-top-btn" onClick={onOpenPaper}>
            <FileText size={14} />
            Question Paper
          </button>
          <button type="button" className="cbt-end-btn" onClick={onRequestSubmit}>
            End Test
            <LogOut size={14} />
          </button>
        </div>
      </div>

      <div className="cbt-subbar">
        <div className="cbt-subbar-cell">
          <User size={16} color="#475569" />
          <div style={{ minWidth: 0 }}>
            <div className="cbt-subbar-value">{studentName || "Student"}</div>
            <div className="cbt-subbar-label">{studentId || "CP-STUDENT"}</div>
          </div>
        </div>

        <div className="cbt-subbar-cell">
          <UserCheck size={16} color="#2563eb" />
          <div style={{ minWidth: 0 }}>
            <div className="cbt-subbar-value">{mentorName || "Campus Point Mentor"}</div>
            <div className="cbt-subbar-label">Mentor</div>
          </div>
        </div>

        <div className="cbt-subbar-cell">
          <Hash size={16} color="#475569" />
          <div style={{ minWidth: 0 }}>
            <div className="cbt-subbar-label">Test Number</div>
            <div className="cbt-subbar-value">{testNumber || "CP-TEST"}</div>
          </div>
        </div>

        <div className="cbt-subbar-cell">
          <div className={`cbt-timer-pill ${isUrgent ? "" : "cbt-timer-pill--safe"}`}>
            <Clock size={15} />
            <span>Time Left : {formatHms(remainingSeconds)}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
