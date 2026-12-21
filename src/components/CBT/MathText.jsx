import React, { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

// Splits mixed prose + LaTeX delimiters ($$...$$, \[...\], $...$, \(...\))
// and renders each math segment using KaTeX while preserving line breaks safely.
export default function MathText({ text = "", className = "" }) {
  const nodes = useMemo(() => {
    const src = String(text ?? "");
    if (!src) return [];

    const tokenRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+?\$)/g;
    const parts = [];
    let lastIdx = 0;
    let match;

    while ((match = tokenRe.exec(src)) !== null) {
      if (match.index > lastIdx) {
        parts.push({ type: "text", val: src.slice(lastIdx, match.index) });
      }
      const raw = match[0];
      let displayMode = false;
      let expr = raw;

      if (raw.startsWith("$$") && raw.endsWith("$$")) {
        displayMode = true;
        expr = raw.slice(2, -2);
      } else if (raw.startsWith("\\[") && raw.endsWith("\\]")) {
        displayMode = true;
        expr = raw.slice(2, -2);
      } else if (raw.startsWith("\\(") && raw.endsWith("\\)")) {
        expr = raw.slice(2, -2);
      } else if (raw.startsWith("$") && raw.endsWith("$")) {
        expr = raw.slice(1, -1);
      }

      parts.push({ type: "math", val: expr.trim(), displayMode });
      lastIdx = tokenRe.lastIndex;
    }

    if (lastIdx < src.length) {
      parts.push({ type: "text", val: src.slice(lastIdx) });
    }
    return parts;
  }, [text]);

  if (!text) return null;

  return (
    <span className={className} style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
      {nodes.map((node, idx) => {
        if (node.type === "text") {
          return <React.Fragment key={idx}>{node.val}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(node.val, {
            displayMode: node.displayMode,
            throwOnError: false,
            strict: false,
          });
          return (
            <span
              key={idx}
              dangerouslySetInnerHTML={{ __html: html }}
              style={node.displayMode ? { display: "block", margin: "8px 0" } : undefined}
            />
          );
        } catch {
          return <code key={idx}>{node.val}</code>;
        }
      })}
    </span>
  );
}
