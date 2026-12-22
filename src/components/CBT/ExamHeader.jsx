import React from "react";
import { AlertTriangle, BookOpen, Calculator, Clock, FileText, Hash, Search, UserCheck, User } from "lucide-react";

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
  calculatorOpen,
  onToggleCalculator,
  onCycleZoom,
  onOpenInstructions,
  onOpenPaper,
  onOpenReport,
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
            className={`cbt-top-btn cbt-top-btn--secondary cbt-calc-top-btn ${calculatorOpen ? "cbt-top-btn--active-calc" : ""}`}
            onClick={onToggleCalculator}
            title="Toggle JEE simple calculator (Laptop / Desktop view)"
            aria-pressed={Boolean(calculatorOpen)}
          >
            <Calculator size={14} />
            <span className="cbt-btn-text-desktop">{calculatorOpen ? "Hide Calc" : "Calculator"}</span>
          </button>
          <button
            type="button"
            className="cbt-top-btn cbt-top-btn--secondary"
            onClick={onCycleZoom}
            title="Adjust question text & diagram zoom"
          >
            <Search size={14} />
            <span className="cbt-btn-text-desktop">Zoom {zoomPct}%</span>
          </button>
          <button
            type="button"
            className="cbt-top-btn cbt-top-btn--secondary"
            onClick={onOpenInstructions}
            title="View exam instructions"
          >
            <BookOpen size={14} />
            <span className="cbt-btn-text-desktop">Instructions</span>
          </button>
          <button
            type="button"
            className="cbt-top-btn cbt-top-btn--secondary"
            onClick={onOpenPaper}
            title="View question paper overview"
          >
            <FileText size={14} />
            <span className="cbt-btn-text-desktop">Question Paper</span>
          </button>
          <button
            type="button"
            className="cbt-report-top-btn"
            onClick={() => onOpenReport("portal")}
            title="Report portal, timer, or question issue to admin"
          >
            <AlertTriangle size={14} />
            Report an Issue
          </button>
        </div>
      </div>

      <div className="cbt-subbar">
        <div className="cbt-subbar-cell">
          <User size={15} color="#475569" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div className="cbt-subbar-value">{studentName || "Student"}</div>
            <div className="cbt-subbar-label">{studentId || "CP-STUDENT"}</div>
          </div>
        </div>

        <div className="cbt-subbar-cell">
          <UserCheck size={15} color="#2563eb" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div className="cbt-subbar-value">{mentorName || "Campus Point Mentor"}</div>
            <div className="cbt-subbar-label">Mentor</div>
          </div>
        </div>

        <div className="cbt-subbar-cell cbt-subbar-cell--testnum">
          <Hash size={15} color="#475569" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div className="cbt-subbar-label">Test Number</div>
            <div className="cbt-subbar-value">{testNumber || "CP-TEST"}</div>
          </div>
        </div>

        <div className="cbt-subbar-cell cbt-subbar-cell--timer">
          <div className={`cbt-timer-pill ${isUrgent ? "" : "cbt-timer-pill--safe"}`}>
            <Clock size={14} style={{ flexShrink: 0 }} />
            <div>
              <span className="cbt-timer-label-desktop">Time Left : </span>
              <span className="cbt-timer-label-mobile">Time Left </span>
              <span>{formatHms(remainingSeconds)}</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
