import React from "react";
import { Calculator } from "lucide-react";

export default function SubjectTabs({
  sections = [],
  activeSectionKey,
  onSelectSection,
  calculatorOpen = false,
  onToggleCalculator,
}) {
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
          className={`cbt-btn ${calculatorOpen ? "cbt-btn--primary" : ""}`}
          style={{ padding: "5px 11px", fontSize: 12, fontWeight: 700, flexShrink: 0 }}
          aria-pressed={Boolean(calculatorOpen)}
          onClick={onToggleCalculator}
          title="Open or close Calculator"
        >
          <Calculator size={14} color={calculatorOpen ? "#ffffff" : "#2563eb"} />
          <span>{calculatorOpen ? "Hide Calculator" : "Calculator"}</span>
        </button>
      </div>
    </div>
  );
}
