import React from "react";

export default function QuestionPalette({
  sectionLabel,
  questions = [],
  currentQuestionId,
  paletteStates = {},
  onSelectQuestion,
}) {
  return (
    <>
      <div className="cbt-palette-head">{sectionLabel || "Section"}</div>
      <div className="cbt-palette-sub">Choose a Question</div>
      <div className="cbt-palette-grid">
        {questions.map((q, idx) => {
          const st = paletteStates[q.id] || "not_visited";
          const isCur = q.id === currentQuestionId;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onSelectQuestion(q.id)}
              className={`cbt-qnum-btn cbt-chip--${st} ${isCur ? "cbt-qnum-btn--current" : ""}`}
              title={`Question ${q.qno || idx + 1} (${st.replace(/_/g, " ")})`}
            >
              {q.qno || idx + 1}
            </button>
          );
        })}
      </div>
    </>
  );
}
