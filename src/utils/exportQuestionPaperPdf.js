import katex from "katex";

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
      const rendered = katex.renderToString(expr.trim(), { displayMode, throwOnError: false, strict: false });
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

function collectQuestionImages(q) {
  const out = [];
  const seen = new Set();
  if (q?.prompt_image_data_url || q?.prompt_image_signed_url) {
    const key = q.prompt_image_url || q.prompt_image_signed_url || "primary";
    seen.add(key);
    out.push(q.prompt_image_data_url || q.prompt_image_signed_url);
  }
  if (Array.isArray(q?.prompt_images)) {
    for (const im of q.prompt_images) {
      const src = im?.data_url || im?.signed_url;
      if (!src) continue;
      const key = im.path || im.signed_url || src;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(src);
    }
  }
  return out;
}

function waitForContainerImages(container) {
  const imgs = Array.from(container.querySelectorAll("img"));
  if (!imgs.length) return Promise.resolve();
  return Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, 6000);
        img.onload = () => { clearTimeout(timer); resolve(); };
        img.onerror = () => { clearTimeout(timer); resolve(); };
      });
    })
  );
}

/**
 * Exports a clean, paginated A4 Question Paper PDF (with KaTeX math & embedded diagrams)
 * for a test assigned to the mentor's student(s).
 */
export async function exportQuestionPaperPdf({ test = {}, questions = [], assignedStudents = [] }) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);

  const container = document.createElement("div");
  container.style.cssText =
    "position:fixed;left:-100000px;top:0;width:760px;background:#ffffff;color:#0f172a;font-family:'Plus Jakarta Sans','DM Sans',Arial,sans-serif;padding:0;margin:0;box-sizing:border-box;";

  const studentsLabel = assignedStudents.length
    ? assignedStudents.map((s) => `${s.student_name || s.student_id} (${s.student_id})`).join(", ")
    : "Assigned Mentees";

  const headerHtml = `
    <div data-pdf-block="1" style="padding:16px 20px;border:1.5px solid #cbd5e1;border-radius:10px;background:#f8fafc;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
        <div>
          <div style="font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#FF693D;">CAMPUS POINT · QUESTION PAPER</div>
          <h1 style="margin:4px 0 6px;font-size:20px;font-weight:800;color:#0f2447;">${escHtml(test.title || "CBT Question Paper")}</h1>
          <div style="font-size:12px;color:#475569;line-height:1.45;">
            <strong>Subjects:</strong> ${escHtml(test.subject || "General")} &nbsp;|&nbsp;
            <strong>Questions:</strong> ${questions.length} &nbsp;|&nbsp;
            <strong>Total Marks:</strong> ${Number(test.total_marks || 0)} &nbsp;|&nbsp;
            <strong>Duration:</strong> ${Number(test.duration_minutes || 180)} mins
          </div>
          <div style="font-size:11.5px;color:#334155;margin-top:5px;">
            <strong>Assigned Students:</strong> ${escHtml(studentsLabel)}
          </div>
        </div>
        <div style="padding:5px 10px;border-radius:6px;background:#eff6ff;border:1px solid #bfdbfe;color:#1d4ed8;font-size:11px;font-weight:700;white-space:nowrap;text-transform:uppercase;">
          ${escHtml(String(test.exam_mode || "jee_main").replace("_", " "))}
        </div>
      </div>
    </div>
  `;

  const questionBlocksHtml = questions
    .map((q, idx) => {
      const qno = q.qno || idx + 1;
      const imgs = collectQuestionImages(q);
      const opts = Array.isArray(q.options) ? q.options : [];
      const typeLabel = q.question_type === "numerical" ? "Numerical" : q.question_type === "multi" ? "Multi-Correct" : "Single Choice";
      return `
        <div data-pdf-block="1" style="padding:13px 15px;border:1px solid #e2e8f0;border-radius:9px;background:#ffffff;margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #f1f5f9;">
            <div style="font-size:12.5px;font-weight:800;color:#0f2447;">
              Q.${qno} <span style="font-weight:600;color:#64748b;margin-left:6px;">${escHtml(q.subject || "")}${q.chapter ? ` · ${escHtml(q.chapter)}` : ""}</span>
            </div>
            <div style="font-size:11px;font-weight:700;color:#475569;">
              ${escHtml(typeLabel)} &nbsp;|&nbsp; +${Number(q.marks_correct ?? 4)} / ${Number(q.marks_wrong ?? -1)}
            </div>
          </div>
          ${q.prompt_latex ? `<div style="font-size:13px;line-height:1.55;color:#0f172a;margin-bottom:8px;">${renderMathHtml(q.prompt_latex)}</div>` : ""}
          ${
            imgs.length
              ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;">${imgs
                  .map(
                    (src) =>
                      `<img src="${escHtml(src)}" style="max-height:200px;max-width:340px;object-fit:contain;border:1px solid #e2e8f0;border-radius:6px;padding:3px;background:#fff;" />`
                  )
                  .join("")}</div>`
              : ""
          }
          ${
            opts.length
              ? `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin-top:4px;">${opts
                  .map((o, oi) => {
                    const key = String(o?.key || String.fromCharCode(65 + oi)).toUpperCase();
                    const imgSrc = o?.data_url || o?.signed_url || "";
                    return `
                      <div style="display:flex;align-items:flex-start;gap:6px;padding:6px 8px;border:1px solid #f1f5f9;border-radius:6px;background:#f8fafc;font-size:12px;">
                        <strong style="color:#1d4ed8;flex-shrink:0;">(${escHtml(key)})</strong>
                        <div style="flex:1;min-width:0;">
                          ${o?.text ? `<div>${renderMathHtml(o.text)}</div>` : ""}
                          ${imgSrc ? `<img src="${escHtml(imgSrc)}" style="max-height:105px;max-width:100%;object-fit:contain;margin-top:3px;border-radius:4px;" />` : ""}
                        </div>
                      </div>
                    `;
                  })
                  .join("")}</div>`
              : `<div style="font-size:11.5px;color:#64748b;font-style:italic;margin-top:4px;">Numerical Value Question</div>`
          }
        </div>
      `;
    })
    .join("");

  const answerKeyRows = questions
    .map((q, idx) => {
      const qno = q.qno || idx + 1;
      const ans = Array.isArray(q.correct_answer) ? q.correct_answer.join(",") : String(q.correct_answer ?? "-");
      return `<div style="padding:4px 8px;border:1px solid #e2e8f0;border-radius:5px;font-size:11.5px;background:#f8fafc;"><strong>Q${qno}:</strong> ${escHtml(ans)}</div>`;
    })
    .join("");

  const answerKeyHtml = questions.length
    ? `
      <div data-pdf-block="1" style="padding:13px 15px;border:1px solid #cbd5e1;border-radius:9px;background:#f8fafc;margin-top:6px;">
        <div style="font-size:13px;font-weight:800;color:#0f2447;margin-bottom:8px;">Answer Key Summary</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">${answerKeyRows}</div>
      </div>
    `
    : "";

  container.innerHTML = headerHtml + questionBlocksHtml + answerKeyHtml;
  document.body.appendChild(container);

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready.catch(() => {});
    }
    await waitForContainerImages(container);

    const blocks = Array.from(container.querySelectorAll("[data-pdf-block]"));
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 10;
    const contentW = pageW - margin * 2;
    const maxContentH = pageH - margin * 2;
    let y = margin;

    for (const block of blocks) {
      const canvas = await html2canvas(block, {
        scale: 2,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
      });
      const imgData = canvas.toDataURL("image/jpeg", 0.92);
      let drawW = contentW;
      let drawH = (canvas.height * drawW) / canvas.width;

      if (drawH > maxContentH) {
        const scaleFactor = maxContentH / drawH;
        drawH = maxContentH;
        drawW = drawW * scaleFactor;
      }

      if (y + drawH > pageH - margin && y > margin) {
        doc.addPage();
        y = margin;
      }

      doc.addImage(imgData, "JPEG", margin, y, drawW, drawH, undefined, "FAST");
      y += drawH + 2.5;
    }

    const safeName = String(test.title || "Question-Paper")
      .replace(/[^a-zA-Z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "Question-Paper";
    doc.save(`${safeName}-Question-Paper.pdf`);
  } finally {
    container.remove();
  }
}
