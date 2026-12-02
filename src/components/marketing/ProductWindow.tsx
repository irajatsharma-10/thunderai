/**
 * Crafted product mock of the Thunder workbench: chat, file tree, code editor,
 * terminal and live preview, animated through one build cycle on loop.
 */
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronRight, FileCode2, Folder, Loader2, RotateCw, Lock, Flame, Plus } from "lucide-react";

type Tok = [string, string];
const K = "text-syn-key", S = "text-syn-str", F = "text-syn-fn", N = "text-syn-num", P = "text-mk-dim", C = "text-mk-faint";
const CODE: Tok[][] = [
  [[K, "import"], [P, " { useHabits } "], [K, "from"], [S, " \"./hooks/useHabits\""], [P, ";"]],
  [[K, "import"], [P, " { StreakRing } "], [K, "from"], [S, " \"./components/StreakRing\""], [P, ";"]],
  [],
  [[K, "export default function"], [F, " App"], [P, "() {"]],
  [[P, "  "], [K, "const"], [P, " { habits, toggle } = "], [F, "useHabits"], [P, "();"]],
  [[P, "  "], [K, "const"], [P, " done = habits."], [F, "filter"], [P, "(h => h.today).length;"]],
  [],
  [[P, "  "], [K, "return"], [P, " ("]],
  [[P, "    <"], [F, "main"], [P, " className="], [S, "\"mx-auto max-w-sm p-6\""], [P, ">"]],
  [[P, "      <"], [F, "StreakRing"], [P, " value={done} total={"], [N, "habits.length"], [P, "} />"]],
  [[P, "      {habits."], [F, "map"], [P, "(h => ("]],
  [[P, "        <"], [F, "HabitRow"], [P, " key={h.id} habit={h} onToggle={toggle} />"]],
  [[P, "      ))}"]],
  [[P, "    </"], [F, "main"], [P, ">"]],
  [[P, "  );"]],
  [[P, "}"]],
];
const TERMINAL = [
  [C, "$ npm install"],
  [P, "added 184 packages in 3.1s"],
  [C, "$ npm run dev"],
  [P, "VITE v5.4  ready in 412 ms"],
  ["text-mk-ok", "➜  Local:   http://localhost:5173/"],
];
const STEPS = ["Planned habits, streaks & reminders", "Created 9 files", "Installed dependencies", "Started dev server"];
const FILES = [
  { d: 0, n: "src", dir: true },
  { d: 1, n: "components", dir: true },
  { d: 2, n: "StreakRing.tsx" },
  { d: 2, n: "HabitRow.tsx" },
  { d: 1, n: "hooks", dir: true },
  { d: 2, n: "useHabits.ts" },
  { d: 1, n: "App.tsx", active: true },
  { d: 0, n: "package.json" },
];
const HABITS = [
  { n: "Morning run", s: 12, on: true },
  { n: "Read 20 pages", s: 7, on: true },
  { n: "No sugar", s: 3, on: false },
  { n: "Meditate", s: 21, on: true },
];

/** Last tick of one build cycle; the app is live from tick 36. */
export const BUILD_TICKS = 44;

/**
 * Without `progress` the window loops on a timer. With `progress` (0 → 1) the
 * build is driven from outside, e.g. by scroll position.
 */
export function ProductWindow({ progress }: { progress?: number } = {}) {
  const [autoTick, setAutoTick] = useState(0);
  const driven = progress !== undefined;
  useEffect(() => {
    if (driven) return;
    const id = setInterval(() => setAutoTick((t) => (t + 1) % 70), 120);
    return () => clearInterval(id);
  }, [driven]);
  const tick = driven ? Math.round(Math.min(1, Math.max(0, progress)) * BUILD_TICKS) : autoTick;
  const lines = Math.min(CODE.length, Math.max(0, tick - 4));
  const step = tick < 6 ? 0 : tick < 22 ? 1 : tick < 30 ? 2 : tick < 36 ? 3 : 4;
  const termLines = tick < 22 ? 0 : Math.min(TERMINAL.length, Math.floor((tick - 22) / 3) + 1);
  const live = tick >= 36;

  return (
    <div className="mk-window rounded-2xl overflow-hidden font-geist text-[13px] text-mk-text select-none">
      {/* title bar */}
      <div className="h-11 flex items-center gap-3 px-4 border-b border-mk-line bg-mk-panel-2/60">
        <div className="flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className="w-3 h-3 rounded-full bg-mk-line-strong" />)}</div>
        <div className="flex-1 flex justify-center">
          <div className="flex items-center gap-2 h-7 px-3 rounded-md border border-mk-line bg-mk-bg/60 text-mk-faint text-xs w-full max-w-sm">
            <Lock className="w-3 h-3" /> thunder.app/build/<span className="text-mk-dim">habit-loop</span>
          </div>
        </div>
        <span className={`flex items-center gap-1.5 text-xs ${live ? "text-mk-ok" : "text-mk-faint"}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${live ? "bg-mk-ok" : "bg-mk-faint animate-pulse"}`} />{live ? "Live" : "Building"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[160px_1fr_280px] lg:grid-cols-[260px_180px_1fr_340px] h-[520px]">
        {/* chat */}
        <aside className="hidden lg:flex flex-col border-r border-mk-line p-4 gap-4">
          <div className="self-end max-w-[90%] rounded-2xl rounded-br-md bg-mk-panel-2 border border-mk-line px-3 py-2 text-mk-text">
            A habit tracker with streaks and a daily progress ring
          </div>
          <div className="flex items-center gap-2 text-xs text-mk-faint"><Flame className="w-3.5 h-3.5 text-volt" /> Thunder</div>
          <ul className="space-y-2.5">
            {STEPS.map((s, i) => (
              <li key={s} className={`flex items-start gap-2.5 transition-opacity duration-500 ${i <= step ? "opacity-100" : "opacity-30"}`}>
                <span className="mt-0.5 w-4 h-4 grid place-items-center">
                  {i < step ? <Check className="w-3.5 h-3.5 text-mk-ok" /> : i === step ? <Loader2 className="w-3.5 h-3.5 animate-spin text-volt" /> : <span className="w-1.5 h-1.5 rounded-full bg-mk-faint" />}
                </span>
                <span className="text-mk-dim leading-snug">{s}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto rounded-xl border border-mk-line bg-mk-bg/60 px-3 py-2.5 text-mk-faint flex items-center justify-between">
            Ask for a change… <span className="text-[10px] border border-mk-line rounded px-1">⏎</span>
          </div>
        </aside>

        {/* files */}
        <aside className="hidden md:block border-r border-mk-line py-3 font-mono text-xs">
          <div className="px-4 pb-2 text-[10px] tracking-[0.18em] text-mk-faint">EXPLORER</div>
          {FILES.map((f) => (
            <div key={f.n} style={{ paddingLeft: 14 + f.d * 12 }}
              className={`flex items-center gap-1.5 h-7 pr-2 ${f.active ? "bg-volt/10 text-mk-text border-l-2 border-volt" : "text-mk-dim border-l-2 border-transparent"}`}>
              {f.dir ? <><ChevronRight className="w-3 h-3 rotate-90 text-mk-faint" /><Folder className="w-3.5 h-3.5 text-mk-faint" /></> : <FileCode2 className="w-3.5 h-3.5 ml-[18px] text-syn-fn/80" />}
              <span className="truncate">{f.n}</span>
            </div>
          ))}
        </aside>

        {/* editor + terminal */}
        <section className="mk-code flex flex-col min-w-0">
          <div className="h-9 flex items-end gap-px px-2 border-b border-mk-line bg-mk-bg/30 font-mono text-xs">
            <div className="h-8 px-3 flex items-center gap-2 rounded-t-md bg-mk-panel-2 border border-b-0 border-mk-line text-mk-text"><FileCode2 className="w-3.5 h-3.5 text-syn-fn" />App.tsx</div>
            <div className="h-8 px-3 flex items-center text-mk-faint">useHabits.ts</div>
          </div>
          <pre className="flex-1 overflow-hidden px-0 py-3 font-mono text-[12.5px] leading-[1.7]">
            {CODE.map((ln, i) => (
              <div key={i} className={`flex transition-opacity duration-300 ${i < lines ? "opacity-100" : "opacity-0"}`}>
                <span className="w-10 shrink-0 text-right pr-4 text-mk-faint/60">{i + 1}</span>
                <span className="whitespace-pre">
                  {ln.map(([c, t], j) => <span key={j} className={c}>{t}</span>)}
                  {i === lines - 1 && lines < CODE.length && <span className="caret inline-block w-[7px] h-[14px] -mb-[2px] ml-px bg-volt" />}
                </span>
              </div>
            ))}
          </pre>
          <div className="h-[132px] border-t border-mk-line bg-mk-bg/70 font-mono text-xs">
            <div className="h-8 flex items-center gap-4 px-4 border-b border-mk-line text-mk-faint">
              <span className="text-mk-text border-b border-volt h-full flex items-center">Terminal</span><span>Problems</span><span className="ml-auto text-mk-ok">{live ? "0 errors" : ""}</span>
            </div>
            <div className="px-4 py-2 space-y-1">
              {TERMINAL.slice(0, termLines).map(([c, t], i) => (
                <motion.div key={i} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} className={c}>{t}</motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* preview */}
        <section className="hidden md:flex flex-col border-l border-mk-line bg-mk-bg/40">
          <div className="h-9 flex items-center gap-2 px-3 border-b border-mk-line text-xs text-mk-faint">
            <RotateCw className="w-3.5 h-3.5" /> localhost:5173
          </div>
          <div className="flex-1 p-4">
            <AnimatePresence mode="wait">
              {live ? (
                <motion.div key="app" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}
                  className="h-full rounded-xl bg-mk-text text-mk-bg p-5 flex flex-col">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider opacity-50">Today</div>
                      <div className="font-serif text-2xl leading-tight">Keep the loop.</div>
                    </div>
                    <svg viewBox="0 0 36 36" className="w-12 h-12 -rotate-90">
                      <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="4" />
                      <motion.circle cx="18" cy="18" r="15" fill="none" stroke="var(--brand-volt-deep)" strokeWidth="4" strokeLinecap="round"
                        strokeDasharray="94.2" initial={{ strokeDashoffset: 94.2 }} animate={{ strokeDashoffset: 94.2 * 0.25 }} transition={{ duration: 1.2, delay: 0.3 }} />
                    </svg>
                  </div>
                  <ul className="mt-5 space-y-2">
                    {HABITS.map((h, i) => (
                      <motion.li key={h.n} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 * i + 0.3 }}
                        className="flex items-center gap-3 rounded-lg border border-mk-bg/10 px-3 py-2.5">
                        <span className={`w-5 h-5 rounded-md grid place-items-center ${h.on ? "bg-mk-bg text-mk-text" : "border border-mk-bg/25"}`}>{h.on && <Check className="w-3 h-3" />}</span>
                        <span className="flex-1">{h.n}</span>
                        <span className="text-xs opacity-50 tabular-nums">{h.s}d</span>
                      </motion.li>
                    ))}
                  </ul>
                  <div className="mt-auto flex items-center justify-center gap-1.5 rounded-lg bg-mk-bg text-mk-text py-2.5 text-xs"><Plus className="w-3.5 h-3.5" /> New habit</div>
                </motion.div>
              ) : (
                <motion.div key="wait" exit={{ opacity: 0 }} className="h-full rounded-xl border border-dashed border-mk-line grid place-items-center text-mk-faint text-xs">
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-5 h-5 animate-spin" /> Waiting for dev server
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>
      </div>
    </div>
  );
}
