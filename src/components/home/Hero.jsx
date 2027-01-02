import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Phone,
  Users,
  CalendarCheck,
  BarChart3,
  ShieldCheck,
  CheckCircle2,
  Pause,
  Play,
  Sparkles,
} from "lucide-react";
import HeroBackground from "./HeroBackground.jsx";

/* ════════════════════════════════════════════════
   HOME HERO - Cinematic Informative Video + Particle Network + 4-Slide Showcase
   - Left column: consistent brand headline, positioning, CTAs & WhatsApp link
   - Right column: 4-slide interactive mentorship ecosystem carousel (6s autoplay, pause on hover)
   - Background: continuous looping HTML5 video + 3D-depth particle network + telemetry overlays
   - Below hero: 3-step journey (Mentorship → Rank → Dream College)
════════════════════════════════════════════════ */

const CORAL     = "#FF5A36";
const INK       = "#1B1B1B";
const TEXT_SOFT = "#8A8272";
const BASE      = "#FFFFFF";
const SHADOW_DK = "rgba(0,0,0,0.08)";
const SHADOW_LT = "#FFFFFF";

const pressed = `inset 4px 4px 8px ${SHADOW_DK}, inset -4px -4px 8px ${SHADOW_LT}`;

const SLIDE_INTERVAL_MS = 6000;

const HERO_SLIDES = [
  {
    id: "mentorship",
    num: "01",
    tabLabel: "Mentorship",
    eyebrow: "01 · Personalised 1-on-1 Mentorship",
    title: "Your IITian Mentor. Your Personal Guide.",
    desc: "Get individual guidance from top IIT & NIT rankers who understand your exact JEE journey.",
    image: "/images/home_hero_mentorship_students.webp?v=20261214",
    fallbackImage: "/images/home_hero_mentorship_students.jpg?v=20261214",
    alt: "1-on-1 JEE Mentorship with Top IITians - CampusPoint",
    icon: Users,
    highlights: [
      "1-on-1 IITian mentorship",
      "Personalised study roadmap",
      "Weekly mentor check-ins",
      "Goal setting & accountability",
    ],
    floatingCards: [
      { label: "IITian Mentor Assigned", meta: "1-on-1 Guidance", pos: "bottom-left" },
      { label: "Weekly Mentor Check-in", meta: "Accountability", pos: "bottom-right" },
    ],
  },
  {
    id: "planning",
    num: "02",
    tabLabel: "Study Plan",
    eyebrow: "02 · Smart Study Planning",
    title: "A Smarter Plan for Every Study Day.",
    desc: "Know what to study, when to revise, and how to clear pending backlogs without burning out.",
    image: "/images/home_hero_jee_mentorship.webp",
    fallbackImage: "/images/home_hero_jee_mentorship.jpg",
    alt: "Smart JEE Study Planning & Backlog Management - CampusPoint",
    icon: CalendarCheck,
    highlights: [
      "Personalised daily targets",
      "Chapter-wise syllabus tracking",
      "Backlog-clearing sprints",
      "Study streaks & consistency",
    ],
    floatingCards: [
      { label: "Today's Study Goals", meta: "Daily Targets", pos: "top-left" },
      { label: "Backlog Sprints", meta: "Structured Catch-up", pos: "top-right" },
      { label: "Study Consistency", meta: "Streak Tracked", pos: "bottom-left" },
    ],
  },
  {
    id: "analytics",
    num: "03",
    tabLabel: "Analytics",
    eyebrow: "03 · Test Analytics & Tracking",
    title: "Measure Your Progress. Improve Every Test.",
    desc: "Turn every mock test into an actionable breakdown of weak chapters, accuracy, and rank trajectory.",
    image: "/images/test_analysis_preview.png",
    fallbackImage: "/images/test_analysis_preview.png",
    alt: "JEE Mock Test Analytics & Performance Tracking - CampusPoint",
    icon: BarChart3,
    highlights: [
      "Online quizzes & mock tests",
      "Subject-wise analysis",
      "Weak chapter identification",
      "Rank predictor & score trend",
    ],
    floatingCards: [
      { label: "Test Performance", meta: "Score & Accuracy", pos: "bottom-left" },
      { label: "Weak Topics Identified", meta: "Targeted Fix Plan", pos: "bottom-right" },
    ],
  },
  {
    id: "support",
    num: "04",
    tabLabel: "Ecosystem",
    eyebrow: "04 · Complete Support & Parent Updates",
    title: "Every Student. Every Milestone. Every Step.",
    desc: "Keep students, IITian mentors, and parents aligned throughout the JEE preparation journey.",
    image: "/images/google_meet_mentorship.webp",
    fallbackImage: "/images/google_meet_mentorship.jpg",
    alt: "Complete JEE Mentorship Ecosystem with Parent Reports & Doubt Support - CampusPoint",
    icon: ShieldCheck,
    highlights: [
      "Direct WhatsApp doubt support",
      "Student progress dashboard",
      "Mentor progress monitoring",
      "Weekly parent progress reports",
    ],
    floatingCards: [
      { label: "Parent Progress Report", meta: "Weekly Updates", pos: "top-left" },
      { label: "Mentor Feedback", meta: "Personal Review", pos: "top-right" },
      { label: "Doubt Support", meta: "Direct WhatsApp", pos: "bottom-left" },
    ],
  },
];

/* ── 4-Slide Interactive Showcase Card ── */
function HeroShowcaseCarousel({ activeSlide, setActiveSlide, isPaused, setIsPaused }) {
  const prefersReducedMotion = useReducedMotion();
  const slide = HERO_SLIDES[activeSlide] || HERO_SLIDES[0];
  const SlideIcon = slide.icon;

  const goPrev = useCallback(() => {
    setActiveSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }, [setActiveSlide]);

  const goNext = useCallback(() => {
    setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  }, [setActiveSlide]);

  return (
    <div
      className="cp-home-showcase-wrap"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      aria-roledescription="carousel"
      aria-label="Campus Point Mentorship Features"
    >
      {/* Top quick-jump story tabs */}
      <div className="cp-home-slide-tabs" role="tablist" aria-label="Mentorship story slides">
        {HERO_SLIDES.map((s, idx) => {
          const active = idx === activeSlide;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSlide(idx)}
              className={`cp-home-slide-tab ${active ? "is-active" : ""}`}
            >
              <span className="cp-home-slide-tab-num">{s.num}</span>
              <span className="cp-home-slide-tab-label">{s.tabLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Main glassmorphic + editorial visual showcase frame */}
      <div className="cp-home-showcase-card">
        <div className="cp-home-showcase-media">
          <AnimatePresence initial={false}>
            <motion.div
              key={slide.id}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -18 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="cp-home-showcase-frame"
            >
              <picture>
                <source srcSet={slide.image} type="image/webp" />
                <img
                  src={slide.fallbackImage}
                  alt={slide.alt}
                  className="cp-home-showcase-img"
                  width="1024"
                  height="768"
                  fetchPriority={activeSlide === 0 ? "high" : "auto"}
                  loading="eager"
                  decoding="async"
                />
              </picture>

              {/* Subtle gradient scrim for floating badges */}
              <div className="cp-home-showcase-scrim" aria-hidden="true" />

              {/* Floating frosted-glass feature cards */}
              {slide.floatingCards.map((card, i) => (
                <motion.div
                  key={`${slide.id}-${card.label}`}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : {
                          opacity: 1,
                          y: [0, i % 2 === 0 ? -5 : 5, 0],
                        }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.2 }
                      : {
                          opacity: { duration: 0.35, delay: 0.1 + i * 0.08 },
                          y: { duration: 4.2 + i * 0.6, repeat: Infinity, ease: "easeInOut", delay: i * 0.35 },
                        }
                  }
                  className={`cp-home-float-card cp-home-float-card--${card.pos}`}
                >
                  <span className="cp-home-float-dot" />
                  <div>
                    <div className="cp-home-float-title">{card.label}</div>
                    <div className="cp-home-float-meta">{card.meta}</div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Dynamic right-side slide description & feature highlights */}
        <div className="cp-home-showcase-body">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`body-${slide.id}`}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="cp-home-showcase-eyebrow">
                <SlideIcon size={14} />
                <span>{slide.eyebrow}</span>
              </div>
              <h2 className="cp-home-showcase-title">{slide.title}</h2>
              <p className="cp-home-showcase-desc">{slide.desc}</p>

              <div className="cp-home-showcase-chips">
                {slide.highlights.map((feat) => (
                  <span key={feat} className="cp-home-showcase-chip">
                    <CheckCircle2 size={13} />
                    <span>{feat}</span>
                  </span>
                ))}
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Bottom carousel controls: 4 indicators + prev/next arrows + autoplay status */}
          <div className="cp-home-carousel-controls">
            <div className="cp-home-indicators" role="group" aria-label="Slide indicators">
              {HERO_SLIDES.map((s, idx) => {
                const isActive = idx === activeSlide;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}: ${s.tabLabel}`}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => setActiveSlide(idx)}
                    className={`cp-home-indicator ${isActive ? "is-active" : ""}`}
                  >
                    {isActive && (
                      <span
                        key={`${activeSlide}-${isPaused ? "paused" : "play"}`}
                        className={`cp-home-indicator-fill ${isPaused ? "is-paused" : ""}`}
                        style={{ animationDuration: `${SLIDE_INTERVAL_MS}ms` }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="cp-home-nav-group">
              <span className="cp-home-autoplay-badge" title={isPaused ? "Autoplay paused" : "Auto-advancing every 6s"}>
                {isPaused ? <Pause size={11} /> : <Play size={11} />}
                <span>{isPaused ? "Paused" : "0" + (activeSlide + 1) + "/04"}</span>
              </span>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="cp-home-arrow-btn"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="cp-home-arrow-btn"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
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
  const heroRef = useRef(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const waUrl = "https://wa.me/918118826194?text=Hi%20CampusPoint%2C%20I%20want%20to%20know%20more%20about%20mentorship%20plans";

  // Auto-advance every 6 seconds unless hovered or reduced motion is preferred
  useEffect(() => {
    if (isPaused || prefersReducedMotion) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isPaused, prefersReducedMotion]);

  return (
    <>
      {/* ── Home Hero: Informative Video Background + Particle Network + 4-Slide Showcase ── */}
      <section ref={heroRef} className="cp-home-hero">
        <HeroBackground activeSlide={activeSlide} containerRef={heroRef} />

        <div className="cp-home-hero-wrap">
          <div className="cp-home-hero-grid">
            {/* Left Column: Consistent Brand Identity, Headline, CTAs & WhatsApp */}
            <div className="cp-home-hero-copy">
              <div className="cp-home-hero-badge">
                <Sparkles size={13} />
                <span>Campus Point · JEE 2027 Mentorship Ecosystem</span>
              </div>

              <h1 className="cp-home-hero-h1">
                <span className="cp-home-hero-line1">
                  <span className="cp-home-hero-word-break">Your Personal</span>
                  <span className="cp-home-hero-squiggle-wrap">
                    IITian Mentor.
                    <svg className="cp-home-hero-squiggle" viewBox="0 0 220 14" fill="none" aria-hidden="true">
                      <path
                        d="M3 9C28 2 52 14 78 8C104 2 128 14 154 8C180 2 200 14 217 8"
                        stroke="#FF693D"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </span>
                <span className="cp-home-hero-line2">
                  <span className="cp-home-hero-line2-lead">Your Path to</span>
                  <span className="cp-home-hero-box-pill">IIT &amp; Top Rank.</span>
                </span>
              </h1>

              <p className="cp-home-hero-sub">
                More than preparation — a complete JEE mentorship ecosystem. Personalised 1-on-1 guidance, smart study planning, and measurable test progress.
              </p>

              {/* Action Buttons: Primary "Explore Mentorship" & Secondary "About Us" */}
              <div className="cp-home-hero-actions">
                <Link to="/mentorship" className="mj-hero-btn-primary">
                  Explore Mentorship <ArrowRight size={17} />
                </Link>
                <Link to="/about" className="mj-hero-btn-secondary">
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

            {/* Right Column: 4-Slide Interactive Showcase */}
            <div className="cp-home-hero-visual-col">
              <HeroShowcaseCarousel
                activeSlide={activeSlide}
                setActiveSlide={setActiveSlide}
                isPaused={isPaused}
                setIsPaused={setIsPaused}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── 3-Step Journey (Mentorship → Rank → Dream College) ── */}
      <section style={{ width: "100%", background: BASE, paddingBottom: isMobile ? 64 : 84, paddingTop: 24 }}>
        <div className="container" style={{ paddingInline: "1.5rem" }}>
          <HeroSteps isMobile={isMobile} />
        </div>
      </section>
    </>
  );
}
