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
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="cbt-btn" onClick={onMarkReviewNext} disabled={saving}>
          <Bookmark size={14} color="#7c3aed" />
          Mark for Review &amp; Next
        </button>

        <button
          type="button"
          className="cbt-btn"
          onClick={onClearResponse}
          disabled={saving || !hasAnswer}
        >
          <Eraser size={14} color="#64748b" />
          Clear Response
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className="cbt-btn cbt-btn--primary"
          onClick={onSaveNext}
          disabled={saving}
        >
          {isLastQuestion ? "Save Response" : "Save & Next"}
          <ArrowRight size={14} />
        </button>

        <button
          type="button"
          className="cbt-btn cbt-btn--success"
          onClick={onRequestSubmit}
          disabled={saving}
        >
          <Check size={15} />
          Submit
        </button>
      </div>
    </footer>
  );
}
