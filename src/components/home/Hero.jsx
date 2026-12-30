import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Phone,
} from "lucide-react";

/* ════════════════════════════════════════════════
   HERO - 2-Column Split Editorial Layout
   - Bold neo-brutalist typography with squiggly underline
   - High-contrast CTAs ("Explore Mentorship" & "About Us")
   - Pure white background (#FFFFFF)
   - 1-on-1 IITian Mentorship Showcase Image with floating badges
════════════════════════════════════════════════ */

const CORAL     = "#FF5A36";
const INK       = "#1B1B1B";
const TEXT_SOFT = "#8A8272";
const BASE      = "#FFFFFF";
const SHADOW_DK = "rgba(0,0,0,0.08)";
const SHADOW_LT = "#FFFFFF";

const pressed = `inset 4px 4px 8px ${SHADOW_DK}, inset -4px -4px 8px ${SHADOW_LT}`;

/* ── 1-on-1 IITian Mentorship Hero Showcase ── */
function HeroShowcase() {
  return (
    <div className="mj-hero-showcase-wrap">
      <div className="mj-hero-image-card">
        <picture>
          <source media="(max-width: 640px)" srcSet="/images/home_hero_mentorship_students-mobile.webp?v=20261214" type="image/webp" />
          <source srcSet="/images/home_hero_mentorship_students.webp?v=20261214" type="image/webp" />
          <img
            src="/images/home_hero_mentorship_students.jpg?v=20261214"
            alt="1-on-1 JEE Mentorship with Top IITians - CampusPoint"
            className="mj-hero-showcase-img"
            width="1024"
            height="768"
            fetchPriority="high"
            loading="eager"
            decoding="async"
          />
        </picture>
      </div>
    </div>
  );
}

/* ── breakpoints ── */
function useBreakpoint() {
  const [bp, setBp] = useState(() => {
    if (typeof window === "undefined") return "desktop";
    const w = window.innerWidth;
    if (w <= 430)  return "xs";
    if (w <= 768)  return "mobile";
    if (w <= 1024) return "tablet";
    return "desktop";
  });
  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      if (w <= 430)  setBp("xs");
      else if (w <= 768)  setBp("mobile");
      else if (w <= 1024) setBp("tablet");
      else setBp("desktop");
    };
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return { isXs: bp === "xs", isMobile: bp === "mobile" || bp === "xs", isTablet: bp === "tablet" };
}

/* ── 3-step journey: Mentorship → Rank → Dream College ── */
const STEPS = [
  { n: "01", title: "Mentorship", to: "/mentorship/jee-2027", desc: "A 1-on-1 IITian / doctor mentor with daily targets and weekly test analysis." },
  { n: "02", title: "Rank", to: "/jee-main", desc: "Your mentor lifts your rank with 1-on-1 doubt solving and a plan to clear every backlog." },
  { n: "03", title: "Dream College", to: "/for-you", desc: "Guided by your mentor every step, you'll reach your dream college." },
];

function JourneyLine() {
  return (
    <div aria-hidden style={{ position: "absolute", top: 27, left: "16%", right: "16%", height: 3, zIndex: 0,
      background: `linear-gradient(90deg, ${CORAL} 0%, ${CORAL} 40%, ${SHADOW_DK} 40%, ${SHADOW_DK} 100%)`, borderRadius: 2 }} />
  );
}

function HeroSteps({ isMobile }) {
  return (
    <div
      style={{ maxWidth: 980, margin: isMobile ? "2.4rem auto 0" : "3rem auto 0", position: "relative" }}
    >
      {!isMobile && <JourneyLine />}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,1fr)", columnGap: isMobile ? 16 : 24, rowGap: isMobile ? 34 : 0 }}>
        {STEPS.map((s, i) => (
          <div
            key={s.n}
            style={{ textAlign: "center", position: "relative", zIndex: 1, gridColumn: isMobile && i === 0 ? "1 / -1" : "auto" }}
          >
            <div style={{
              width: 54, height: 54, borderRadius: "50%", margin: "0 auto 16px",
              background: i === 0 ? CORAL : BASE,
              boxShadow: i === 0 ? `inset 3px 3px 6px rgba(0,0,0,0.15), inset -3px -3px 6px rgba(255,255,255,0.3)` : pressed,
              display: "grid", placeItems: "center",
            }}>
              <span style={{ fontFamily: "Sora,sans-serif", fontWeight: 800, fontSize: 17, color: i === 0 ? "#fff" : CORAL }}>{s.n}</span>
            </div>
            <div style={{ fontFamily: "Sora,sans-serif", fontWeight: 800, fontSize: isMobile ? 16 : 18, color: INK, marginBottom: 8 }}>{s.title}</div>
            <p style={{ margin: "0 auto", maxWidth: isMobile ? 230 : 250, fontSize: isMobile ? 12.5 : 13.5, color: TEXT_SOFT, lineHeight: 1.55, fontFamily: "'Inter',system-ui,sans-serif" }}>{s.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Hero({ onSearch }) {
  const { isMobile } = useBreakpoint();
  const waUrl = "https://wa.me/918118826194?text=Hi%20CampusPoint%2C%20I%20want%20to%20know%20more%20about%20mentorship%20plans";

  return (
    <>
      {/* ── 2-Column Split Hero (Editorial Hub Layout - Ice Silver #DDE3E8 Check) ── */}
      <section className="mj-hero-seo" style={{ background: "#DDE3E8" }}>
        <div className="mj-wrap">
          <div className="mj-hero-seo-grid">
            {/* Left Column: Headline, Pill, Actions, Reassurance */}
            <div className="mj-hero-copy-col">
              <h1 className="mj-hero-h1">
                <span className="mj-hero-line1">
                  <span className="mj-hero-word-break">Personalized</span>
                  <span className="mj-hero-squiggle-wrap">
                    1-on-1
                    <svg className="mj-hero-squiggle" viewBox="0 0 160 14" fill="none" aria-hidden="true">
                      <path
                        d="M3 9C20 2 36 14 54 8C72 2 88 14 106 8C124 2 140 14 157 8"
                        stroke="#FF693D"
                        strokeWidth="3.4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </span>
                <span className="mj-hero-line2">
                  <span className="mj-hero-line2-lead">for your</span>
                  <span className="mj-hero-box-pill">JEE Mentorship.</span>
                </span>
              </h1>

              {/* Action Buttons: Primary "Explore Mentorship" & Secondary "About Us" */}
              <div className="mj-hero-editorial-actions" style={{ marginTop: "28px" }}>
                <Link
                  to="/mentorship"
                  className="mj-hero-btn-primary"
                >
                  Explore Mentorship <ArrowRight size={17} />
                </Link>
                <Link
                  to="/about"
                  className="mj-hero-btn-secondary"
                >
                  About Us <ArrowRight size={17} />
                </Link>
              </div>

              {/* Direct WhatsApp Mentor Reassurance */}
              <div className="mj-hero-wa-hint">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mj-hero-wa-link"
                >
                  <span className="mj-hero-wa-pill">
                    <Phone size={12} className="mj-hero-wa-icon" />
                  </span>
                  <span className="mj-hero-wa-text">
                    Have questions? <span className="mj-hero-wa-accent">Chat with an IITian Mentor on WhatsApp</span>
                  </span>
                </a>
              </div>
            </div>

            {/* Right Column: 1-on-1 IITian Mentorship Showcase */}
            <div className="mj-hero-illustration-col">
              <HeroShowcase />
            </div>
          </div>
        </div>
      </section>

      {/* ── 3-Step Journey (Mentorship → Rank → Dream College) ── */}
      <section style={{ width: "100%", background: BASE, paddingBottom: isMobile ? 64 : 84, paddingTop: 20 }}>
        <div className="container" style={{ paddingInline: "1.5rem" }}>
          <HeroSteps isMobile={isMobile} />
        </div>
      </section>
    </>
  );
}
