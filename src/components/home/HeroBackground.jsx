import { AnimatePresence, motion } from "framer-motion";
import HeroParticleNetwork from "./HeroParticleNetwork.jsx";

/**
 * HeroBackground
 * Multi-layer cinematic background for the Home Hero:
 *  Layer 1: Four stacked, preloaded, seamless-looping <video> elements crossfading
 *           smoothly over 0.8s in sync with the active hero slide.
 *  Layer 2: Readability cream gradient wash + slide-specific ambient light aura.
 *  Layer 3: Interactive 3D-depth Canvas2D particle network (HeroParticleNetwork)
 *           with distinct per-slide visual formations and motion effects.
 *  Layer 4: Subtle informative telemetry bar aligned with the active slide.
 */

const SLIDE_VIDEOS = [
  {
    id: "mentorship",
    mp4: "/videos/slide1-mentorship.mp4",
    webm: "/videos/slide1-mentorship.webm",
    poster: "/images/home_hero_mentorship_students.webp?v=20261214",
  },
  {
    id: "planning",
    mp4: "/videos/slide2-planning.mp4",
    webm: "/videos/slide2-planning.webm",
    poster: "/images/home_hero_jee_mentorship.webp",
  },
  {
    id: "analytics",
    mp4: "/videos/slide3-analytics.mp4",
    webm: "/videos/slide3-analytics.webm",
    poster: "/images/test_analysis_preview.png",
  },
  {
    id: "campus",
    mp4: "/videos/slide4-campus.mp4",
    webm: "/videos/slide4-campus.webm",
    poster: "/images/google_meet_mentorship.webp",
  },
];

const SLIDE_TELEMETRY = [
  {
    code: "SCENE 01 / 04",
    pill: "MENTOR CONNECTED · 1-ON-1 IITIAN GUIDANCE",
    caption: "Personalised roadmap • Weekly check-ins",
  },
  {
    code: "SCENE 02 / 04",
    pill: "DAILY TARGETS · SYLLABUS · BACKLOG",
    caption: "Smart study plan • Consistency streaks",
  },
  {
    code: "SCENE 03 / 04",
    pill: "ANALYSE · IMPROVE · REPEAT",
    caption: "Mock test autopsy • Weak-topic tracking",
  },
  {
    code: "SCENE 04 / 04",
    pill: "YOUR JOURNEY · YOUR PROGRESS · YOUR IIT DREAM",
    caption: "Student • Mentor • Parent alignment",
  },
];

export default function HeroBackground({ activeSlide = 0, containerRef }) {
  const telemetry = SLIDE_TELEMETRY[activeSlide] || SLIDE_TELEMETRY[0];

  return (
    <div className={`cp-home-hero-bg cp-home-hero-bg--slide-${activeSlide}`} aria-hidden="true">
      {/* Layer 1: Stacked looping videos crossfading over 0.8s */}
      <div className="cp-home-hero-video-stack">
        {SLIDE_VIDEOS.map((vid, idx) => {
          const isActive = idx === activeSlide;
          return (
            <video
              key={vid.id}
              className={`cp-home-hero-video ${isActive ? "is-active" : ""}`}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              poster={vid.poster}
            >
              <source src={vid.webm} type="video/webm" />
              <source src={vid.mp4} type="video/mp4" />
            </video>
          );
        })}
      </div>

      {/* Left-to-right cream readability gradient overlay */}
      <div className="cp-home-hero-wash" />

      {/* Slide-reactive warm ambient light / sun-flare layer */}
      <div className={`cp-home-hero-aura cp-home-hero-aura--${activeSlide}`} />

      {/* Subtle architectural dot grid */}
      <div className="cp-home-hero-grid-overlay" />

      {/* Layer 3: Interactive particle network + slide-specific visual effects */}
      <HeroParticleNetwork activeSlide={activeSlide} containerRef={containerRef} />

      {/* Layer 4: Subtle informative telemetry bar */}
      <div className="cp-home-hero-telemetry">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeSlide}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="cp-home-hero-telemetry-inner"
          >
            <span className="cp-home-hero-telemetry-dot" />
            <span className="cp-home-hero-telemetry-code">{telemetry.code}</span>
            <span className="cp-home-hero-telemetry-sep">•</span>
            <span className="cp-home-hero-telemetry-pill">{telemetry.pill}</span>
            <span className="cp-home-hero-telemetry-caption">{telemetry.caption}</span>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
