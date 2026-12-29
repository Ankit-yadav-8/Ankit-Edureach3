import katex from "katex";
import { API_BASE } from "../auth/api.js";

const KATEX_CACHE = new Map();

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeEscapedLatex(raw) {
  let s = String(raw ?? "");
  if (!s) return "";
  s = s.replace(/\\\\([()[\]])/g, "\\$1");
  s = s.replace(/\\\\([a-zA-Z]+|[,;!|{}])/g, "\\$1");
  return s;
}

function renderCachedKatex(expr, displayMode) {
  const key = `${displayMode ? "D" : "I"}:${expr}`;
  let hit = KATEX_CACHE.get(key);
  if (hit !== undefined) return hit;
  hit = katex.renderToString(expr, { displayMode, throwOnError: false, strict: false });
  if (KATEX_CACHE.size > 3000) KATEX_CACHE.clear();
  KATEX_CACHE.set(key, hit);
  return hit;
}

function renderMathHtml(text = "") {
  const src = normalizeEscapedLatex(text);
  if (!src) return "";
  const tokenRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+?\$)/g;
  let html = "";
  let lastIdx = 0;
  let match;

  while ((match = tokenRe.exec(src)) !== null) {
    if (match.index > lastIdx) {
      html += escHtml(src.slice(lastIdx, match.index)).replace(/\n/g, "<br/>");
    }
    const raw = match[0];
    let displayMode = false;
    let expr = raw;
    if ((raw.startsWith("$$") && raw.endsWith("$$")) || (raw.startsWith("\\[") && raw.endsWith("\\]"))) {
      displayMode = true;
      expr = raw.slice(2, -2);
    } else if (raw.startsWith("\\(") && raw.endsWith("\\)")) {
      expr = raw.slice(2, -2);
    } else if (raw.startsWith("$") && raw.endsWith("$")) {
      expr = raw.slice(1, -1);
    }
    try {
      const rendered = renderCachedKatex(expr.trim(), displayMode);
      html += displayMode
        ? `<div style="margin:4px 0;">${rendered}</div>`
        : rendered;
    } catch {
      html += escHtml(raw);
    }
    lastIdx = match.index + raw.length;
  }

  if (lastIdx < src.length) {
    html += escHtml(src.slice(lastIdx)).replace(/\n/g, "<br/>");
  }
  return html;
}

function collectRawUrls(questions) {
  const urls = new Set();
  for (const q of questions) {
    if (q?.prompt_image_signed_url && !q?.prompt_image_data_url) {
      urls.add(q.prompt_image_signed_url);
    }
    if (Array.isArray(q?.prompt_images)) {
      for (const im of q.prompt_images) {
        if (im?.signed_url && !im?.data_url) urls.add(im.signed_url);
      }
    }
    if (Array.isArray(q?.options)) {
      for (const op of q.options) {
        if (op?.signed_url && !op?.data_url) urls.add(op.signed_url);
      }
    }
  }
  return [...urls];
}

function collectQuestionImages(q, resolvedMap) {
  const out = [];
  const seen = new Set();
  const primary = q?.prompt_image_data_url || (q?.prompt_image_signed_url ? resolvedMap.get(q.prompt_image_signed_url) : "");
  if (primary) {
    const key = q.prompt_image_url || q.prompt_image_signed_url || "primary";
    seen.add(key);
    out.push(primary);
  }
  if (Array.isArray(q?.prompt_images)) {
    for (const im of q.prompt_images) {
      const src = im?.data_url || (im?.signed_url ? resolvedMap.get(im.signed_url) : "");
      if (!src) continue;
      const key = im.path || im.signed_url || src;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(src);
    }
  }
  return out;
}

async function blobToCompactDataUrl(blob, canvas, ctx) {
  if (!blob || blob.size === 0) return "";
  // SVGs stay sharp & small directly as base64 data URLs
  if (blob.type === "image/svg+xml") {
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    });
  }

  let bitmap = null;
  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(blob);
    }
  } catch {
    bitmap = null;
  }

  const drawAndExport = (source, w, h) => {
    const maxW = 900;
    const maxH = 700;
    const ratio = Math.min(1, maxW / Math.max(1, w), maxH / Math.max(1, h));
    const tw = Math.max(1, Math.round(w * ratio));
    const th = Math.max(1, Math.round(h * ratio));
    canvas.width = tw;
    canvas.height = th;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, tw, th);
    ctx.drawImage(source, 0, 0, tw, th);
    const out = canvas.toDataURL("image/jpeg", 0.85);
    canvas.width = 0;
    canvas.height = 0;
    return out;
  };

  if (bitmap) {
    try {
      return drawAndExport(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close?.();
    }
  }

  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error("decode timeout")), 4000);
      el.onload = () => { clearTimeout(timer); resolve(el); };
      el.onerror = () => { clearTimeout(timer); reject(new Error("decode failed")); };
      el.src = objUrl;
    });
    return drawAndExport(img, img.naturalWidth || 400, img.naturalHeight || 300);
  } catch {
    return "";
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

async function fetchUrlAsCompactDataUrl(url, token, canvas, ctx) {
  if (!url) return "";
  if (url.startsWith("data:")) return url;

  const tryFetch = async (target, headers = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(target, {
        mode: "cors",
        signal: controller.signal,
        headers,
      });
      if (!res.ok) return null;
      return await res.blob();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let blob = await tryFetch(url);
  if (!blob && token && /^https:\/\//i.test(url)) {
    const proxyUrl = `${API_BASE}/api/cbt/mentor/asset-proxy?url=${encodeURIComponent(url)}`;
    blob = await tryFetch(proxyUrl, { Authorization: `Bearer ${token}` });
  }
  if (!blob) return "";
  return blobToCompactDataUrl(blob, canvas, ctx);
}

async function preloadCompactImages(questions, token, onProgress) {
  const urls = collectRawUrls(questions);
  const map = new Map();
  if (!urls.length) return map;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const CONCURRENCY = 6;
  let nextIdx = 0;
  let done = 0;

  onProgress?.({ phase: "images", done: 0, total: urls.length });

  const worker = async () => {
    while (nextIdx < urls.length) {
      const idx = nextIdx++;
      const url = urls[idx];
      const dataUrl = await fetchUrlAsCompactDataUrl(url, token, canvas, ctx).catch(() => "");
      if (dataUrl) map.set(url, dataUrl);
      done++;
      if (done === urls.length || done % 3 === 0) {
        onProgress?.({ phase: "images", done, total: urls.length });
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, urls.length) }, () => worker())
  );
  canvas.width = 0;
  canvas.height = 0;
  return map;
}

function absolutizeCssUrls(cssText, baseHref) {
  return cssText.replace(/url\((['"]?)([^'")]+)\1\)/g, (full, _q, rel) => {
    const trimmed = String(rel || "").trim();
    if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("http:") || trimmed.startsWith("https:") || trimmed.startsWith("//")) {
      return full;
    }
    try {
      const abs = new URL(trimmed, baseHref).href;
      return `url("${abs}")`;
    } catch {
      return full;
    }
  });
}

// Extract ONLY KaTeX font/layout CSS into the isolated iframe so html2canvas never touches
// main-app stylesheets containing oklch() or color-mix() (which crash html2canvas 1.4.1).
function extractSafeKatexCss() {
  const chunks = [];
  for (const sheet of Array.from(document.styleSheets || [])) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    const baseHref = sheet.href || window.location.href;
    for (const rule of Array.from(rules)) {
      const text = rule?.cssText || "";
      if (!text) continue;
      if (/oklch\s*\(|oklab\s*\(|color-mix\s*\(/i.test(text)) continue;

      const isKatexFont = rule.type === CSSRule.FONT_FACE_RULE && /KaTeX_/i.test(text);
      const isKatexRule = rule.selectorText && /\.katex/i.test(rule.selectorText);
      if (isKatexFont || isKatexRule) {
        chunks.push(absolutizeCssUrls(text, baseHref));
      }
    }
  }
  return chunks.join("\n");
}

function createIsolatedPdfFrame() {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText =
    "position:fixed;left:-10000px;top:0;width:820px;height:1400px;border:0;opacity:0;pointer-events:none;z-index:-1;";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const katexCss = extractSafeKatexCss();
  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
${katexCss}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #0f172a;
  font-family: Arial, Helvetica, sans-serif;
  -webkit-font-smoothing: antialiased;
}
#pdf-page {
  width: 760px;
  background: #ffffff;
  padding: 2px 0;
}
.katex .frac-line {
  border-bottom-width: 1px !important;
  min-height: 1px;
}
</style>
</head>
<body><div id="pdf-page"></div></body>
</html>`);
  doc.close();
  return { iframe, doc, pageEl: doc.getElementById("pdf-page") };
}

async function waitForPageImages(el) {
  const imgs = Array.from(el.querySelectorAll("img"));
  if (!imgs.length) return;
  await Promise.all(
    imgs.map(async (img) => {
      if (img.complete && img.naturalWidth > 0) {
        await img.decode?.().catch(() => {});
        return;
      }
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 2500);
        img.onload = () => { clearTimeout(timer); resolve(); };
        img.onerror = () => { clearTimeout(timer); resolve(); };
      });
    })
  );
}

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

function buildQuestionBlockHtml(q, idx, resolvedMap) {
  const qno = q.qno || idx + 1;
  const imgs = collectQuestionImages(q, resolvedMap);
  const opts = Array.isArray(q.options) ? q.options : [];
  const typeLabel = q.question_type === "numerical" ? "Numerical" : q.question_type === "multi" ? "Multi-Correct" : "Single Choice";
  return `
    <div style="padding:11px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;margin-bottom:9px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid #f1f5f9;">
        <div style="font-size:12.5px;font-weight:700;color:#0f2447;">
          Q.${qno} <span style="font-weight:600;color:#64748b;margin-left:6px;">${escHtml(q.subject || "")}${q.chapter ? ` · ${escHtml(q.chapter)}` : ""}</span>
        </div>
        <div style="font-size:11px;font-weight:700;color:#475569;">
          ${escHtml(typeLabel)} &nbsp;|&nbsp; +${Number(q.marks_correct ?? 4)} / ${Number(q.marks_wrong ?? -1)}
        </div>
      </div>
      ${q.prompt_latex ? `<div style="font-size:13px;line-height:1.52;color:#0f172a;margin-bottom:7px;">${renderMathHtml(q.prompt_latex)}</div>` : ""}
      ${
        imgs.length
          ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:7px;">${imgs
              .map(
                (src) =>
                  `<img src="${escHtml(src)}" style="max-height:185px;max-width:340px;object-fit:contain;border:1px solid #e2e8f0;border-radius:5px;padding:2px;background:#ffffff;" />`
              )
              .join("")}</div>`
          : ""
      }
      ${
        opts.length
          ? `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:3px;">${opts
              .map((o, oi) => {
                const key = String(o?.key || String.fromCharCode(65 + oi)).toUpperCase();
                const imgSrc = o?.data_url || (o?.signed_url ? resolvedMap.get(o.signed_url) : "") || "";
                return `
                  <div style="display:flex;align-items:flex-start;gap:6px;padding:5px 8px;border:1px solid #e2e8f0;border-radius:5px;background:#f8fafc;font-size:12px;">
                    <strong style="color:#1d4ed8;flex-shrink:0;">(${escHtml(key)})</strong>
                    <div style="flex:1;min-width:0;">
                      ${o?.text ? `<div>${renderMathHtml(o.text)}</div>` : ""}
                      ${imgSrc ? `<img src="${escHtml(imgSrc)}" style="max-height:95px;max-width:100%;object-fit:contain;margin-top:3px;border-radius:4px;" />` : ""}
                    </div>
                  </div>
                `;
              })
              .join("")}</div>`
          : `<div style="font-size:11.5px;color:#64748b;font-style:italic;margin-top:3px;">Numerical Value Question</div>`
      }
    </div>
  `;
}

/**
 * Exports a clean, paginated A4 Question Paper PDF (with KaTeX math & diagrams)
 * using an isolated iframe and whole-page batched rendering so the UI never freezes or crashes.
 */
export async function exportQuestionPaperPdf({
  test = {},
  questions = [],
  assignedStudents = [],
  token = "",
  onProgress = null,
}) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);

  const resolvedMap = await preloadCompactImages(questions, token, onProgress);

  const studentsLabel = assignedStudents.length
    ? assignedStudents.map((s) => `${s.student_name || s.student_id} (${s.student_id})`).join(", ")
    : "Assigned Mentees";

  const blocksHtml = [];
  blocksHtml.push(`
    <div style="padding:14px 18px;border:1.5px solid #cbd5e1;border-radius:9px;background:#f8fafc;margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <div style="font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#FF693D;">CAMPUS POINT · QUESTION PAPER</div>
          <h1 style="margin:4px 0 6px;font-size:19px;font-weight:700;color:#0f2447;">${escHtml(test.title || "CBT Question Paper")}</h1>
          <div style="font-size:12px;color:#475569;line-height:1.45;">
            <strong>Subjects:</strong> ${escHtml(test.subject || "General")} &nbsp;|&nbsp;
            <strong>Questions:</strong> ${questions.length} &nbsp;|&nbsp;
            <strong>Total Marks:</strong> ${Number(test.total_marks || 0)} &nbsp;|&nbsp;
            <strong>Duration:</strong> ${Number(test.duration_minutes || 180)} mins
          </div>
          <div style="font-size:11.5px;color:#334155;margin-top:4px;">
            <strong>Assigned Students:</strong> ${escHtml(studentsLabel)}
          </div>
        </div>
        <div style="padding:5px 10px;border-radius:6px;background:#eff6ff;border:1px solid #bfdbfe;color:#1d4ed8;font-size:11px;font-weight:700;white-space:nowrap;text-transform:uppercase;">
          ${escHtml(String(test.exam_mode || "jee_main").replace("_", " "))}
        </div>
      </div>
    </div>
  `);

  for (let i = 0; i < questions.length; i++) {
    blocksHtml.push(buildQuestionBlockHtml(questions[i], i, resolvedMap));
  }

  if (questions.length) {
    const answerKeyRows = questions
      .map((q, idx) => {
        const qno = q.qno || idx + 1;
        const ans = Array.isArray(q.correct_answer) ? q.correct_answer.join(",") : String(q.correct_answer ?? "-");
        return `<div style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#ffffff;"><strong>Q${qno}:</strong> ${escHtml(ans)}</div>`;
      })
      .join("");

    blocksHtml.push(`
      <div style="padding:12px 15px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;margin-top:4px;">
        <div style="font-size:13px;font-weight:700;color:#0f2447;margin-bottom:8px;">Answer Key Summary</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">${answerKeyRows}</div>
      </div>
    `);
  }

  const { iframe, doc: iframeDoc, pageEl } = createIsolatedPdfFrame();

  try {
    if (iframeDoc.fonts?.ready) {
      await iframeDoc.fonts.ready.catch(() => {});
    }

    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const footerReserve = 7;
    const contentW = pageW - margin * 2;
    const maxContentH = pageH - margin * 2 - footerReserve;
    // Match A4 aspect ratio for 760px width so pages pack cleanly without overflow
    const MAX_PAGE_PX = Math.floor((760 * maxContentH) / contentW);

    let pageNum = 0;

    const flushCurrentPage = async () => {
      if (!pageEl.children.length) return;
      pageNum++;
      onProgress?.({
        phase: "rendering",
        page: pageNum,
        estimatedTotal: Math.max(pageNum, Math.ceil(questions.length / 6) + 1),
      });

      await waitForPageImages(pageEl);

      const canvas = await html2canvas(pageEl, {
        scale: 1.35,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
        imageTimeout: 0,
        removeContainer: true,
        windowWidth: 780,
      });

      const imgData = canvas.toDataURL("image/jpeg", 0.82);
      const cw = canvas.width;
      const ch = canvas.height;
      // Release backing canvas immediately so memory never spikes
      canvas.width = 0;
      canvas.height = 0;

      if (pageNum > 1) pdf.addPage();

      let drawW = contentW;
      let drawH = (ch * drawW) / Math.max(1, cw);
      if (drawH > maxContentH) {
        const scaleFactor = maxContentH / drawH;
        drawH = maxContentH;
        drawW = drawW * scaleFactor;
      }

      pdf.addImage(imgData, "JPEG", margin, margin, drawW, drawH, undefined, "FAST");
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`${test.title || "Campus Point Question Paper"}`, margin, pageH - 6);
      pdf.text(`Page ${pageNum}`, pageW - margin, pageH - 6, { align: "right" });

      pageEl.innerHTML = "";
      await nextFrame();
    };

    for (let i = 0; i < blocksHtml.length; i++) {
      const wrapper = iframeDoc.createElement("div");
      wrapper.innerHTML = blocksHtml[i];
      const node = wrapper.firstElementChild;
      if (!node) continue;

      pageEl.appendChild(node);
      if (pageEl.children.length > 1 && pageEl.scrollHeight > MAX_PAGE_PX) {
        pageEl.removeChild(node);
        await flushCurrentPage();
        pageEl.appendChild(node);
      }
    }

    await flushCurrentPage();

    const safeName =
      String(test.title || "Question-Paper")
        .replace(/[^a-zA-Z0-9-_]+/g, "-")
        .replace(/^-+|-+$/g, "") || "Question-Paper";
    pdf.save(`${safeName}-Question-Paper.pdf`);
  } finally {
    iframe.remove();
    resolvedMap.clear();
  }
}
