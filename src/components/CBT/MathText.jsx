import React, { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

const KATEX_CACHE = new Map();
function renderCachedKatex(expr, displayMode) {
  const key = `${displayMode ? "D" : "I"}:${expr}`;
  let hit = KATEX_CACHE.get(key);
  if (hit !== undefined) return hit;
  hit = katex.renderToString(expr, {
    displayMode,
    throwOnError: false,
    strict: false,
  });
  if (KATEX_CACHE.size > 3000) KATEX_CACHE.clear();
  KATEX_CACHE.set(key, hit);
  return hit;
}

// Normalize double-escaped SQL/JSON LaTeX (e.g. \\(\frac{1}{2}\\) or \\varepsilon_0)
// without disturbing legitimate matrix/aligned row breaks (\\ followed by newline/space+var).
function normalizeEscapedLatex(raw) {
  let s = String(raw ?? "");
  if (!s) return "";
  // Collapse double-escaped delimiters \\( -> \(, \\) -> \), \\[ -> \[, \\] -> \]
  s = s.replace(/\\\\([()[\]])/g, "\\$1");
  // Collapse double-escaped TeX commands/spacing like \\frac, \\vec, \\varepsilon, \\,, \\;
  s = s.replace(/\\\\([a-zA-Z]+|[,;!|{}])/g, "\\$1");
  return s;
}

// Splits mixed prose + LaTeX delimiters ($$...$$, \[...\], $...$, \(...\))
// and renders each math segment using KaTeX while preserving line breaks safely.
function MathTextInner({ text = "", className = "" }) {
  const nodes = useMemo(() => {
    const src = normalizeEscapedLatex(text);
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
          const html = renderCachedKatex(node.val, node.displayMode);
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

const MathText = React.memo(MathTextInner);
export default MathText;
