import React, { useState } from "react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";

export default function SubjectTabs({
  sections = [],
  activeSectionKey,
  onSelectSection,
  currentQuestion,
}) {
  const [showScheme, setShowScheme] = useState(false);

  return (
    <div>
      <div className="cbt-tabs-bar">
        <div className="cbt-tabs-list">
          {sections.map((sec) => {
            const active = sec.key === activeSectionKey;
            return (
              <button
                key={sec.key}
                type="button"
                className={`cbt-tab-btn ${active ? "cbt-tab-btn--active" : ""}`}
                onClick={() => onSelectSection(sec.key)}
              >
                <span>{sec.label}</span>
                <span className="cbt-tab-count">{sec.questions.length}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="cbt-btn"
          style={{ padding: "5px 10px", fontSize: 12 }}
          onClick={() => setShowScheme((v) => !v)}
        >
          <Info size={13} color="#2563eb" />
          Marking Scheme
          {showScheme ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {showScheme && currentQuestion && (
        <div
          style={{
            padding: "8px 16px",
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0",
            fontSize: 12.5,
            color: "#334155",
            display: "flex",
            gap: 18,
            flexWrap: "wrap",
          }}
        >
          <span>
            <strong>Correct:</strong> +{currentQuestion.marks_correct ?? 4}
          </span>
          <span>
            <strong>Incorrect:</strong> {currentQuestion.marks_wrong ?? -1}
          </span>
          <span>
            <strong>Unattempted:</strong> 0
          </span>
          <span>
            <strong>Partial Marking:</strong> {currentQuestion.partial_marking ? "Enabled (JEE Adv)" : "No"}
          </span>
        </div>
      )}
    </div>
  );
}
