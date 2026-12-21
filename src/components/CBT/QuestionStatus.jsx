import React from "react";

export default function QuestionStatus({ counts = {} }) {
  return (
    <div className="cbt-legend-grid">
      <div className="cbt-legend-item">
        <span className="cbt-chip cbt-chip--answered">{counts.answered || 0}</span>
        <span>Answered</span>
      </div>
      <div className="cbt-legend-item">
        <span className="cbt-chip cbt-chip--not_answered">{counts.not_answered || 0}</span>
        <span>Not Answered</span>
      </div>
      <div className="cbt-legend-item">
        <span className="cbt-chip cbt-chip--not_visited">{counts.not_visited || 0}</span>
        <span>Not Visited</span>
      </div>
      <div className="cbt-legend-item">
        <span className="cbt-chip cbt-chip--marked">{counts.marked || 0}</span>
        <span>Marked for Review</span>
      </div>
      <div className="cbt-legend-item cbt-legend-item--wide">
        <span className="cbt-chip cbt-chip--answered_marked">{counts.answered_marked || 0}</span>
        <span>Answered &amp; Marked for Review (will also be evaluated)</span>
      </div>
    </div>
  );
}
