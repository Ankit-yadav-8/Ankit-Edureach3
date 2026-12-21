import React from "react";
import { ArrowRight, Bookmark, Check, Eraser } from "lucide-react";

export default function ExamFooter({
  saving,
  hasAnswer,
  isLastQuestion,
  onMarkReviewNext,
  onClearResponse,
  onSaveNext,
  onRequestSubmit,
}) {
  return (
    <footer className="cbt-footer">
      <div className="cbt-footer-group">
        <button type="button" className="cbt-btn" onClick={onMarkReviewNext} disabled={saving}>
          <Bookmark size={14} color="#7c3aed" />
          <span>Mark for Review &amp; Next</span>
        </button>

        <button
          type="button"
          className="cbt-btn"
          onClick={onClearResponse}
          disabled={saving || !hasAnswer}
        >
          <Eraser size={14} color="#64748b" />
          <span>Clear Response</span>
        </button>
      </div>

      <div className="cbt-footer-group">
        <button
          type="button"
          className="cbt-btn cbt-btn--primary"
          onClick={onSaveNext}
          disabled={saving}
        >
          <span>{isLastQuestion ? "Save Response" : "Save & Next"}</span>
          <ArrowRight size={14} />
        </button>

        <button
          type="button"
          className="cbt-btn cbt-btn--success"
          onClick={onRequestSubmit}
          disabled={saving}
        >
          <Check size={15} />
          <span>Submit</span>
        </button>
      </div>
    </footer>
  );
}
