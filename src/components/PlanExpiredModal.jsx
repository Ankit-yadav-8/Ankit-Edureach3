import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Lock, ShoppingBag, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";
import { useEnrol } from "./EnrolModal.jsx";
import { startPayment } from "../payments/razorpay.js";
import { displayPlanName, resolveCheckoutPlanKey } from "../utils/planAccess.js";

function readStoredPlanDetails(plan) {
  try {
    const raw = localStorage.getItem("cp:plans");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.plans) ? parsed.plans : [];
    return list.find((e) => e.plan === plan) || null;
  } catch {
    return null;
  }
}

/**
 * Polite lock screen / modal shown when a student clicks or tries to access
 * a plan whose access has been revoked by Admin. Clicking "Buy Again" opens the
 * Razorpay portal directly for that same batch and reactivates on success.
 */
export default function PlanExpiredModal({
  open = true,
  plan = "",
  planLabel = "",
  enrollment = null,
  onReactivated,
  onClose,
  secondaryLabel = "Close",
  onSecondary,
  blocking = false,
}) {
  const { user, token } = useAuth() || {};
  const enrol = useEnrol();
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");

  if (!open) return null;

  const friendlyName = displayPlanName(plan, planLabel);
  const checkoutPlan = resolveCheckoutPlanKey(plan);

  const handleDirectBuyAgain = async () => {
    if (paying) return;
    setPayError("");

    const saved = enrollment || readStoredPlanDetails(plan);
    const name = (saved?.name || user?.name || "").trim();
    const email = (saved?.email || user?.email || "").trim();
    const phone = String(saved?.phone || user?.phone || "").trim();
    const digits = phone.replace(/\D/g, "").slice(-10);

    // If profile details are missing, fall back cleanly to the checkout modal pre-set to this batch
    if (!name || !email || digits.length < 10) {
      if (enrol?.open) {
        if (onClose && !blocking) onClose();
        enrol.open(checkoutPlan);
        return;
      }
    }

    setPaying(true);
    try {
      await startPayment(
        {
          plan: checkoutPlan,
          name,
          email,
          phone: digits || phone,
          homeState: saved?.homeState || user?.homeState || "",
          parentEmail: saved?.parentEmail || "",
          currentClass: saved?.currentClass || user?.studentClass || "",
          targetExam: friendlyName || saved?.targetExam || "",
          jeeMainCrlRank: saved?.jeeMainCrlRank || "",
          jeeMainCategoryRank: saved?.jeeMainCategoryRank || "",
          jeeAdvCrlRank: saved?.jeeAdvCrlRank || "",
          jeeAdvCategoryRank: saved?.jeeAdvCategoryRank || "",
        },
        token
      );
      if (onReactivated) await onReactivated();
      if (onClose) onClose();
    } catch (e) {
      if (e?.message !== "CANCELLED") {
        setPayError(e?.message || "Payment could not be completed. Please try again.");
      }
    } finally {
      setPaying(false);
    }
  };

  const card = (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        width: "min(440px, 94vw)",
        background: "#ffffff",
        borderRadius: 24,
        padding: "30px 26px 24px",
        textAlign: "center",
        boxShadow: "0 25px 60px -15px rgba(15, 23, 42, 0.28)",
        border: "1px solid #fee2e2",
        boxSizing: "border-box",
        position: "relative",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {!blocking && onClose && (
        <button
          type="button"
          onClick={onClose}
          disabled={paying}
          aria-label="Close"
          style={{
            position: "absolute",
            top: 14,
            right: 14,
            width: 32,
            height: 32,
            borderRadius: "50%",
            border: "1px solid #e2e8f0",
            background: "#f8fafc",
            color: "#64748b",
            display: "grid",
            placeItems: "center",
            cursor: paying ? "not-allowed" : "pointer",
          }}
        >
          <X size={16} />
        </button>
      )}

      <div
        style={{
          width: 58,
          height: 58,
          borderRadius: 18,
          background: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)",
          border: "1px solid #fecdd3",
          display: "grid",
          placeItems: "center",
          margin: "0 auto 16px",
        }}
      >
        <Lock size={26} color="#e11d48" />
      </div>

      {friendlyName && (
        <div
          style={{
            display: "inline-block",
            fontSize: 11.5,
            fontWeight: 700,
            color: "#9f1239",
            background: "#fff1f2",
            border: "1px solid #fecdd3",
            padding: "4px 12px",
            borderRadius: 999,
            marginBottom: 10,
          }}
        >
          {friendlyName}
        </div>
      )}

      <h3
        style={{
          margin: "0 0 10px",
          fontSize: 20,
          fontWeight: 800,
          color: "#0f172a",
          letterSpacing: "-0.02em",
        }}
      >
        Your Plan Access Has Expired
      </h3>

      <div style={{ fontSize: 14, color: "#475569", lineHeight: 1.6, marginBottom: 18 }}>
        <p style={{ margin: "0 0 8px", fontWeight: 600, color: "#334155" }}>
          Your access to this plan is currently inactive.
        </p>
        <p style={{ margin: "0 0 10px" }}>
          To continue learning and enjoying all the features of this plan, please purchase the plan again.
        </p>
        <p style={{ margin: 0, fontWeight: 600, color: "#ff5a36" }}>
          Thank you for being part of our learning community! ❤️
        </p>
      </div>

      {payError && (
        <div
          style={{
            marginBottom: 14,
            padding: "9px 12px",
            borderRadius: 10,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {payError}
        </div>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {(onSecondary || onClose) && (
          <button
            type="button"
            disabled={paying}
            onClick={() => (onSecondary ? onSecondary() : onClose())}
            style={{
              flex: 1,
              minWidth: 110,
              padding: "12px 14px",
              borderRadius: 12,
              border: "1.5px solid #cbd5e1",
              background: "#f8fafc",
              color: "#334155",
              fontWeight: 700,
              fontSize: 13.5,
              cursor: paying ? "not-allowed" : "pointer",
            }}
          >
            {secondaryLabel}
          </button>
        )}
        <button
          type="button"
          disabled={paying}
          onClick={handleDirectBuyAgain}
          style={{
            flex: 1.6,
            minWidth: 160,
            padding: "12px 16px",
            borderRadius: 12,
            border: "none",
            background: paying
              ? "#fb923c"
              : "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: 13.5,
            cursor: paying ? "wait" : "pointer",
            boxShadow: "0 6px 18px rgba(255, 90, 54, 0.3)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
          }}
        >
          {paying ? <Loader2 size={15} style={{ animation: "cpModalSpin 0.8s linear infinite" }} /> : <ShoppingBag size={15} />}
          {paying ? "Opening Razorpay..." : "Buy Again"}
        </button>
      </div>

      <style>{"@keyframes cpModalSpin{to{transform:rotate(360deg)}}"}</style>

      {enrol?.open && (
        <button
          type="button"
          disabled={paying}
          onClick={() => {
            if (onClose && !blocking) onClose();
            enrol.open(checkoutPlan);
          }}
          style={{
            marginTop: 12,
            background: "none",
            border: "none",
            color: "#64748b",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            textDecoration: "underline",
          }}
        >
          Have a coupon or want to edit details?
        </button>
      )}
    </div>
  );

  if (blocking) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          padding: 20,
          background: "linear-gradient(180deg, #fff8f6 0%, #f8fafc 100%)",
          boxSizing: "border-box",
        }}
      >
        {card}
      </div>
    );
  }

  if (typeof document === "undefined") return card;

  return createPortal(
    <div
      onClick={() => { if (!paying && onClose) onClose(); }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 3500,
        background: "rgba(15, 23, 42, 0.62)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        boxSizing: "border-box",
      }}
    >
      {card}
    </div>,
    document.body
  );
}
