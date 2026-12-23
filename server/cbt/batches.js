// Canonical batch normalization & compatibility helpers for CBT visibility and
// cross-batch isolation. Keeps duration/region variants (`-6m`, `-intl`)
// unified under their batch while keeping distinct tracks separate.

export function canonicalBatchPlan(plan) {
  const p = String(plan || "").trim().toLowerCase();
  if (!p) return "";
  if (p === "all") return "all";
  return p.replace(/-(6m|intl)$/i, "");
}

export function areBatchPlansCompatible(testBatchPlan, studentBatchPlan) {
  const target = canonicalBatchPlan(testBatchPlan);
  const student = canonicalBatchPlan(studentBatchPlan);

  if (!target || target === "all") return true;
  if (!student) return false;
  if (target === student) return true;

  // Legacy generic tag `mentor-neet` matches both NEET 2027 & NEET 2028 tracks
  if (target === "mentor-neet" && (student === "mentor-neet-2027" || student === "mentor-neet-2028")) {
    return true;
  }
  return false;
}
