import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { motion, AnimatePresence, useScroll, useSpring } from "framer-motion";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import confetti from "canvas-confetti";
import { ArrowRight, ArrowUp, Check, ChevronDown, LogOut, Sparkles, Zap } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { navigateAfterAuth, sanitizeNextPath } from "@/lib/auth/redirect";
import { AuthModal } from "@/components/landing/AuthModal";
import { StormCanvas } from "@/components/storm/StormCanvas";
import { useSmoothScroll } from "@/components/storm/useSmoothScroll";
import stormSky from "@/assets/storm-sky.jpg";
import makerNight from "@/assets/maker-night.jpg";
import { LiveBuildSection } from "@/components/marketing/LiveBuildSection";
import { FaqSection } from "@/components/marketing/FaqSection";
import { Reveal } from "@/components/marketing/Reveal";
import { BoltMark } from "@/components/ui/BoltMark";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Thunder — Strike an idea. Watch it run." },
      { name: "description", content: "Type one sentence. Thunder writes the code, runs it live in your browser and hands you every file." },
      { property: "og:title", content: "Thunder — Strike an idea. Watch it run." },
      { property: "og:description", content: "From a sentence to a running website in seconds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;
const ease = [0.22, 1, 0.36, 1] as const;

const CHIPS = [
  { label: "Landing page", prompt: "Build a sleek landing page for an architectural studio with a project gallery and booking form" },
  { label: "Dashboard", prompt: "Build an interactive SaaS analytics dashboard with revenue charts, filters, and customer table" },
  { label: "Online shop", prompt: "Build an online store for handcrafted ceramics with cart drawer and category filters" },
  { label: "Game", prompt: "Build a two-player tactical chess game with move history, legal move highlights, and restart" },
];

const TYPED = ["a booking page for my yoga studio", "a habit tracker with streaks", "a menu site for a ramen bar", "a chess game for two"];

const NAV_ITEMS = [
  { id: "live", label: "Watch it build", href: "#live" },
  { id: "how", label: "How it works", href: "#how" },
  { id: "showcase", label: "Showcase", href: "#showcase" },
  { id: "pricing", label: "Pricing", href: "#pricing" },
  { id: "faq", label: "FAQ", href: "#faq" },
];

const SHOWCASE = [
  {
    src: "/images/showcase-restaurant.png",
    name: "Ember & Salt",
    kind: "Restaurant site",
    time: "41s",
    prompt: "Build a warm editorial restaurant website for Ember & Salt with seasonal menu, tasting notes, and table reservation form",
  },
  {
    src: "/images/showcase-builder.png",
    name: "Studio Board",
    kind: "Project dashboard",
    time: "58s",
    prompt: "Build a calm project studio dashboard with kanban tasks, sprint progress, filters, and team workload metrics",
  },
  {
    src: "/images/showcase-chess.png",
    name: "Knight Moves",
    kind: "Chess game",
    time: "36s",
    prompt: "Build a playable two-player chess game with captured pieces, move log, check detection, and restart",
  },
];

const STEPS = [
  { n: "01", t: "Say it", d: "One sentence is enough. Thunder figures out the pages, the parts and the packages." },
  { n: "02", t: "It strikes", d: "Files appear one by one as tidy steps — designing, writing, installing — no wall of code." },
  { n: "03", t: "It runs", d: "A real live preview boots right in your browser. Click it, test it, change it by chatting." },
  { n: "04", t: "It's yours", d: "Download every file or keep building. No lock-in, no mystery boxes." },
];

const PLANS = [
  { name: "Spark", monthly: 0, annual: 0, note: "forever", feats: ["5 builds a day", "Live preview", "Download your code"] },
  { name: "Storm", monthly: 18, annual: 14, note: "per month", feats: ["Unlimited builds", "Private projects", "Priority speed"], hot: true },
  { name: "Supercell", monthly: 49, annual: 39, note: "per month", feats: ["Everything in Storm", "Team workspace", "Shared templates"] },
];

function LandingPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [typed, setTyped] = useState("");
  const [billing, setBilling] = useState<"monthly" | "annual">("monthly");
  const [activeNav, setActiveNav] = useState<string>("live");
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  useSmoothScroll();

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 220, damping: 32, restDelta: 0.001 });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) => document.getElementById(item.id)).filter(Boolean) as HTMLElement[];
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveNav(entry.target.id);
        }
      },
      { rootMargin: "-40% 0px -45% 0px" }
    );
    for (const sec of sections) observer.observe(sec);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    const handleSignedIn = () => {
      const stored = sanitizeNextPath(sessionStorage.getItem("thunder_oauth_next"));
      if (stored) {
        sessionStorage.removeItem("thunder_oauth_next");
        navigateAfterAuth(navigate, stored);
      }
    };

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setSignedIn(!!data.user);
      if (data.user) handleSignedIn();
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setSignedIn(!!session?.user);
      if (session?.user) {
        setDialogOpen(false);
        handleSignedIn();
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [navigate]);

  // Typewriter placeholder
  useEffect(() => {
    let i = 0, c = 0, del = false, t: ReturnType<typeof setTimeout>;
    const step = () => {
      const word = TYPED[i % TYPED.length] ?? "";
      c += del ? -1 : 1;
      setTyped(word.slice(0, c));
      if (!del && c === word.length) { del = true; t = setTimeout(step, 1600); return; }
      if (del && c === 0) { del = false; i++; }
      t = setTimeout(step, del ? 25 : 55);
    };
    t = setTimeout(step, 900);
    return () => clearTimeout(t);
  }, []);

  // GSAP: bolt draw, pinned horizontal steps, gallery parallax, stats & wordmark
  useIso(() => {
    gsap.registerPlugin(ScrollTrigger);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = gsap.context(() => {
      gsap.fromTo(".st-bolt-path", { strokeDashoffset: 400 }, { strokeDashoffset: 0, duration: 1.1, delay: 0.45, ease: "power3.inOut" });
      if (reduce) return;
      gsap.fromTo(".st-sky-img", { yPercent: -6, scale: 1.12 }, { yPercent: 6, scale: 1.12, ease: "none", scrollTrigger: { trigger: ".st-sky-sec", start: "top bottom", end: "bottom top", scrub: true } });
      gsap.fromTo(".st-maker-img", { yPercent: -6 }, { yPercent: 6, ease: "none", scrollTrigger: { trigger: ".st-maker", start: "top bottom", end: "bottom top", scrub: true } });
      const track = document.querySelector<HTMLElement>(".st-steps-track");
      if (track && window.innerWidth >= 768) {
        gsap.to(track, {
          x: () => -(track.scrollWidth - window.innerWidth + 64),
          ease: "none",
          scrollTrigger: { trigger: ".st-steps", pin: true, scrub: 0.6, end: () => `+=${track.scrollWidth}`, invalidateOnRefresh: true },
        });
      }
      gsap.utils.toArray<HTMLElement>(".st-shot").forEach((el, i) => {
        gsap.fromTo(el, { y: 70 + i * 35, rotate: i % 2 ? 2.5 : -2.5 }, { y: -30, rotate: 0, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } });
      });
      gsap.fromTo(
        ".st-stat-card",
        { y: 24, opacity: 0 },
        { y: 0, opacity: 1, stagger: 0.08, duration: 0.65, ease: "power3.out", scrollTrigger: { trigger: ".st-maker", start: "top 65%" } }
      );
      gsap.fromTo(".st-wordmark span", { yPercent: 110 }, { yPercent: 0, stagger: 0.05, ease: "power4.out", duration: 1, scrollTrigger: { trigger: ".st-wordmark", start: "top 90%" } });
    }, root);
    return () => ctx.revert();
  }, []);

  const strike = () => {
    const r = sendRef.current?.getBoundingClientRect();
    if (!r) return;
    confetti({ particleCount: 60, spread: 70, startVelocity: 32, scalar: 0.7, ticks: 90, shapes: ["square"],
      colors: ["#f2e300", "#1d2340", "#3d55d6"], origin: { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight } });
  };

  const start = (e?: FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text) { document.getElementById("prompt")?.focus(); return; }
    strike();
    const target = `/builder?prompt=${encodeURIComponent(text)}`;
    if (signedIn) setTimeout(() => { window.location.href = target; }, 450);
    else { sessionStorage.setItem("thunder_oauth_next", target); setDialogOpen(true); }
  };

  const prefillPrompt = (text: string) => {
    setPrompt(text);
    const el = document.getElementById("prompt");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el?.focus(), 350);
  };

  const currentPill = hoveredNav ?? activeNav;

  return (
    <div ref={root} className="min-h-screen bg-st-paper text-st-ink font-geist antialiased overflow-x-clip selection:bg-st-volt">
      {/* Top scroll progress bar (Framer Motion spring) */}
      <motion.div
        aria-hidden
        style={{ scaleX: smoothProgress, transformOrigin: "0% 50%" }}
        className="fixed top-0 inset-x-0 h-[2.5px] bg-st-ink z-[60]"
      />

      {/* Nav */}
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-200 ${
          scrolled
            ? "bg-st-paper/90 backdrop-blur-xl border-b border-st-line shadow-xs"
            : "bg-st-paper/70 backdrop-blur-md border-b border-transparent"
        }`}
      >
        <div className="mx-auto max-w-6xl h-16 px-5 flex items-center justify-between">
          <a href="#top" className="flex items-center gap-2 text-[17px] font-semibold tracking-tight group">
            <BoltMark className="w-5 h-6 transition-transform duration-200 group-hover:rotate-[-8deg] group-hover:scale-110" />
            <span>thunder</span>
          </a>

          <nav
            onMouseLeave={() => setHoveredNav(null)}
            className="hidden md:flex items-center gap-0.5 rounded-full border border-st-line bg-st-sheet/80 backdrop-blur-xl px-1.5 h-10 text-sm"
          >
            {NAV_ITEMS.map((item) => {
              const isSelected = currentPill === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onMouseEnter={() => setHoveredNav(item.id)}
                  className={`relative px-3.5 h-7 grid place-items-center rounded-full transition-colors ${
                    isSelected ? "text-st-paper" : "text-st-ink-soft hover:text-st-ink"
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="landing-nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-st-ink -z-0"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </a>
              );
            })}
          </nav>

          {signedIn ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 text-sm text-st-ink-soft hover:text-st-ink px-3 h-9 rounded-full hover:bg-st-paper-2 cursor-pointer transition-colors"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
              <Link to="/dashboard" className="st-btn">My projects <ArrowRight className="w-4 h-4" /></Link>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button onClick={() => setDialogOpen(true)} className="hidden sm:block text-sm text-st-ink-soft hover:text-st-ink px-3 cursor-pointer transition-colors">Sign in</button>
              <button onClick={() => document.getElementById("prompt")?.focus()} className="st-btn cursor-pointer">Start free</button>
            </div>
          )}
        </div>
      </header>

      {/* Hero */}
      <section id="top" className="relative min-h-[100svh] pt-28 pb-16 flex flex-col items-center justify-center st-grain overflow-hidden">
        <div className="absolute inset-0 st-sky opacity-70 pointer-events-none" />
        <div aria-hidden className="grid-bg absolute inset-0 opacity-45 pointer-events-none" />
        <div className="absolute inset-0 bg-st-paper st-flash pointer-events-none mix-blend-screen" />
        <StormCanvas className="absolute inset-0 w-full h-full pointer-events-none" />

        <div className="relative w-full max-w-4xl mx-auto px-5 text-center">
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.6, ease }}
            className="inline-flex items-center gap-2 h-8 px-3.5 rounded-full border border-st-ink bg-st-volt text-xs font-medium st-strike-shadow"
          >
            <Zap className="w-3.5 h-3.5" fill="currentColor" />
            <span>Sentence in. Website out.</span>
          </motion.div>

          <h1 className="mt-8 text-[clamp(3rem,9vw,7.5rem)] font-medium tracking-[-0.05em] leading-[0.9]">
            <motion.span className="block" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, duration: 0.9, ease }}>
              Strike an idea.
            </motion.span>
            <motion.span className="relative inline-block font-serif italic font-normal tracking-[-0.02em]" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.26, duration: 0.9, ease }}>
              Watch it run.
              <svg viewBox="0 0 300 30" className="absolute -bottom-3 left-0 w-full h-5 text-st-volt-deep" fill="none" aria-hidden>
                <path className="st-bolt-path" d="M2 18 L70 10 L60 22 L150 8 L140 20 L298 6" stroke="currentColor" strokeWidth="5" strokeLinejoin="round" strokeDasharray="400" />
              </svg>
            </motion.span>
          </h1>

          <motion.form
            onSubmit={start}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.45, duration: 0.8, ease }}
            className="mt-14 mx-auto max-w-2xl text-left rounded-[22px] bg-st-paper/95 backdrop-blur-md border border-st-ink st-strike-shadow focus-within:-translate-x-0.5 focus-within:-translate-y-0.5 transition-transform"
          >
            <div className="flex items-center justify-between px-5 pt-4">
              <label htmlFor="prompt" className="text-[11px] uppercase tracking-[0.18em] text-st-ink-faint font-mono">
                What do you want to build?
              </label>
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono text-st-ink-faint">
                 Powered by Gemini 4 Hydrogen
              </span>
            </div>
            <div className="relative">
              <textarea
                id="prompt"
                rows={2}
                data-lenis-prevent
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) start(e); }}
                className="relative z-10 w-full resize-none bg-transparent px-5 pt-2 text-lg outline-none overflow-y-auto overscroll-contain"
              />
              {!prompt && (
                <div aria-hidden className="absolute left-5 top-2 text-lg text-st-ink-faint pointer-events-none">
                  Build {typed}<span className="st-caret">▍</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between px-4 pb-3 pt-1">
              <span className="text-[11px] text-st-ink-faint font-mono">
                Press Enter ↵ to launch builder
              </span>
              <motion.button
                ref={sendRef}
                type="submit"
                aria-label="Start building"
                whileHover={{ scale: 1.08, rotate: -8 }}
                whileTap={{ scale: 0.94 }}
                className="w-10 h-10 grid place-items-center rounded-full bg-st-ink text-st-volt shadow-xs cursor-pointer"
              >
                <ArrowUp className="w-5 h-5" strokeWidth={2.5} />
              </motion.button>
            </div>
          </motion.form>

          <motion.div
            className="mt-5 flex flex-wrap justify-center gap-2"
            initial="h"
            animate="s"
            variants={{ s: { transition: { staggerChildren: 0.06, delayChildren: 0.72 } } }}
          >
            {CHIPS.map((c) => (
              <motion.button
                key={c.label}
                type="button"
                variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0 } }}
                whileHover={{ y: -2, scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => { setPrompt(c.prompt); document.getElementById("prompt")?.focus(); }}
                className="st-chip cursor-pointer"
              >
                {c.label}
              </motion.button>
            ))}
          </motion.div>

          <motion.a
            href="#live"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.1, duration: 0.6 }}
            className="mt-12 inline-flex items-center gap-1.5 text-xs font-mono text-st-ink-faint hover:text-st-ink transition-colors"
          >
            <span>Scroll to see it build</span>
            <motion.span animate={{ y: [0, 4, 0] }} transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}>
              <ChevronDown className="w-3.5 h-3.5" />
            </motion.span>
          </motion.a>
        </div>
      </section>

      {/* Ticker */}
      <div className="border-y border-st-ink bg-st-volt overflow-hidden">
        <div className="marquee flex w-max gap-10 py-3 text-sm font-mono uppercase tracking-widest">
          {[...Array(2)].flatMap((_, k) => ["Real code", "Cached packages", "Live preview", "Every file yours", "Edits touch only what changes", "Runs in your browser"].map((t) => (
            <span key={`${k}${t}`} className="flex items-center gap-10">{t}<BoltMark className="w-3 h-4" /></span>
          )))}
        </div>
      </div>

      {/* Story */}
      <LiveBuildSection />

      <section className="st-sky-sec py-24">
        <div className="max-w-6xl mx-auto px-5">
          <Reveal>
            <div className="relative overflow-hidden rounded-[28px] border border-st-ink/20 bg-st-night text-st-paper min-h-[460px] flex items-end shadow-workspace">
              <img src={stormSky} alt="A lightning bolt striking an open plain beneath storm clouds at dusk" width={1920} height={1088} loading="lazy"
                className="st-sky-img absolute inset-0 w-full h-full object-cover will-change-transform" />
              <div className="absolute inset-0 bg-gradient-to-t from-st-night via-st-night/40 to-transparent" />
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ repeat: Infinity, duration: 4.5, ease: "easeInOut" }}
                className="hidden sm:flex absolute top-6 right-6 items-center gap-2 px-3.5 h-8 rounded-full bg-st-paper/95 text-st-ink border border-st-ink text-xs font-mono"
              >
                <Zap className="w-3.5 h-3.5 text-st-storm" fill="currentColor" />
                Zero-config browser runtime
              </motion.div>
              <div className="st-sky-copy relative p-8 md:p-12 max-w-2xl">
                <p className="font-mono text-xs uppercase tracking-[0.2em] text-st-volt">Why Thunder</p>
                <h2 className="mt-3 text-4xl md:text-5xl font-medium tracking-[-0.04em] leading-[1.02]">
                  Good ideas strike fast. <span className="font-serif italic font-normal">Your tools should too.</span>
                </h2>
                <p className="mt-4 text-st-paper/75 leading-relaxed">We built Thunder for the moment an idea lands — so you can see it working while it still feels exciting, not after a weekend of setup.</p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* How — pinned horizontal steps */}
      <section id="how" className="st-steps relative md:h-screen flex flex-col justify-center py-24 md:py-0 overflow-hidden">
        <div className="px-5 md:px-16 mb-10">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-st-ink-faint">How it works</p>
          <h2 className="mt-3 text-5xl md:text-6xl font-medium tracking-[-0.04em]">Four beats, <span className="font-serif italic font-normal st-highlight">one flash.</span></h2>
        </div>
        <div className="st-steps-track flex flex-col md:flex-row gap-6 px-5 md:px-16 md:w-max">
          {STEPS.map((s) => (
            <motion.article
              key={s.n}
              whileHover={{ y: -6 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="st-card rounded-3xl p-8 md:w-[26rem] md:h-[22rem] flex flex-col justify-between hover:border-st-ink transition-colors"
            >
              <div className="flex items-start justify-between">
                <span className="font-serif italic text-7xl text-st-storm">{s.n}</span>
                <span className="w-8 h-8 rounded-full border border-st-line bg-st-paper-2 grid place-items-center text-xs font-mono text-st-ink-soft">→</span>
              </div>
              <div>
                <h3 className="text-2xl font-medium tracking-tight">{s.t}</h3>
                <p className="mt-2 text-st-ink-soft leading-relaxed">{s.d}</p>
              </div>
            </motion.article>
          ))}
          <motion.div
            whileHover={{ y: -6 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            className="rounded-3xl p-8 md:w-[26rem] md:h-[22rem] bg-st-volt border border-st-ink st-strike-shadow text-st-ink flex flex-col justify-between"
          >
            <BoltMark className="w-10 h-12" />
            <p className="text-3xl font-serif italic leading-tight">Most sites go from sentence to running preview in under a minute.</p>
          </motion.div>
        </div>
      </section>

      {/* Maker split */}
      <section className="st-maker py-28">
        <div className="max-w-6xl mx-auto px-5 grid md:grid-cols-2 gap-12 items-center">
          <Reveal>
            <div className="overflow-hidden rounded-[28px] border border-st-ink/20 aspect-[4/5] shadow-workspace">
              <img src={makerNight} alt="Hands typing on a laptop at night while lightning flashes outside the window" width={1280} height={1600} loading="lazy"
                className="st-maker-img w-full h-[120%] -mt-[10%] object-cover will-change-transform" />
            </div>
          </Reveal>
          <div>
            <Reveal>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-st-ink-faint">Built for late-night ideas</p>
              <h2 className="mt-4 text-5xl md:text-6xl font-medium tracking-[-0.04em] leading-[0.95]">No setup. <span className="font-serif italic font-normal st-highlight">Just the spark.</span></h2>
              <p className="mt-6 text-lg text-st-ink-soft leading-relaxed max-w-md">No installs, no servers, no config files. Open Thunder, type what's in your head, and have something you can click before the thought goes cold.</p>
            </Reveal>
            <ul className="mt-8 grid grid-cols-2 gap-4 max-w-md">
              {[["Seconds", "to first preview"], ["0", "things to install"], ["100%", "of the code is yours"], ["1", "sentence to start"]].map(([a, b]) => (
                <motion.li
                  key={b}
                  whileHover={{ y: -4, scale: 1.02 }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                  className="st-stat-card st-card rounded-2xl p-4 hover:border-st-ink transition-colors"
                >
                  <p className="text-3xl font-medium tracking-tight">{a}</p>
                  <p className="text-sm text-st-ink-soft">{b}</p>
                </motion.li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Showcase */}
      <section id="showcase" className="py-28 bg-[#070D1A] text-white border-y border-white/10 relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_0%,rgba(61,85,214,0.16),transparent_70%)]"
        />
        <div className="relative max-w-6xl mx-auto px-5">
          <div className="flex items-end justify-between gap-6 flex-wrap">
            <h2 className="text-5xl md:text-6xl font-medium tracking-[-0.04em] text-white">
              Struck with <span className="font-serif italic font-normal text-st-volt">Thunder.</span>
            </h2>
            <p className="max-w-xs text-slate-300/75 leading-relaxed">
              Each one started as a single sentence. Click any build to try a similar prompt.
            </p>
          </div>
          <div className="mt-16 grid md:grid-cols-3 gap-6">
            {SHOWCASE.map((s) => (
              <figure key={s.name} className="st-shot group">
                <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#0D1526] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] transition-colors duration-300 group-hover:border-st-volt/45">
                  <img src={s.src} alt={`${s.name}, a ${s.kind.toLowerCase()} built with Thunder`} loading="lazy"
                    className="w-full aspect-[4/3] object-cover object-top transition-transform duration-700 group-hover:scale-105" />
                  <button
                    type="button"
                    onClick={() => prefillPrompt(s.prompt)}
                    className="absolute bottom-3 right-3 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-st-volt text-[#070D1A] text-xs font-semibold border border-st-volt shadow-md cursor-pointer"
                  >
                    <span>Try similar</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                <figcaption className="mt-4 flex items-center justify-between text-sm">
                  <span>
                    <span className="font-medium text-white">{s.name}</span>{" "}
                    <span className="text-slate-400">· {s.kind}</span>
                  </span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-st-volt/10 border border-st-volt/25 text-st-volt">
                    ⚡ {s.time}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-28">
        <div className="max-w-5xl mx-auto px-5">
          <div className="text-center">
            <h2 className="text-5xl md:text-6xl font-medium tracking-[-0.04em]">Pick your <span className="font-serif italic font-normal st-highlight">weather.</span></h2>
            <div className="mt-7 inline-flex items-center gap-1 p-1 rounded-full bg-st-paper-2 border border-st-line">
              {(["monthly", "annual"] as const).map((cycle) => (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setBilling(cycle)}
                  className={`relative px-4 h-8 rounded-full text-xs font-medium capitalize transition-colors cursor-pointer ${
                    billing === cycle ? "text-st-paper" : "text-st-ink-soft hover:text-st-ink"
                  }`}
                >
                  {billing === cycle && (
                    <motion.span
                      layoutId="billing-cycle-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-st-ink"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {cycle}
                    {cycle === "annual" && (
                      <span className="px-1.5 py-0.5 rounded-full bg-st-volt text-st-ink text-[10px] font-mono">
                        -20%
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-12 grid md:grid-cols-3 gap-5">
            {PLANS.map((p, i) => {
              const price = billing === "annual" ? p.annual : p.monthly;
              return (
                <motion.div
                  key={p.name}
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ delay: i * 0.08, duration: 0.6, ease }}
                  whileHover={{ y: -6 }}
                  className={`rounded-3xl p-7 border ${p.hot ? "bg-st-volt border-st-ink st-strike-shadow" : "st-card"}`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-medium">{p.name}</h3>
                    {p.hot && <span className="text-[11px] font-mono uppercase tracking-widest bg-st-ink text-st-volt rounded-full px-2 py-1">Popular</span>}
                  </div>
                  <p className="mt-6 flex items-baseline gap-1.5">
                    <AnimatePresence mode="wait">
                      <motion.span
                        key={`${p.name}-${price}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.18 }}
                        className="text-5xl font-medium tracking-tight inline-block"
                      >
                        ${price}
                      </motion.span>
                    </AnimatePresence>
                    <span className="text-st-ink-soft text-sm">{p.note}</span>
                  </p>
                  <ul className="mt-6 space-y-2.5 text-sm">
                    {p.feats.map((f) => <li key={f} className="flex gap-2"><Check className="w-4 h-4 mt-0.5 shrink-0" /> {f}</li>)}
                  </ul>
                  <button
                    onClick={() => prefillPrompt("")}
                    className="st-btn mt-8 w-full justify-center cursor-pointer"
                  >
                    Start with {p.name}
                  </button>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <FaqSection />

      {/* Footer */}
      <footer className="border-t border-st-line pt-16 pb-8 overflow-hidden">
        <div className="max-w-6xl mx-auto px-5 flex flex-wrap justify-between gap-6 text-sm text-st-ink-soft">
          <p className="max-w-xs">Thunder turns a sentence into a running website you can use and show others.</p>
          <div className="flex flex-wrap gap-6">
            <a href="#how" className="hover:text-st-ink">How it works</a>
            <a href="#showcase" className="hover:text-st-ink">Showcase</a>
            <a href="#pricing" className="hover:text-st-ink">Pricing</a>
            <a href="#faq" className="hover:text-st-ink">FAQ</a>
            <Link to="/privacy" className="hover:text-st-ink">Privacy</Link>
            <Link to="/terms" className="hover:text-st-ink">Terms</Link>
            {signedIn ? (
              <button type="button" onClick={logout} className="hover:text-st-ink cursor-pointer">Sign out</button>
            ) : (
              <button onClick={() => setDialogOpen(true)} className="hover:text-st-ink cursor-pointer">Sign in</button>
            )}
          </div>
        </div>
        <div className="st-wordmark mt-10 flex justify-center overflow-hidden text-[clamp(5rem,22vw,20rem)] font-semibold tracking-[-0.07em] leading-[0.8]" aria-label="thunder">
          {"thunder".split("").map((l, i) => <span key={i} className="inline-block" aria-hidden>{l}</span>)}
        </div>
        <p className="mt-6 text-center text-xs text-st-ink-faint">© {new Date().getFullYear()} Thunder</p>
      </footer>

      <AnimatePresence>{dialogOpen && <AuthModal dialogOpen={dialogOpen} setDialogOpen={setDialogOpen} />}</AnimatePresence>
    </div>
  );
}
