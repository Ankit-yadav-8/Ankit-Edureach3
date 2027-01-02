import { useEffect, useRef } from "react";

/**
 * HeroParticleNetwork
 * Interactive 3D-depth Canvas2D particle network & per-slide visual effects
 * synchronized with the 4 hero slides:
 * - Slide 0 (Mentorship): Dual mentor/student orbital hubs + Bezier knowledge-bridge arcs & ripple rings
 * - Slide 1 (Study Plan): Structured study lanes + gliding milestone ticks + warm sunlit dust motes
 * - Slide 2 (Analytics):  Rising score trajectory curve + animated circular progress rings + upward sparks
 * - Slide 3 (Ecosystem):  Tri-node convergence (Student, Mentor, Parent) + golden rising campus bokeh motes
 * - Gentle mouse-responsive parallax, magnetic cursor halo & repulsion
 * - Respects prefers-reduced-motion and scales density for mobile
 */

const FORMULAS = [
  "F = ma",
  "E = mc²",
  "∫ f(x) dx",
  "ΔG = ΔH − TΔS",
  "λ = h / p",
  "PV = nRT",
  "lim x→∞",
  "∇·E = ρ/ε₀",
];

function getFormationAnchor(slide, index, total, w, h) {
  const t = index / Math.max(1, total - 1);
  if (slide === 0) {
    const isLeftCluster = index % 2 === 0;
    const angle = (index * 2.39996) % (Math.PI * 2);
    const radius = 0.075 + t * 0.145;
    const cx = isLeftCluster ? w * 0.38 : w * 0.75;
    const cy = isLeftCluster ? h * 0.46 : h * 0.48;
    return {
      x: cx + Math.cos(angle) * w * radius,
      y: cy + Math.sin(angle) * h * (radius * 1.15),
    };
  }
  if (slide === 1) {
    const lane = index % 4;
    const col = Math.floor(index / 4) / Math.max(1, Math.ceil(total / 4) - 1);
    return {
      x: w * (0.14 + col * 0.8),
      y: h * (0.22 + lane * 0.18) + Math.sin(col * Math.PI * 2) * 16,
    };
  }
  if (slide === 2) {
    const x = w * (0.12 + t * 0.82);
    const rise = Math.pow(t, 1.18);
    const jitter = ((index % 5) - 2) * 24;
    return {
      x,
      y: h * (0.78 - rise * 0.56) + jitter,
    };
  }
  const group = index % 3;
  const centers = [
    { x: w * 0.34, y: h * 0.68 },
    { x: w * 0.62, y: h * 0.28 },
    { x: w * 0.82, y: h * 0.62 },
  ];
  const target = centers[group];
  const angle = index * 1.7;
  const spread = 24 + (index % 7) * 17;
  return {
    x: target.x + Math.cos(angle) * spread,
    y: target.y + Math.sin(angle) * spread * 0.8,
  };
}

function drawSlideAccentLayer(ctx, slide, time, w, h, reduceMotion) {
  if (slide === 0) {
    // Mentorship: Subtle pulsing connection arcs & hub rings between Mentor (right-mid) & Student
    const hx1 = w * 0.38;
    const hy1 = h * 0.46;
    const hx2 = w * 0.75;
    const hy2 = h * 0.48;

    for (let r = 0; r < 2; r++) {
      const phase = ((time * 0.32 + r * 0.5) % 1);
      const radius = 26 + phase * 82;
      const alpha = (1 - phase) * 0.16;
      ctx.beginPath();
      ctx.arc(hx2, hy2, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 90, 54, ${alpha})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Arcing knowledge bridge curve
    const ctrlX = (hx1 + hx2) * 0.5;
    const ctrlY = Math.min(hy1, hy2) - h * 0.18;
    ctx.beginPath();
    ctx.moveTo(hx1, hy1);
    ctx.quadraticCurveTo(ctrlX, ctrlY, hx2, hy2);
    ctx.strokeStyle = "rgba(255, 105, 61, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 7]);
    if (!reduceMotion) ctx.lineDashOffset = -time * 24;
    ctx.stroke();
    ctx.setLineDash([]);
    return;
  }

  if (slide === 1) {
    // Study Plan: Subtle horizontal checklist lanes with gliding milestone sparkles
    for (let lane = 0; lane < 4; lane++) {
      const y = h * (0.22 + lane * 0.18);
      ctx.beginPath();
      ctx.moveTo(w * 0.14, y);
      ctx.lineTo(w * 0.92, y);
      ctx.strokeStyle = "rgba(255, 122, 60, 0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!reduceMotion) {
        const progress = (time * (0.09 + lane * 0.025) + lane * 0.27) % 1;
        const px = w * (0.14 + progress * 0.78);
        const grad = ctx.createLinearGradient(px - 44, y, px, y);
        grad.addColorStop(0, "rgba(255, 105, 61, 0)");
        grad.addColorStop(1, "rgba(255, 105, 61, 0.45)");
        ctx.beginPath();
        ctx.moveTo(px - 44, y);
        ctx.lineTo(px, y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, y, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 90, 54, 0.65)";
        ctx.fill();
      }
    }
    return;
  }

  if (slide === 2) {
    // Analytics: Clean circular progress rings & subtle upward trajectory guideline
    const rings = [
      { x: w * 0.84, y: h * 0.24, r: 34, fill: 0.78, speed: 0.45 },
      { x: w * 0.74, y: h * 0.34, r: 22, fill: 0.62, speed: -0.6 },
      { x: w * 0.89, y: h * 0.42, r: 18, fill: 0.86, speed: 0.75 },
    ];
    for (let i = 0; i < rings.length; i++) {
      const ring = rings[i];
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(27, 27, 27, 0.06)";
      ctx.lineWidth = 3;
      ctx.stroke();

      const start = reduceMotion ? -Math.PI / 2 : -Math.PI / 2 + time * ring.speed;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, start, start + Math.PI * 2 * ring.fill);
      ctx.strokeStyle = "rgba(255, 90, 54, 0.28)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.lineCap = "butt";
    }
    return;
  }

  // Slide 3 (IIT Dream & Ecosystem): Glowing IIT beacon halo & converging beams
  const bx = w * 0.76;
  const by = h * 0.28;
  const pulse = reduceMotion ? 1 : 1 + Math.sin(time * 1.4) * 0.12;
  const beaconGrad = ctx.createRadialGradient(bx, by, 4, bx, by, 130 * pulse);
  beaconGrad.addColorStop(0, "rgba(255, 130, 67, 0.22)");
  beaconGrad.addColorStop(0.5, "rgba(251, 146, 60, 0.08)");
  beaconGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.beginPath();
  ctx.arc(bx, by, 130 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = beaconGrad;
  ctx.fill();
}

export default function HeroParticleNetwork({ activeSlide = 0, containerRef }) {
  const canvasRef = useRef(null);
  const slideRef = useRef(activeSlide);
  const mouseRef = useRef({ x: -9999, y: -9999, nx: 0, ny: 0 });

  useEffect(() => {
    slideRef.current = activeSlide;
  }, [activeSlide]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles = [];
    let pulses = [];
    let dustMotes = [];
    let formulaNodes = [];

    const NODE_PALETTE = [
      { fill: "#FF5A36", glow: "rgba(255, 90, 54, 0.35)" },
      { fill: "#FF7A3C", glow: "rgba(255, 122, 60, 0.32)" },
      { fill: "#FB923C", glow: "rgba(251, 146, 60, 0.28)" },
      { fill: "#FFFFFF", glow: "rgba(255, 255, 255, 0.72)" },
    ];

    function initScene() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(300, rect.width || canvas.offsetWidth);
      height = Math.max(300, rect.height || canvas.offsetHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isMobile = width <= 768;
      const count = isMobile ? 32 : 68;

      particles = Array.from({ length: count }, (_, idx) => {
        const z = 0.35 + Math.random() * 0.95;
        const palette = idx % 4 === 3 ? NODE_PALETTE[3] : NODE_PALETTE[idx % 3];
        const anchor = getFormationAnchor(slideRef.current, idx, count, width, height);
        return {
          idx,
          x: anchor.x + (Math.random() - 0.5) * 90,
          y: anchor.y + (Math.random() - 0.5) * 90,
          vx: (Math.random() - 0.5) * 0.32,
          vy: (Math.random() - 0.5) * 0.32,
          z,
          baseR: (isMobile ? 1.8 : 2.1) + Math.random() * 1.9,
          phase: Math.random() * Math.PI * 2,
          palette,
          isWhite: idx % 4 === 3,
        };
      });

      const pulseCount = isMobile ? 5 : 12;
      pulses = Array.from({ length: pulseCount }, () => ({
        from: Math.floor(Math.random() * count),
        to: Math.floor(Math.random() * count),
        progress: Math.random(),
        speed: 0.009 + Math.random() * 0.011,
      }));

      // Golden sunlight dust motes / bokeh orbs (enhanced on Study Plan & IIT Campus slides)
      const moteCount = isMobile ? 14 : 28;
      dustMotes = Array.from({ length: moteCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.5 + Math.random() * 4.5,
        vx: (Math.random() - 0.35) * 0.22,
        vy: -0.12 - Math.random() * 0.22,
        alpha: 0.12 + Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2,
      }));

      formulaNodes = (isMobile ? FORMULAS.slice(0, 4) : FORMULAS).map((text, idx) => ({
        text,
        x: width * (0.08 + ((idx * 0.23) % 0.84)),
        y: height * (0.16 + ((idx * 0.19) % 0.72)),
        vx: (idx % 2 === 0 ? 1 : -1) * (0.08 + (idx % 3) * 0.04),
        vy: -0.06 - (idx % 2) * 0.04,
        phase: idx * 0.9,
      }));
    }

    function drawFrame(now) {
      const time = now * 0.001;
      ctx.clearRect(0, 0, width, height);

      const currentSlide = slideRef.current;

      // Slide-specific geometric / telemetry visual effects layer
      drawSlideAccentLayer(ctx, currentSlide, time, width, height, reduceMotion);

      // Floating golden dust motes / bokeh (subtly boosted on slides 1 and 3)
      const moteBoost = currentSlide === 1 || currentSlide === 3 ? 1.35 : 0.7;
      for (let i = 0; i < dustMotes.length; i++) {
        const m = dustMotes[i];
        if (!reduceMotion) {
          m.x += m.vx + Math.sin(time * 0.7 + m.phase) * 0.12;
          m.y += m.vy;
          if (m.y < -12) {
            m.y = height + 12;
            m.x = Math.random() * width;
          }
          if (m.x > width + 12) m.x = -12;
          if (m.x < -12) m.x = width + 12;
        }
        const twinkle = 0.65 + Math.sin(time * 1.6 + m.phase) * 0.35;
        const a = Math.min(0.45, m.alpha * moteBoost * twinkle);
        const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 2.2);
        grad.addColorStop(0, `rgba(255, 168, 76, ${a})`);
        grad.addColorStop(1, "rgba(255, 168, 76, 0)");
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 2.2, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Draw subtle drifting JEE formulas
      ctx.save();
      ctx.font = "600 12px 'JetBrains Mono', 'Sora', monospace";
      ctx.textBaseline = "middle";
      for (let i = 0; i < formulaNodes.length; i++) {
        const f = formulaNodes[i];
        if (!reduceMotion) {
          f.x += f.vx;
          f.y += f.vy;
          if (f.x < 24) f.x = width - 80;
          if (f.x > width - 40) f.x = 40;
          if (f.y < 30) f.y = height - 30;
          if (f.y > height - 20) f.y = 40;
        }
        const alpha = 0.055 + Math.sin(time * 0.8 + f.phase) * 0.02;
        ctx.fillStyle = `rgba(27, 27, 27, ${alpha})`;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.restore();

      const total = particles.length;
      const maxLinkDist = width <= 768 ? 105 : 138;
      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;

      // Soft interactive cursor spotlight
      if (mx > 0 && my > 0 && !reduceMotion) {
        const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 120);
        halo.addColorStop(0, "rgba(255, 90, 54, 0.11)");
        halo.addColorStop(1, "rgba(255, 90, 54, 0)");
        ctx.beginPath();
        ctx.arc(mx, my, 120, 0, Math.PI * 2);
        ctx.fillStyle = halo;
        ctx.fill();
      }

      // Update particle positions
      for (let i = 0; i < total; i++) {
        const p = particles[i];
        if (!reduceMotion) {
          const anchor = getFormationAnchor(currentSlide, i, total, width, height);
          const driftX = Math.cos(time * 0.55 + p.phase) * 18 * p.z;
          const driftY = Math.sin(time * 0.48 + p.phase * 1.3) * 16 * p.z;

          const targetX = anchor.x + driftX + mouseRef.current.nx * 14 * p.z;
          const targetY = anchor.y + driftY + mouseRef.current.ny * 10 * p.z;

          p.vx += (targetX - p.x) * 0.002;
          p.vy += (targetY - p.y) * 0.002;

          // Gentle mouse repulsion
          const dx = p.x - mx;
          const dy = p.y - my;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 130) {
            const force = (1 - dist / 130) * 0.85;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }

          p.vx *= 0.92;
          p.vy *= 0.92;
          p.x += p.vx;
          p.y += p.vy;
        }
      }

      // Draw connecting lines
      ctx.lineWidth = 1.15;
      for (let i = 0; i < total; i++) {
        const a = particles[i];
        for (let j = i + 1; j < total; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < maxLinkDist) {
            const ratio = 1 - d / maxLinkDist;
            const depthBoost = (a.z + b.z) * 0.5;
            const alpha = Math.min(0.42, ratio * 0.34 * depthBoost);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle =
              a.isWhite && b.isWhite
                ? `rgba(255, 138, 92, ${alpha})`
                : `rgba(255, 90, 54, ${alpha})`;
            ctx.stroke();
          }
        }
      }

      // Draw travelling orange data pulses along nearby particle pairs
      if (!reduceMotion) {
        for (let k = 0; k < pulses.length; k++) {
          const pulse = pulses[k];
          const a = particles[pulse.from];
          const b = particles[pulse.to];
          if (!a || !b) continue;
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          if (dist > maxLinkDist * 1.8 || dist < 10) {
            pulse.from = Math.floor(Math.random() * total);
            const origin = particles[pulse.from];
            let bestIdx = (pulse.from + 1) % total;
            let bestDist = Infinity;
            for (let m = 0; m < total; m++) {
              if (m === pulse.from) continue;
              const d = Math.hypot(particles[m].x - origin.x, particles[m].y - origin.y);
              if (d < maxLinkDist * 1.35 && d > 18 && d < bestDist) {
                bestDist = d;
                bestIdx = m;
              }
            }
            pulse.to = bestIdx;
            pulse.progress = 0;
            continue;
          }

          pulse.progress += pulse.speed;
          if (pulse.progress >= 1) {
            pulse.from = pulse.to;
            let nextIdx = (pulse.from + 1) % total;
            for (let tries = 0; tries < 10; tries++) {
              const cand = Math.floor(Math.random() * total);
              if (cand !== pulse.from) {
                const d = Math.hypot(particles[cand].x - particles[pulse.from].x, particles[cand].y - particles[pulse.from].y);
                if (d < maxLinkDist * 1.45 && d > 18) {
                  nextIdx = cand;
                  break;
                }
              }
            }
            pulse.to = nextIdx;
            pulse.progress = 0;
          }

          const px = a.x + (b.x - a.x) * pulse.progress;
          const py = a.y + (b.y - a.y) * pulse.progress;
          const tailProgress = Math.max(0, pulse.progress - 0.16);
          const tx = a.x + (b.x - a.x) * tailProgress;
          const ty = a.y + (b.y - a.y) * tailProgress;

          const grad = ctx.createLinearGradient(tx, ty, px, py);
          grad.addColorStop(0, "rgba(255, 90, 54, 0)");
          grad.addColorStop(1, "rgba(255, 90, 54, 0.8)");
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(px, py);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(px, py, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = "#FF5A36";
          ctx.fill();
        }
      }

      // Draw particle nodes
      for (let i = 0; i < total; i++) {
        const p = particles[i];
        const r = p.baseR * (0.65 + p.z * 0.45);
        const pulseScale = 1 + Math.sin(time * 2 + p.phase) * 0.14;

        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.4 * pulseScale, 0, Math.PI * 2);
        ctx.fillStyle = p.palette.glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = p.palette.fill;
        ctx.fill();

        if (p.isWhite) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255, 90, 54, 0.35)";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      if (!reduceMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    }

    const onPointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      mouseRef.current = {
        x,
        y,
        nx: ((x / Math.max(1, rect.width)) - 0.5) * 2,
        ny: ((y / Math.max(1, rect.height)) - 0.5) * 2,
      };
    };

    const onPointerLeave = () => {
      mouseRef.current = { x: -9999, y: -9999, nx: 0, ny: 0 };
    };

    initScene();
    if (reduceMotion) {
      drawFrame(0);
    } else {
      rafId = requestAnimationFrame(drawFrame);
    }

    const listenTarget = containerRef?.current || window;
    window.addEventListener("resize", initScene);
    listenTarget.addEventListener("mousemove", onPointerMove, { passive: true });
    listenTarget.addEventListener("mouseleave", onPointerLeave, { passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", initScene);
      listenTarget.removeEventListener("mousemove", onPointerMove);
      listenTarget.removeEventListener("mouseleave", onPointerLeave);
    };
  }, [containerRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="cp-home-hero-particles"
    />
  );
}
