import { useEffect, useRef, useState } from "react";
import { FORM_URL, STEPS, type CallerStep } from "@/data/workspace";
import { mountCommandCenter, type CommandApi, type SceneHooks } from "@/scene/mountCommandCenter";
import { cn } from "@/utils/cn";

type Burst = { id: number; label: string };

function useChecks() {
  const [checks, setChecks] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem("asto-caller-checks");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const toggle = (key: string) => {
    setChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("asto-caller-checks", JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return next;
    });
  };

  return { checks, toggle };
}

function LogoMark() {
  return (
    <svg className="spin-slow h-11 w-11 shrink-0" viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="asto-gold" x1="8" y1="6" x2="56" y2="58">
          <stop offset="0" stopColor="#fff6dc" />
          <stop offset="0.45" stopColor="#e7c56b" />
          <stop offset="1" stopColor="#8a6424" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="22" fill="none" stroke="url(#asto-gold)" strokeWidth="1.6" />
      <circle cx="32" cy="32" r="14.5" fill="none" stroke="url(#asto-gold)" strokeWidth="1" opacity="0.8" />
      <circle cx="32" cy="32" r="3.1" fill="#f8e7b6" />
      <path d="M32 7.5 L34.2 14.2 L29.8 14.2 Z" fill="#f0d48a" />
    </svg>
  );
}

function SubmitLink({ className }: { className?: string }) {
  return (
    <div className={cn("gold-wrap", className)}>
      <a className="gold-btn" href={FORM_URL} target="_blank" rel="noopener noreferrer">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M7 1.2 L12.4 7 L7 12.8 L1.6 7 Z" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
        <span>Customer Details Submit Here</span>
      </a>
    </div>
  );
}

function StepButton({
  step,
  active,
  hot,
  compact,
  onClick,
}: {
  step: CallerStep;
  active: boolean;
  hot: boolean;
  compact?: boolean;
  onClick: () => void;
}) {
  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn("chip-btn", active && "is-on", hot && "is-hot")}
      >
        <span className="chip-id mr-1.5">{step.id}</span>
        {step.title}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("rail-btn", active && "is-on", hot && "is-hot")}
    >
      <span className="rail-id text-2xl leading-none">{step.id}</span>
      <span>
        <span className="rail-kicker">{step.kicker}</span>
        <span className="rail-title">{step.title}</span>
      </span>
    </button>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useRef<CommandApi | null>(null);
  const hooksRef = useRef<SceneHooks>({
    onHover: () => {},
    onSelect: () => {},
    onReady: () => {},
    onError: () => {},
    onBurst: () => {},
  });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showLoader, setShowLoader] = useState(true);
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [burst, setBurst] = useState<Burst | null>(null);
  const [coarse, setCoarse] = useState(false);
  const [copied, setCopied] = useState(false);
  const { checks, toggle } = useChecks();

  hooksRef.current.onHover = setHovered;
  hooksRef.current.onSelect = setSelected;
  hooksRef.current.onReady = () => setReady(true);
  hooksRef.current.onError = () => {
    setFailed(true);
    setReady(true);
  };
  hooksRef.current.onBurst = (label) => setBurst({ id: performance.now(), label });

  useEffect(() => {
    setCoarse(window.matchMedia("(pointer: coarse)").matches);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const api = mountCommandCenter(canvas, hooksRef.current);
    apiRef.current = api;
    return () => api.dispose();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setShowLoader(false), 700);
    return () => window.clearTimeout(id);
  }, [ready]);

  useEffect(() => {
    if (!burst) return;
    const id = window.setTimeout(() => setBurst(null), 1450);
    return () => window.clearTimeout(id);
  }, [burst]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelected(null);
        apiRef.current?.clearSelection();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choose = (index: number) => {
    setSelected(index);
    apiRef.current?.select(index);
  };

  const closePanel = () => {
    setSelected(null);
    apiRef.current?.clearSelection();
  };

  const step = selected !== null ? STEPS[selected] : null;
  const doneCount = step ? step.tips.filter((_, i) => checks[`${step.index}-${i}`]).length : 0;

  const copyScript = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#07060b] text-[#f6ecd8]">
      <canvas
        ref={canvasRef}
        className={cn("absolute inset-0 h-full w-full touch-none", failed && "hidden")}
        aria-label="ASTO WEB Caller Workspace holographic command center"
      />
      <div className="vignette pointer-events-none absolute inset-0 z-10" />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col gap-3 px-3 pt-[max(0.85rem,env(safe-area-inset-top))] sm:px-5 md:flex-row md:items-start md:justify-between">
        <div className="pointer-events-auto flex items-center gap-3">
          <LogoMark />
          <div>
            <div className="wordmark text-[1.65rem] sm:text-3xl">ASTO WEB</div>
            <div className="mt-1 flex items-center gap-2 text-[10px] tracking-[0.28em] text-[#e7c56b]/80">
              <span className="live-dot" />
              CALLER WORKSPACE
            </div>
          </div>
        </div>

        <div className="pointer-events-none hidden flex-1 flex-col items-center pt-1 md:flex">
          <div className="text-[10px] tracking-[0.32em] text-[#f0d48a]/75">LIVE COMMAND</div>
          <div className="mt-1 text-sm text-[#fff6dc]/90">₹1,500 starting → ₹2,000 per confirmed deal</div>
        </div>

        <SubmitLink className="pointer-events-auto md:pt-1" />

        <div className="pointer-events-auto flex gap-2 overflow-x-auto pb-1 md:hidden">
          {STEPS.map((item) => (
            <StepButton
              key={item.id}
              step={item}
              compact
              active={selected === item.index}
              hot={hovered === item.index}
              onClick={() => choose(item.index)}
            />
          ))}
        </div>
      </header>

      <nav className="pointer-events-none absolute top-1/2 left-4 z-30 hidden -translate-y-1/2 md:block">
        <div className="pointer-events-auto flex flex-col gap-2">
          {STEPS.map((item) => (
            <StepButton
              key={item.id}
              step={item}
              active={selected === item.index}
              hot={hovered === item.index}
              onClick={() => choose(item.index)}
            />
          ))}
        </div>
      </nav>

      {step && (
        <aside
          role="dialog"
          aria-modal="false"
          aria-labelledby="step-title"
          className="glass-panel panel-in pointer-events-auto absolute inset-x-3 bottom-[7.25rem] z-40 flex max-h-[min(58dvh,640px)] flex-col md:inset-x-auto md:top-24 md:right-5 md:bottom-28 md:w-[400px] md:max-h-none"
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-5">
            <div>
              <div className="text-[10px] tracking-[0.28em] text-[#e7c56b]/75">WORKFLOW {step.id}</div>
              <h2 id="step-title" className="wordmark mt-1 text-[1.7rem] tracking-[0.04em]">
                {step.title}
              </h2>
            </div>
            <button type="button" className="icon-btn" onClick={closePanel} aria-label="Close caller steps">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                <path d="M2 2 L10 10 M10 2 L2 10" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
          </div>

          <div className="mt-4 flex gap-1.5 px-5">
            {STEPS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.title}
                onClick={() => choose(item.index)}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition",
                  item.index === step.index ? "bg-[#f0d48a]" : "bg-[#f0d48a]/25 hover:bg-[#f0d48a]/50",
                )}
              />
            ))}
          </div>

          <div key={step.id} className="content-in panel-scroll min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-3">
            <p className="text-sm leading-relaxed text-[#f6ecd8]/80">{step.summary}</p>
            <div className="script-box mt-4 px-3 py-3">
              <div className="mb-1 text-[10px] tracking-[0.22em] text-[#e7c56b]/70">SAY THIS</div>
              <p className="text-sm leading-relaxed text-[#fff6dc]">{step.script}</p>
              <button
                type="button"
                className="mt-2 text-[11px] tracking-[0.14em] text-[#f0d48a] uppercase"
                onClick={() => copyScript(step.script)}
              >
                {copied ? "Copied" : "Copy opener"}
              </button>
            </div>

            <div className="mt-4 mb-2 flex items-center justify-between text-[10px] tracking-[0.2em] text-[#e7c56b]/70">
              <span>CALLER STEPS</span>
              <span>
                {doneCount}/{step.tips.length} LOCKED
              </span>
            </div>
            <div className="space-y-2">
              {step.tips.map((tip, index) => {
                const key = `${step.index}-${index}`;
                const on = Boolean(checks[key]);
                return (
                  <button key={key} type="button" className="tip-row" onClick={() => toggle(key)}>
                    <span className={cn("check", on && "check-on")}>{on ? "✓" : ""}</span>
                    <span>
                      <span className="block text-sm text-[#fff6dc]">{tip.title}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-[#f6ecd8]/70">{tip.body}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="shrink-0 border-t border-[#e7c56b]/20 px-5 py-4">
            <div className="payout-card grid grid-cols-[1fr_auto_1fr] items-end gap-2 px-3 py-3">
              <div>
                <div className="text-[10px] tracking-[0.18em] text-[#e7c56b]/70">STARTING</div>
                <div className="amount">₹1,500</div>
              </div>
              <div className="pb-1 text-[#e7c56b]">→</div>
              <div className="text-right">
                <div className="text-[10px] tracking-[0.18em] text-[#e7c56b]/70">CONFIRMED</div>
                <div className="amount">₹2,000</div>
              </div>
            </div>
            <p className="mt-2 text-center text-[11px] tracking-wide text-[#f6e3a8]/70">
              per confirmed deal · WhatsApp + requirements locked
            </p>
            <a
              className="mt-3 block text-center text-xs tracking-[0.14em] text-[#f0d48a] uppercase underline-offset-4 hover:underline"
              href={FORM_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Customer Details Submit Here
            </a>
          </div>
        </aside>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        {burst && (
          <div key={burst.id} className="burst-toast hint-chip text-[#fff6dc]">
            ◆ {burst.label}
          </div>
        )}
        <div className="hint-chip max-w-[42rem] text-center leading-relaxed">
          {hovered !== null ? (
            <>
              <span className="text-[#fff6dc]">{STEPS[hovered].id}</span>
              <span> · {STEPS[hovered].title}</span>
              <span className="text-[#f6e3a8]/70"> · {coarse ? "Tap" : "Click"} for caller steps</span>
            </>
          ) : coarse ? (
            "Drag to orbit · Pinch to zoom · Tap a monolith for steps · Every tap sparks gold"
          ) : (
            "Drag to orbit · Scroll to zoom · Click a monolith for steps · Every click sparks gold"
          )}
        </div>
        <div className="flex w-full max-w-3xl items-center justify-between gap-2">
          <div className="hint-chip">
            <span className="mr-2 text-[10px] tracking-[0.18em] text-[#e7c56b]/80">PAYOUT</span>
            ₹1,500 → ₹2,000
          </div>
          <button type="button" className="pointer-events-auto ghost-btn" onClick={() => apiRef.current?.resetView()}>
            Reset view
          </button>
        </div>
      </div>

      {showLoader && !failed && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-1/2 z-20 flex -translate-y-1/2 justify-center transition-opacity duration-700",
            ready && "opacity-0",
          )}
        >
          <div className="hint-chip flex items-center gap-3">
            <span className="loader-mark" />
            Aligning portal
          </div>
        </div>
      )}

      {failed && (
        <div className="absolute inset-0 z-10 overflow-y-auto px-4 pt-36 pb-32">
          <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-3">
            {STEPS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => choose(item.index)}
                className="glass-panel p-5 text-left"
              >
                <div className="wordmark text-3xl">{item.id}</div>
                <div className="mt-2 text-lg text-[#fff6dc]">{item.title}</div>
                <p className="mt-2 text-sm text-[#f6ecd8]/70">{item.summary}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      <span className="sr-only" aria-live="polite">
        {step ? `${step.id} ${step.title}` : "ASTO WEB caller workspace"}
      </span>
    </div>
  );
}
