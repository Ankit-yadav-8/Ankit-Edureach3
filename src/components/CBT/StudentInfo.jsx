import React, { useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2, ShieldAlert, User } from "lucide-react";

// Resizes image cleanly on an offscreen canvas so student avatar uploads stay
// lightweight (<150 KB) and sharp across NTA sidebars.
export async function resizeAvatarDataUrl(file, maxDim = 420) {
  const rawUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected image"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Invalid image file"));
    el.src = rawUrl;
  });

  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

export default function StudentInfo({
  profile,
  variant = "sidebar",
  onUploadPhoto,
}) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUploadPhoto) return;
    setErr("");
    setUploading(true);
    try {
      const dataUrl = await resizeAvatarDataUrl(file);
      await onUploadPhoto(dataUrl);
    } catch (uploadErr) {
      setErr(uploadErr?.message || "Photo upload failed");
    } finally {
      setUploading(false);
    }
  };

  const photoUrl = profile?.photoSignedUrl;
  const initials = String(profile?.studentName || "S")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  if (variant === "sidebar") {
    return (
      <div className="cbt-sidebar-student">
        <div className="cbt-avatar-box">
          {photoUrl ? <img src={photoUrl} alt={profile?.studentName || "Student"} /> : initials || <User size={22} />}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {profile?.studentName || "Student"}
          </div>
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 600 }}>
            {profile?.studentId || "CP-STUDENT"}
          </div>
        </div>
      </div>
    );
  }

  // Dashboard / Pre-exam card with Photo upload & update prompt
  return (
    <div
      className="cbt-square-card"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        flexWrap: "wrap",
        borderColor: profile?.hasPhoto ? "#e2e8f0" : "#f59e0b",
        background: profile?.hasPhoto ? "#ffffff" : "#fffbeb",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
        <div
          className="cbt-avatar-box"
          style={{ width: 64, height: 64, borderRadius: 8, fontSize: 18, background: "#e2e8f0" }}
        >
          {photoUrl ? <img src={photoUrl} alt={profile?.studentName || "Student"} /> : initials || <User size={26} />}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
              {profile?.studentName || "Student"}
            </span>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 4,
                background: "#eff6ff",
                color: "#1d4ed8",
                border: "1px solid #bfdbfe",
              }}
            >
              {profile?.studentId || "Enrolled"}
            </span>
            {profile?.hasPhoto ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#15803d", fontWeight: 600 }}>
                <CheckCircle2 size={14} /> Photo verified for exam card
              </span>
            ) : (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#b45309", fontWeight: 600 }}>
                <ShieldAlert size={14} /> Please upload your photo before starting tests
              </span>
            )}
          </div>
          <div style={{ fontSize: 13, color: "#475569", marginTop: 4 }}>
            Mentor: <strong>{profile?.mentorName || "Campus Point Mentor"}</strong>
            {profile?.mentorCollege ? ` (${profile.mentorCollege})` : ""}
          </div>
          {err && <div style={{ fontSize: 12, color: "#dc2626", marginTop: 4 }}>{err}</div>}
        </div>
      </div>

      {onUploadPhoto && (
        <div>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFile}
            style={{ display: "none" }}
          />
          <button
            type="button"
            className={profile?.hasPhoto ? "cbt-btn" : "cbt-btn cbt-btn--primary"}
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
            {uploading ? "Uploading..." : profile?.hasPhoto ? "Update Photo" : "Upload Student Photo"}
          </button>
        </div>
      )}
    </div>
  );
}
