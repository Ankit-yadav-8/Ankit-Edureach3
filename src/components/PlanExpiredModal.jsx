import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Lock, ShoppingBag, X } from "lucide-react";
import { purchasePathForPlan } from "../utils/planAccess.js";

/**
 * Polite lock screen / modal shown when a student clicks or tries to access
 * a plan whose access has been revoked by Admin.
 */
export default function PlanExpiredModal({
  open = true,
  plan = "",
  planLabel = "",
  purchasePath = "",
  onClose,
  secondaryLabel = "Close",
  onSecondary,
  blocking = false,
}) {
  const navigate = useNavigate();
  if (!open) return null;

  const targetPath = purchasePath || purchasePathForPlan(plan);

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
            cursor: "pointer",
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

      {planLabel && (
        <div
          style={{
            display: "inline-block",
            fontSize: 11,
            fontWeight: 700,
            color: "#9f1239",
            background: "#fff1f2",
            border: "1px solid #fecdd3",
            padding: "3px 10px",
            borderRadius: 999,
            marginBottom: 10,
          }}
        >
          {planLabel}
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

      <div style={{ fontSize: 14, color: "#475569", lineHeight: 1.6, marginBottom: 22 }}>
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

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {(onSecondary || onClose) && (
          <button
            type="button"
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
              cursor: "pointer",
            }}
          >
            {secondaryLabel}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (onClose && !blocking) onClose();
            navigate(targetPath);
          }}
          style={{
            flex: 1.6,
            minWidth: 160,
            padding: "12px 16px",
            borderRadius: 12,
            border: "none",
            background: "linear-gradient(135deg, #FF693D 0%, #ea580c 100%)",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: 13.5,
            cursor: "pointer",
            boxShadow: "0 6px 18px rgba(255, 90, 54, 0.3)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 7,
          }}
        >
          <ShoppingBag size={15} />
          Buy Again
        </button>
      </div>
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
      onClick={() => { if (onClose) onClose(); }}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 999999,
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
