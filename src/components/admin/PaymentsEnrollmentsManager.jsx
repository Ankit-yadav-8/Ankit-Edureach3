import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  XCircle,
  Users,
} from "lucide-react";
import { API_BASE } from "../../auth/api.js";
import { daysSinceEnrollment, subscribePlanAccessEvents } from "../../utils/planAccess.js";

const SORA = "Sora, sans-serif";

function fmtDate(iso) {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDays(days) {
  const n = Math.max(0, Number(days) || 0);
  return n === 1 ? "1 day" : `${n} days`;
}

export default function PaymentsEnrollmentsManager({ adminToken }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all"); // all | active | revoked | paid | pending | failed
  const [busyId, setBusyId] = useState("");
  const fetchSeqRef = useRef(0);
  const mutatingIdsRef = useRef(new Set());

  const fetchRows = useCallback(async (silent = false) => {
    if (!adminToken) return;
    const seq = ++fetchSeqRef.current;
    if (!silent) setLoading(true);
    setErr("");
    try {
      const res = await fetch(`${API_BASE}/api/payment/admin-enrollments`, {
        headers: { "x-admin-token": adminToken },
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);
      if (seq !== fetchSeqRef.current) return; // Discard stale overlapping fetch
      setRows((prev) => {
        const fetched = data.enrollments || [];
        if (mutatingIdsRef.current.size === 0) return fetched;
        const prevMap = new Map(prev.map((r) => [r._id, r]));
        return fetched.map((r) => (mutatingIdsRef.current.has(r._id) && prevMap.has(r._id) ? prevMap.get(r._id) : r));
      });
    } catch (e) {
      if (!silent) setErr(e?.message || "Could not load enrollments");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    fetchRows(false);
  }, [fetchRows]);

  // Real-time SSE sync + background refresh so multi-admin or payment webhooks appear live
  useEffect(() => {
    if (!adminToken) return undefined;
    return subscribePlanAccessEvents({
      adminToken,
      pollMs: 25000,
      onEvent: (ev) => {
        if (ev?.enrollmentId && mutatingIdsRef.current.has(ev.enrollmentId)) return;
        fetchRows(true);
      },
    });
  }, [adminToken, fetchRows]);

  const handleSetAccess = async (row, nextStatus) => {
    if (!row?._id || mutatingIdsRef.current.has(row._id)) return;
    const currentStatus = row.accessStatus === "revoked" ? "revoked" : "active";
    if (currentStatus === nextStatus) return;

    fetchSeqRef.current += 1; // Invalidate any in-flight poll/SSE fetch so it never reverts this change
    mutatingIdsRef.current.add(row._id);
    setBusyId(row._id);
    setErr("");
    const prevRows = rows;
    setRows((list) =>
      list.map((r) =>
        r._id === row._id
          ? {
              ...r,
              accessStatus: nextStatus,
              revokedAt: nextStatus === "revoked" ? new Date().toISOString() : null,
            }
          : r
      )
    );

    try {
      const res = await fetch(`${API_BASE}/api/payment/enrollments/${row._id}/access`, {
        method: "PATCH",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "x-admin-token": adminToken,
        },
        body: JSON.stringify({ accessStatus: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update plan access");
      const updatedSet = new Set(Array.isArray(data.updatedIds) ? data.updatedIds : [row._id]);
      setRows((list) =>
        list.map((r) => {
          if (r._id === row._id && data.enrollment) return data.enrollment;
          if (updatedSet.has(r._id)) {
            return {
              ...r,
              accessStatus: nextStatus,
              revokedAt: nextStatus === "revoked" ? new Date().toISOString() : null,
            };
          }
          return r;
        })
      );
    } catch (e) {
      setRows(prevRows);
      setErr(e?.message || "Failed to update access status");
    } finally {
      mutatingIdsRef.current.delete(row._id);
      setBusyId("");
    }
  };

  const counts = useMemo(() => {
    let active = 0;
    let revoked = 0;
    let successful = 0;
    let pending = 0;
    let failed = 0;
    for (const r of rows) {
      if (r.accessStatus === "revoked") revoked++;
      else active++;
      if (r.status === "paid") successful++;
      else if (r.status === "failed") failed++;
      else pending++;
    }
    return { total: rows.length, active, revoked, successful, pending, failed };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === "active" && r.accessStatus === "revoked") return false;
      if (filter === "revoked" && r.accessStatus !== "revoked") return false;
      if (filter === "paid" && r.status !== "paid") return false;
      if (filter === "pending" && r.status !== "created") return false;
      if (filter === "failed" && r.status !== "failed") return false;
      if (!q) return true;
      const haystack = `${r.name || ""} ${r.email || ""} ${r.phone || ""} ${r.studentId || ""} ${r.planLabel || ""} ${r.plan || ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, filter, search]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(185px, 100%), 1fr))", gap: 12 }}>
        <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", border: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "#fff7ed", display: "grid", placeItems: "center" }}>
            <Users size={18} color="#FF693D" />
          </div>
          <div>
            <div style={{ fontFamily: SORA, fontWeight: 800, fontSize: 19, color: "#0f172a", lineHeight: 1 }}>{counts.total}</div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 3, fontWeight: 600 }}>Total Enrollments</div>
          </div>
        </div>

        <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", border: "1px solid #bbf7d0", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "#f0fdf4", display: "grid", placeItems: "center" }}>
            <ShieldCheck size={18} color="#16a34a" />
          </div>
          <div>
            <div style={{ fontFamily: SORA, fontWeight: 800, fontSize: 19, color: "#15803d", lineHeight: 1 }}>{counts.active}</div>
            <div style={{ fontSize: 11, color: "#166534", marginTop: 3, fontWeight: 600 }}>Active Access</div>
          </div>
        </div>

        <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", border: "1px solid #fecdd3", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "#fff1f2", display: "grid", placeItems: "center" }}>
            <ShieldOff size={18} color="#dc2626" />
          </div>
          <div>
            <div style={{ fontFamily: SORA, fontWeight: 800, fontSize: 19, color: "#b91c1c", lineHeight: 1 }}>{counts.revoked}</div>
            <div style={{ fontSize: 11, color: "#9f1239", marginTop: 3, fontWeight: 600 }}>Revoked Access</div>
          </div>
        </div>

        <div style={{ background: "#ffffff", borderRadius: 12, padding: "14px 16px", border: "1px solid #fde68a", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: "#fffbeb", display: "grid", placeItems: "center" }}>
            <Clock size={18} color="#d97706" />
          </div>
          <div>
            <div style={{ fontFamily: SORA, fontWeight: 800, fontSize: 19, color: "#b45309", lineHeight: 1 }}>{counts.pending + counts.failed}</div>
            <div style={{ fontSize: 11, color: "#92400e", marginTop: 3, fontWeight: 600 }}>Pending / Failed ({counts.pending}/{counts.failed})</div>
          </div>
        </div>
      </div>

      {err && (
        <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", borderRadius: 10, padding: "10px 14px", fontSize: 12.5, fontWeight: 600 }}>
          {err}
        </div>
      )}

      {/* Main Card */}
      <div style={{ background: "#ffffff", borderRadius: 14, border: "1px solid #e2e8f0", overflow: "hidden", boxShadow: "0 2px 10px rgba(15,23,42,0.03)" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid #f1f5f9", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontFamily: SORA, fontWeight: 800, fontSize: 14, color: "#0f172a" }}>
              Payments &amp; Enrollments Access Control
            </div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
              Manage individual student plan access in real time. Revoking one plan does not affect other plans purchased by the student.
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ position: "relative" }}>
              <Search size={13} color="#94a3b8" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }} />
              <input
                type="text"
                placeholder="Search student, CP ID, email or plan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ height: 34, padding: "0 10px 0 30px", borderRadius: 8, border: "1.5px solid #cbd5e1", fontSize: 12, outline: "none", minWidth: 230 }}
              />
            </div>
            <button
              type="button"
              onClick={() => fetchRows(false)}
              disabled={loading}
              style={{
                height: 34,
                padding: "0 12px",
                borderRadius: 8,
                border: "1px solid #e2e8f0",
                background: "#f8fafc",
                color: "#334155",
                fontSize: 12,
                fontWeight: 700,
                cursor: loading ? "wait" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <RefreshCw size={13} style={loading ? { animation: "admSpin 1s linear infinite" } : undefined} />
              Refresh
            </button>
          </div>
        </div>

        {/* Filter Chips */}
        <div style={{ padding: "10px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[
            { k: "all", label: `All (${counts.total})` },
            { k: "active", label: `Active (${counts.active})` },
            { k: "revoked", label: `Revoked (${counts.revoked})` },
            { k: "paid", label: `Successful (${counts.successful})` },
            { k: "pending", label: `Pending (${counts.pending})` },
            { k: "failed", label: `Failed (${counts.failed})` },
          ].map((f) => {
            const on = filter === f.k;
            return (
              <button
                key={f.k}
                type="button"
                onClick={() => setFilter(f.k)}
                style={{
                  padding: "5px 11px",
                  borderRadius: 999,
                  border: `1px solid ${on ? "#FF693D" : "#cbd5e1"}`,
                  background: on ? "#FF693D" : "#ffffff",
                  color: on ? "#ffffff" : "#475569",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {loading && rows.length === 0 ? (
          <div style={{ padding: "44px 20px", textAlign: "center", color: "#64748b", fontSize: 13 }}>
            Loading enrollments...
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: "44px 20px", textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
            No matching enrollments found.
          </div>
        ) : (
          <div className="cp-custom-scroll" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 1020, borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1.5px solid #e2e8f0" }}>
                  {["Student Name", "Enrollment Date", "Days Since Enrollment", "Purchased Plan", "Payment Status", "Access Status", "Action"].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: "10px 12px",
                        textAlign: h === "Action" ? "right" : "left",
                        fontSize: 10.5,
                        fontWeight: 800,
                        color: "#64748b",
                        letterSpacing: "0.04em",
                        textTransform: "uppercase",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const isRevoked = r.accessStatus === "revoked";
                  const days = r.daysSinceEnrollment ?? daysSinceEnrollment(r.createdAt);
                  const payLabel = r.paymentStatusLabel || (r.status === "paid" ? "Successful" : r.status === "failed" ? "Failed" : "Pending");
                  const isRowBusy = busyId === r._id;

                  const payBadge =
                    payLabel === "Successful"
                      ? { bg: "#dcfce7", fg: "#15803d", bd: "#bbf7d0", Icon: CheckCircle2 }
                      : payLabel === "Failed"
                        ? { bg: "#fee2e2", fg: "#b91c1c", bd: "#fecaca", Icon: XCircle }
                        : { bg: "#fef3c7", fg: "#b45309", bd: "#fde68a", Icon: Clock };

                  return (
                    <tr
                      key={r._id}
                      style={{
                        borderBottom: "1px solid #f1f5f9",
                        background: isRevoked ? "#fffafa" : "#ffffff",
                      }}
                    >
                      {/* Student Name */}
                      <td style={{ padding: "11px 12px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                          <div
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: "50%",
                              background: isRevoked ? "#fee2e2" : "#fff7ed",
                              color: isRevoked ? "#b91c1c" : "#ea580c",
                              fontWeight: 800,
                              fontSize: 12,
                              display: "grid",
                              placeItems: "center",
                              flexShrink: 0,
                            }}
                          >
                            {(r.name || r.phone || "S").charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontWeight: 700, color: "#0f172a", fontSize: 12.5 }}>{r.name || "-"}</span>
                              {r.studentId && (
                                <span style={{ fontFamily: "monospace", fontSize: 10.5, fontWeight: 700, color: "#475569", background: "#f1f5f9", padding: "1px 6px", borderRadius: 4 }}>
                                  {r.studentId}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                              {r.email || r.phone || "-"}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Enrollment Date */}
                      <td style={{ padding: "11px 12px", color: "#334155", fontSize: 11.5, whiteSpace: "nowrap" }}>
                        {fmtDate(r.createdAt)}
                      </td>

                      {/* Days Since Enrollment */}
                      <td style={{ padding: "11px 12px", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: "#0f172a",
                            background: "#f1f5f9",
                            border: "1px solid #e2e8f0",
                            padding: "3px 9px",
                            borderRadius: 999,
                          }}
                        >
                          {fmtDays(days)}
                        </span>
                      </td>

                      {/* Purchased Plan */}
                      <td style={{ padding: "11px 12px" }}>
                        <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 12 }}>{r.planLabel || r.plan}</div>
                        <div style={{ fontSize: 10.5, color: "#94a3b8", fontFamily: "monospace" }}>
                          {r.plan} · ₹{Number(r.amount || 0).toLocaleString("en-IN")}
                        </div>
                      </td>

                      {/* Payment Status */}
                      <td style={{ padding: "11px 12px", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11,
                            fontWeight: 700,
                            color: payBadge.fg,
                            background: payBadge.bg,
                            border: `1px solid ${payBadge.bd}`,
                            padding: "3px 9px",
                            borderRadius: 999,
                          }}
                        >
                          <payBadge.Icon size={12} />
                          {payLabel}
                        </span>
                      </td>

                      {/* Access Status */}
                      <td style={{ padding: "11px 12px", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            fontSize: 11,
                            fontWeight: 800,
                            color: isRevoked ? "#b91c1c" : "#15803d",
                            background: isRevoked ? "#fee2e2" : "#dcfce7",
                            border: `1px solid ${isRevoked ? "#fecaca" : "#bbf7d0"}`,
                            padding: "3px 10px",
                            borderRadius: 999,
                          }}
                        >
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: isRevoked ? "#dc2626" : "#16a34a",
                            }}
                          />
                          {isRevoked ? "Revoked" : "Active"}
                        </span>
                      </td>

                      {/* Action Buttons: Active & Revoke */}
                      <td style={{ padding: "11px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => handleSetAccess(r, "active")}
                            aria-pressed={!isRevoked}
                            style={{
                              padding: "5px 11px",
                              borderRadius: 7,
                              border: `1.5px solid ${!isRevoked ? "#15803d" : "#bbf7d0"}`,
                              background: !isRevoked ? "#16a34a" : "#f0fdf4",
                              color: !isRevoked ? "#ffffff" : "#15803d",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: isRowBusy ? "wait" : !isRevoked ? "default" : "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              boxShadow: !isRevoked ? "0 2px 6px rgba(22,163,74,0.25)" : "none",
                            }}
                          >
                            <ShieldCheck size={12} />
                            Active
                          </button>
                          <button
                            type="button"
                            disabled={isRowBusy}
                            onClick={() => handleSetAccess(r, "revoked")}
                            aria-pressed={isRevoked}
                            style={{
                              padding: "5px 11px",
                              borderRadius: 7,
                              border: `1.5px solid ${isRevoked ? "#b91c1c" : "#fecaca"}`,
                              background: isRevoked ? "#dc2626" : "#fff1f2",
                              color: isRevoked ? "#ffffff" : "#b91c1c",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: isRowBusy ? "wait" : isRevoked ? "default" : "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              boxShadow: isRevoked ? "0 2px 6px rgba(220,38,38,0.25)" : "none",
                            }}
                          >
                            <ShieldOff size={12} />
                            Revoke
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
