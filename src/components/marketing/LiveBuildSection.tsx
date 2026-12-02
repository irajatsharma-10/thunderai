/**
 * "Watch Thunder build" — a section where scrolling drives one full
 * build in the product window: prompt → plan → code → install → live preview.
 * Small screens and reduced-motion users get the auto-playing loop instead.
 */
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ProductWindow } from "./ProductWindow";

const STAGES = [
  { at: 0, label: "You describe it", note: "One sentence is enough." },
  { at: 0.12, label: "Thunder plans", note: "Screens, data and design picked for you." },
  { at: 0.5, label: "Code appears", note: "Real files you can open and edit." },
  { at: 0.7, label: "Installs & starts", note: "Runs right in your browser." },
  { at: 0.84, label: "It's live", note: "Click around your new app." },
];

export function LiveBuildSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState<number | undefined>(undefined);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || window.innerWidth < 768) return; // keep the auto loop
    gsap.registerPlugin(ScrollTrigger);
    setProgress(0);
    const ctx = gsap.context(() => {
      // No pinning: the build plays while the section scrolls past normally.
      ScrollTrigger.create({
        trigger: ".lb-window",
        start: "top 85%",
        end: "center 45%",
        scrub: true,
        onUpdate: (self) => setProgress(self.progress),
      });
      // The window starts laid back in 3D and tilts up to face you as it arrives.
      gsap.fromTo(".lb-window",
        { rotationX: 28, y: 40, scale: 0.9, opacity: 0.35, transformPerspective: 1600, transformOrigin: "50% 100%" },
        { rotationX: 0, y: 0, scale: 1, opacity: 1, ease: "power2.out",
          scrollTrigger: { trigger: ".lb-window", start: "top 100%", end: "top 25%", scrub: 0.8 } });
    }, el);
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
    return () => ctx.revert();
  }, []);

  // Hover: the window tilts toward the cursor, a spotlight follows it and the
  // code/terminal panel lifts forward.
  const tiltRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tiltRef.current;
    const glow = glowRef.current;
    if (!el || !glow || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.set(el, { transformPerspective: 1400, transformStyle: "preserve-3d" });
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.6, ease: "power3.out" });
    const ry = gsap.quickTo(el, "rotationY", { duration: 0.6, ease: "power3.out" });
    const gx = gsap.quickTo(glow, "x", { duration: 0.4, ease: "power3.out" });
    const gy = gsap.quickTo(glow, "y", { duration: 0.4, ease: "power3.out" });
    const code = el.querySelector<HTMLElement>(".mk-code");
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      ry(px * 8);
      rx(-py * 6);
      gx(e.clientX - r.left);
      gy(e.clientY - r.top);
    };
    const onEnter = () => {
      gsap.to(glow, { opacity: 1, duration: 0.3 });
      if (code) gsap.to(code, { z: 40, scale: 1.015, boxShadow: "0 30px 60px -20px rgba(0,0,0,.6)", duration: 0.5, ease: "power3.out" });
    };
    const onLeave = () => {
      rx(0); ry(0);
      gsap.to(glow, { opacity: 0, duration: 0.4 });
      if (code) gsap.to(code, { z: 0, scale: 1, boxShadow: "0 0 0 0 rgba(0,0,0,0)", duration: 0.5, ease: "power3.out" });
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const p = progress ?? 0;
  const activeStage = STAGES.reduce((acc, s, i) => (p >= s.at ? i : acc), 0);

  return (
    <section id="live" ref={sectionRef} className="relative pt-16 md:pt-24 pb-20 md:pb-24 bg-st-paper text-st-ink overflow-hidden">
      <div aria-hidden className="st-sky absolute top-24 left-1/2 -translate-x-1/2 w-[960px] h-[440px] opacity-35 pointer-events-none" />
      <div className="relative max-w-6xl w-full mx-auto px-5">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-8">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-st-ink-soft">Watch it build</p>
            <h2 className="mt-3 text-4xl md:text-5xl font-medium tracking-[-0.04em] leading-[1.02]">
              From one sentence <span className="font-serif italic font-normal st-highlight">to a running app.</span>
            </h2>
          </div>
          <p className="text-st-ink-soft max-w-xs text-sm leading-relaxed">
            {progress === undefined ? "This is a real build, played back." : "Scroll — every step happens as you go."}
          </p>
        </div>

        <div className="lb-window [perspective:1600px]">
          <div ref={tiltRef} className="relative will-change-transform">
            <ProductWindow {...(progress === undefined ? {} : { progress })} />
            <div ref={glowRef} aria-hidden className="pointer-events-none absolute left-0 top-0 -ml-48 -mt-48 h-96 w-96 rounded-full bg-st-volt/20 blur-3xl opacity-0 mix-blend-screen" />
          </div>
        </div>

        {progress !== undefined && (
          <div className="mt-4">
            <div className="h-1.5 rounded-full bg-st-line overflow-hidden">
              <div className="h-full bg-st-ink rounded-full transition-[width] duration-150" style={{ width: `${p * 100}%` }} />
            </div>
            <ol className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-4">
              {STAGES.map((s, i) => (
                <li key={s.label} className={`transition-opacity duration-300 ${i <= activeStage ? "opacity-100" : "opacity-40"}`}>
                  <p className={`text-sm font-medium ${i === activeStage ? "text-st-ink underline decoration-st-volt-deep decoration-2 underline-offset-4" : "text-st-ink"}`}>{s.label}</p>
                  <p className="text-xs text-st-ink-soft mt-1 leading-snug">{s.note}</p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
