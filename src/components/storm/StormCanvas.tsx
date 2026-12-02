import { useEffect, useRef } from "react";

/** Procedural lightning: branching bolts that strike, glow and fade. Pure canvas, client-only work in effects. */
export function StormCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const css = getComputedStyle(document.documentElement);
    const ink = css.getPropertyValue("--st-storm").trim() || "#3346c4";
    const volt = css.getPropertyValue("--st-volt-deep").trim() || "#e8d000";
    let w = 0, h = 0, raf = 0, last = 0, next = 600;
    type Seg = { x1: number; y1: number; x2: number; y2: number; wdt: number };
    let bolts: { segs: Seg[]; life: number }[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const branch = (x: number, y: number, angle: number, len: number, wdt: number, segs: Seg[], depth: number) => {
      let cx = x, cy = y;
      const steps = 10 + Math.random() * 8;
      for (let i = 0; i < steps && cy < h; i++) {
        const a = angle + (Math.random() - 0.5) * 1.1;
        const nx = cx + Math.cos(a) * len, ny = cy + Math.sin(a) * len;
        segs.push({ x1: cx, y1: cy, x2: nx, y2: ny, wdt });
        if (depth < 2 && Math.random() < 0.14) branch(nx, ny, a + (Math.random() - 0.5) * 1.4, len * 0.7, wdt * 0.55, segs, depth + 1);
        cx = nx; cy = ny;
      }
    };
    const strike = () => {
      const segs: Seg[] = [];
      branch(w * (0.15 + Math.random() * 0.7), -10, Math.PI / 2, h / 16, 2.4, segs, 0);
      bolts.push({ segs, life: 1 });
    };
    const loop = (t: number) => {
      const dt = t - last; last = t; next -= dt;
      if (next <= 0) { strike(); next = 1800 + Math.random() * 3200; }
      ctx.clearRect(0, 0, w, h);
      bolts = bolts.filter((b) => (b.life -= dt / 700) > 0);
      for (const b of bolts) {
        const flick = b.life > 0.7 ? (Math.random() > 0.3 ? 1 : 0.3) : b.life;
        ctx.lineCap = "round";
        for (const pass of [0, 1]) {
          ctx.strokeStyle = pass ? ink : volt;
          ctx.globalAlpha = (pass ? 0.85 : 0.35) * flick;
          ctx.shadowColor = volt; ctx.shadowBlur = pass ? 6 : 24;
          ctx.beginPath();
          for (const s of b.segs) { ctx.lineWidth = s.wdt * (pass ? 1 : 4); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); }
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(loop);
    };
    resize();
    window.addEventListener("resize", resize);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}
