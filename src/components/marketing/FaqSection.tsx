/**
 * Stormpaper FAQ accordion with crisp spring transitions and zero dots.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Sparkles } from "lucide-react";

const FAQS = [
  {
    q: "How does Thunder run apps directly in my browser?",
    a: "Thunder boots an isolated WebContainer Node.js runtime inside your browser tab, installs packages locally, and runs a real Vite dev server with instant hot-reload.",
  },
  {
    q: "Why are repeat builds so fast?",
    a: "After your first project install, Thunder snapshots the installed node_modules into your browser's IndexedDB cache. New builds restore the starter stack in seconds with zero network downloads.",
  },
  {
    q: "Can I edit the generated code and export it?",
    a: "Yes. Every project includes a full file explorer, Monaco code editor, integrated terminal, and one-click ZIP download with clean React, TypeScript, and Tailwind source files.",
  },
  {
    q: "What happens when I ask Thunder for follow-up changes?",
    a: "Follow-up edits only update the files that need to change. If a new package is required, your existing preview stays live while the extra dependency installs in the background.",
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="py-24 md:py-28 bg-st-paper border-t border-st-line text-st-ink">
      <div className="max-w-3xl mx-auto px-5">
        <div className="text-center mb-14">
          <div className="inline-flex items-center gap-1.5 px-3 h-7 rounded-full border border-st-line bg-st-sheet text-[11px] font-mono uppercase tracking-[0.18em] text-st-ink-soft mb-4">
            <Sparkles className="w-3.5 h-3.5 text-st-storm" />
            <span>FAQ</span>
          </div>
          <h2 className="text-4xl md:text-5xl font-medium tracking-[-0.04em]">
            Common <span className="font-serif italic font-normal st-highlight">questions.</span>
          </h2>
          <p className="mt-3 text-sm text-st-ink-soft">
            Everything you need to know about running, editing, and exporting apps in Thunder.
          </p>
        </div>

        <div className="space-y-4">
          {FAQS.map((item, idx) => {
            const isOpen = openIndex === idx;
            const num = String(idx + 1).padStart(2, "0");
            return (
              <motion.div
                key={item.q}
                layout
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className={`rounded-2xl border transition-all duration-200 ${
                  isOpen
                    ? "bg-st-sheet border-st-ink st-strike-shadow"
                    : "bg-st-sheet border-st-line hover:border-st-ink/45"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-5 sm:px-6 py-4.5 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-mono shrink-0 border transition-colors ${
                        isOpen
                          ? "bg-st-volt border-st-ink text-st-ink font-semibold"
                          : "bg-st-paper-2 border-st-line text-st-ink-soft"
                      }`}
                    >
                      {num}
                    </span>
                    <span className="text-[15px] font-medium text-st-ink leading-snug">
                      {item.q}
                    </span>
                  </span>
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0 }}
                    transition={{ type: "spring", stiffness: 340, damping: 24 }}
                    className={`w-8 h-8 rounded-full border grid place-items-center shrink-0 transition-colors ${
                      isOpen
                        ? "bg-st-ink border-st-ink text-st-volt"
                        : "bg-st-paper border-st-line text-st-ink"
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                  </motion.span>
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="px-5 sm:px-6 pb-5 pt-1 border-t border-st-line/70">
                        <p className="pl-10.5 text-sm text-st-ink-soft leading-relaxed">
                          {item.a}
                        </p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
