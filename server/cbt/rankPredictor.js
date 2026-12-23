/**
 * Server-side Rank & Percentile Predictor for Full-Syllabus CBT Exams.
 * Mirrors the exact JEE Main & JEE Advanced calibration tables and formulas
 * from `src/utils/rankPredictor.js` so CBT test results match Campus Point's
 * Rank Predictor consistently.
 */

const TOTAL_CANDIDATES_MAIN = 1400000;
const TOTAL_CANDIDATES_ADV = 180000;

// Calibrated JEE Main 2026 marks (out of 300) -> CRL
const MAIN_TABLE = [
  [300, 14],
  [275, 700],
  [250, 1000],
  [230, 2400],
  [215, 5000],
  [200, 8200],
  [190, 11600],
  [179, 13500],
  [165, 21200],
  [150, 35000],
  [135, 49000],
  [120, 70000],
  [105, 98000],
  [90, 140000],
  [75, 210000],
  [60, 308000],
  [45, 420000],
  [30, 560000],
  [15, 770000],
  [0, 1190000],
];

// Calibrated JEE Advanced 2026 bands: [marksHi, marksLo, ref25Lo, ref25Hi, proj26Lo, proj26Hi]
const ADV_BANDS = [
  [360, 278, 1, 101, 1, 80],
  [278, 262, 101, 200, 80, 200],
  [262, 234, 201, 500, 180, 480],
  [234, 208, 501, 1000, 480, 950],
  [208, 193, 1001, 1500, 950, 1450],
  [193, 181, 1501, 2000, 1450, 1950],
  [181, 172, 2001, 2500, 1950, 2450],
  [172, 165, 2501, 3000, 2450, 2950],
  [165, 154, 3001, 4000, 2950, 3900],
  [154, 149, 4001, 4500, 3900, 4400],
  [149, 145, 4501, 5000, 4400, 4900],
  [145, 135, 5001, 6701, 4900, 6600],
  [135, 120, 6801, 9901, 6700, 9800],
  [120, 110, 10001, 13001, 9900, 12900],
  [110, 105, 13101, 14901, 13000, 14800],
  [105, 100, 15001, 17001, 14900, 16900],
  [100, 94, 17101, 19901, 17000, 20000],
  [94, 74, 20000, 23000, 20000, 23000],
];

const ADV_GENERAL_AGG_CUTOFF = 70;
const ADV_GENERAL_SUB_CUTOFF = 10;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function interpMain(marksOn300) {
  const m = clamp(marksOn300, 0, MAIN_TABLE[0][0]);
  for (let i = 0; i < MAIN_TABLE.length - 1; i += 1) {
    const [hiM, hiR] = MAIN_TABLE[i];
    const [loM, loR] = MAIN_TABLE[i + 1];
    if (m <= hiM && m >= loM) {
      const t = (hiM - m) / (hiM - loM || 1);
      return Math.round(hiR + t * (loR - hiR));
    }
  }
  return MAIN_TABLE[MAIN_TABLE.length - 1][1];
}

function interpAdvBand(marksOn360) {
  for (const [hi, lo, _r25lo, _r25hi, r26lo, r26hi] of ADV_BANDS) {
    if (marksOn360 <= hi && marksOn360 >= lo) {
      const frac = (hi - marksOn360) / Math.max(hi - lo, 1);
      return {
        crlLo: r26lo,
        crlHi: r26hi,
        crl: Math.max(1, Math.round(r26lo + frac * (r26hi - r26lo))),
      };
    }
  }
  return null;
}

function findSubjectMarks(subjectBreakdown, prefix) {
  if (!Array.isArray(subjectBreakdown)) return null;
  const hit = subjectBreakdown.find((s) =>
    String(s?.subject || "").toLowerCase().includes(prefix)
  );
  if (!hit) return null;
  return {
    marks: Number(hit.marks || 0),
    maxMarks: Number(hit.maxMarks || 0),
  };
}

/**
 * Computes predicted JEE Main or JEE Advanced percentile & AIR from test scores.
 * @param {object} opts
 * @param {string} opts.examMode - 'jee_main' | 'jee_advanced'
 * @param {number} opts.score - Obtained raw score
 * @param {number} opts.maxMarks - Test maximum marks
 * @param {Array} [opts.subjectBreakdown] - Evaluated per-subject marks
 */
export function predictCbtPercentileAndRank({
  examMode,
  score,
  maxMarks,
  subjectBreakdown = [],
}) {
  const mode = String(examMode || "").toLowerCase();
  const s = Number(score || 0);
  const max = Number(maxMarks || 0);

  if (mode === "jee_advanced") {
    const scaleMax = 360;
    const rawScaled = max > 0 ? (s / max) * scaleMax : s;
    const scaledTotal = clamp(rawScaled, 0, scaleMax);

    const phy = findSubjectMarks(subjectBreakdown, "phys");
    const chem = findSubjectMarks(subjectBreakdown, "chem");
    const math = findSubjectMarks(subjectBreakdown, "math");
    const subScaled = (sub) =>
      sub && sub.maxMarks > 0 ? (sub.marks / sub.maxMarks) * 120 : 120;

    const pScaled = phy ? subScaled(phy) : scaledTotal / 3;
    const cScaled = chem ? subScaled(chem) : scaledTotal / 3;
    const mScaled = math ? subScaled(math) : scaledTotal / 3;

    const qualified =
      rawScaled >= ADV_GENERAL_AGG_CUTOFF &&
      (!phy || pScaled >= ADV_GENERAL_SUB_CUTOFF) &&
      (!chem || cScaled >= ADV_GENERAL_SUB_CUTOFF) &&
      (!math || mScaled >= ADV_GENERAL_SUB_CUTOFF);

    let crl;
    let crlLo;
    let crlHi;
    if (scaledTotal >= 74) {
      const band = interpAdvBand(scaledTotal);
      crl = band.crl;
      crlLo = band.crlLo;
      crlHi = band.crlHi;
    } else if (rawScaled <= 0) {
      crl = TOTAL_CANDIDATES_ADV;
      crlLo = 175000;
      crlHi = TOTAL_CANDIDATES_ADV;
    } else {
      // Smoothly extrapolate below 74 marks across the 1.8L JEE Advanced pool
      const frac = clamp(rawScaled / 74, 0, 1);
      crl = Math.round(TOTAL_CANDIDATES_ADV - frac * (TOTAL_CANDIDATES_ADV - 23000));
      crlLo = Math.max(23000, Math.round(crl * 0.9));
      crlHi = Math.min(TOTAL_CANDIDATES_ADV, Math.round(crl * 1.1));
    }

    const percentile = Number(
      clamp((1 - crl / TOTAL_CANDIDATES_ADV) * 100, 0, 99.99).toFixed(2)
    );

    return {
      percentile,
      predictedRank: {
        exam: "JEE Advanced",
        exam_mode: "jee_advanced",
        crl,
        crlLo,
        crlHi,
        percentile,
        qualified,
        scaledScore: Math.round(rawScaled * 100) / 100,
        scaleMax,
        candidatesPool: TOTAL_CANDIDATES_ADV,
        source: "jee_advanced_rank_predictor",
      },
    };
  }

  // Default full-syllabus JEE Main rank predictor (out of 300)
  const scaleMax = 300;
  const rawScaled = max > 0 ? (s / max) * scaleMax : s;

  let crl;
  if (rawScaled < 0) {
    // Negative marks (< 0/300) sit below the 0-mark 11.9L anchor smoothly
    const negFrac = clamp(Math.abs(rawScaled) / 75, 0, 1);
    crl = Math.round(1190000 + negFrac * (TOTAL_CANDIDATES_MAIN - 1190000 - 7000));
  } else {
    crl = Math.max(1, interpMain(rawScaled));
  }

  const spread =
    rawScaled >= 190 ? 0.06 : rawScaled >= 150 ? 0.1 : rawScaled >= 105 ? 0.14 : 0.18;
  const crlLo = Math.max(1, Math.round(crl * (1 - spread)));
  const crlHi = Math.min(TOTAL_CANDIDATES_MAIN, Math.round(crl * (1 + spread)));

  const percentile = Number(
    clamp(100 * (1 - (crl - 1) / TOTAL_CANDIDATES_MAIN), 0, 99.99).toFixed(2)
  );

  return {
    percentile,
    predictedRank: {
      exam: "JEE Main",
      exam_mode: "jee_main",
      crl,
      crlLo,
      crlHi,
      percentile,
      qualified: percentile >= 93,
      scaledScore: Math.round(rawScaled * 100) / 100,
      scaleMax,
      candidatesPool: TOTAL_CANDIDATES_MAIN,
      source: "jee_main_rank_predictor",
    },
  };
}
