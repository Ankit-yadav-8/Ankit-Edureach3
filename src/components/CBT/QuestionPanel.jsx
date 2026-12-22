import React from "react";
import { AlertCircle, CheckSquare, Circle, Square, ZoomIn } from "lucide-react";
import MathText from "./MathText.jsx";

function questionTypeLabel(t) {
  if (t === "multi") return "Multiple Correct (MSQ)";
  if (t === "numerical") return "Numerical Value";
  if (t === "custom") return "Custom";
  return "Single Correct (SCQ)";
}

export default function QuestionPanel({
  question,
  totalQuestions,
  value,
  zoomPct = 100,
  onChangeAnswer,
  onZoomImage,
  onReportQuestion,
}) {
  if (!question) {
    return (
      <div className="cbt-qscroll" style={{ color: "#64748b", fontSize: 14 }}>
        No questions available in this section.
      </div>
    );
  }

  const qType = question.question_type || "single";
  const fontScale = (zoomPct || 100) / 100;
  const promptImgs = [];
  const seenPrompt = new Set();
  if (question.prompt_image_signed_url) {
    seenPrompt.add(question.prompt_image_url || question.prompt_image_signed_url);
    promptImgs.push({ signed_url: question.prompt_image_signed_url, alt: "Question diagram" });
  }
  if (Array.isArray(question.prompt_images)) {
    for (const img of question.prompt_images) {
      if (!img?.signed_url) continue;
      const k = img.path || img.signed_url;
      if (seenPrompt.has(k)) continue;
      seenPrompt.add(k);
      promptImgs.push(img);
    }
  }

  const selectedMulti = Array.isArray(value) ? value.map((x) => String(x).toUpperCase()) : [];

  const toggleMulti = (key) => {
    const k = String(key).toUpperCase();
    if (selectedMulti.includes(k)) {
      onChangeAnswer(selectedMulti.filter((x) => x !== k));
    } else {
      onChangeAnswer([...selectedMulti, k].sort());
    }
  };

  const numText = value === null || value === undefined ? "" : String(value);

  const pressKey = (k) => {
    if (k === "CLR") return onChangeAnswer("");
    if (k === "DEL") return onChangeAnswer(numText.slice(0, -1));
    if (k === "-" && numText.includes("-")) return;
    if (k === "." && numText.includes(".")) return;
    if (k === "-" && numText.length > 0) return;
    onChangeAnswer(numText + k);
  };

  return (
    <>
      <div className="cbt-qmeta-bar">
        <span style={{ fontWeight: 700, color: "#0f172a" }}>
          Q{question.qno || 1} / {totalQuestions} · {questionTypeLabel(qType)}
        </span>
        <span style={{ color: "#475569", fontWeight: 600 }}>
          Marks for correct answer:{" "}
          <strong style={{ color: "#15803d" }}>{question.marks_correct ?? 4}</strong>
          {" | "}
          Negative:{" "}
          <strong style={{ color: "#dc2626" }}>{question.marks_wrong ?? -1}</strong>
        </span>
      </div>

      <div className="cbt-qscroll" style={{ fontSize: `${15 * fontScale}px` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: question.difficulty ? "space-between" : "flex-end", gap: 8, marginBottom: 10 }}>
          {question.difficulty && (
            <span
              style={{
                display: "inline-block",
                fontSize: 11.5,
                fontWeight: 700,
                textTransform: "capitalize",
                padding: "2px 9px",
                borderRadius: 4,
                background:
                  question.difficulty === "hard"
                    ? "#fef3c7"
                    : question.difficulty === "easy"
                      ? "#dcfce7"
                      : "#e0f2fe",
                color:
                  question.difficulty === "hard"
                    ? "#b45309"
                    : question.difficulty === "easy"
                      ? "#15803d"
                      : "#0369a1",
              }}
            >
              {question.difficulty}
            </span>
          )}
          <button
            type="button"
            className="cbt-btn"
            style={{ padding: "3px 9px", fontSize: 11.5, color: "#b45309", borderColor: "#fcd34d", background: "#fffbeb" }}
            onClick={() => onReportQuestion(question)}
          >
            <AlertCircle size={12} />
            Report Issue in Q{question.qno || 1}
          </button>
        </div>

        {question.prompt_latex ? (
          <div className="cbt-question-stem">
            <MathText text={question.prompt_latex} />
          </div>
        ) : null}

        {promptImgs.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
            {promptImgs.map((img, i) => (
              <div key={i} className="cbt-diagram-card">
                <div style={{ position: "relative" }}>
                  <img
                    src={img.signed_url}
                    alt={img.alt || `Question diagram ${i + 1}`}
                    className="cbt-diagram-img"
                    style={{ maxHeight: `${320 * fontScale}px` }}
                    loading="lazy"
                    onClick={() => onZoomImage(img.signed_url, img.alt || "Question Diagram")}
                  />
                  <button
                    type="button"
                    onClick={() => onZoomImage(img.signed_url, img.alt || "Question Diagram")}
                    title="Zoom diagram"
                    style={{
                      position: "absolute",
                      right: 6,
                      bottom: 6,
                      background: "rgba(15,23,42,0.75)",
                      color: "#fff",
                      border: "none",
                      borderRadius: 4,
                      padding: "4px 7px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      cursor: "pointer",
                    }}
                  >
                    <ZoomIn size={12} /> Zoom
                  </button>
                </div>
                {img.caption ? (
                  <div style={{ fontSize: 12, color: "#475569", marginTop: 6 }}>{img.caption}</div>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {qType === "numerical" ? (
          <div className="cbt-num-box">
            <label
              htmlFor={`cbt-num-${question.id}`}
              style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 6 }}
            >
              Enter Numerical Answer
            </label>
            <input
              id={`cbt-num-${question.id}`}
              type="text"
              inputMode="decimal"
              className="cbt-num-input"
              placeholder="Type integer or decimal..."
              value={numText}
              onChange={(e) => {
                const v = e.target.value;
                if (/^-?\d*\.?\d*$/.test(v)) onChangeAnswer(v);
              }}
            />
            <div className="cbt-keypad">
              {["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", ".", "-", "DEL", "CLR"].map((k) => (
                <button
                  key={k}
                  type="button"
                  className="cbt-keypad-btn"
                  style={k === "CLR" ? { gridColumn: "span 2", color: "#dc2626" } : undefined}
                  onClick={() => pressKey(k)}
                >
                  {k === "DEL" ? "⌫" : k}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="cbt-options-list">
            {(question.options || []).map((opt, idx) => {
              const key = String(opt.key || String.fromCharCode(65 + idx)).toUpperCase();
              const isSelected =
                qType === "multi"
                  ? selectedMulti.includes(key)
                  : String(value ?? "").toUpperCase() === key;

              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  onClick={() => (qType === "multi" ? toggleMulti(key) : onChangeAnswer(key))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      qType === "multi" ? toggleMulti(key) : onChangeAnswer(key);
                    }
                  }}
                  className={`cbt-option-row ${isSelected ? "cbt-option-row--selected" : ""}`}
                >
                  <span style={{ paddingTop: 2, color: isSelected ? "#1d4ed8" : "#64748b" }}>
                    {qType === "multi" ? (
                      isSelected ? <CheckSquare size={17} /> : <Square size={17} />
                    ) : (
                      <Circle size={17} fill={isSelected ? "#1d4ed8" : "none"} />
                    )}
                  </span>
                  <span className="cbt-option-key">({key})</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {opt.text ? <MathText text={opt.text} /> : null}
                    {opt.signed_url ? (
                      <div style={{ marginTop: opt.text ? 8 : 0 }}>
                        <img
                          src={opt.signed_url}
                          alt={`Option ${key}`}
                          style={{ maxWidth: 260 * fontScale, maxHeight: 160 * fontScale, objectFit: "contain", borderRadius: 4, border: "1px solid #e2e8f0" }}
                          loading="lazy"
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
