import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Flowering cherry branch (public/images/sakura-branch.svg). Decorative: position it with className. */
export function SakuraBranch({ className, flip = false }: { className?: string; flip?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static decorative SVG, no optimisation needed
    <img
      src="/images/sakura-branch.svg"
      alt=""
      aria-hidden
      width={480}
      height={320}
      decoding="async"
      className={cn("pointer-events-none select-none", flip && "-scale-x-100", className)}
    />
  );
}

/**
 * Fixed set of petals (no randomness: server and browser render the same markup).
 * x: start position (%), s: size (px), d: duration (s), delay (s, negative = already falling), drift (px).
 */
const PETALS = [
  { x: 6, s: 12, d: 13, delay: -2, drift: 60 },
  { x: 18, s: 9, d: 16, delay: -9, drift: -40 },
  { x: 29, s: 14, d: 12, delay: -5, drift: 80 },
  { x: 41, s: 10, d: 17, delay: -12, drift: 50 },
  { x: 53, s: 13, d: 14, delay: -1, drift: -60 },
  { x: 64, s: 8, d: 18, delay: -7, drift: 40 },
  { x: 72, s: 12, d: 13, delay: -10, drift: -30 },
  { x: 81, s: 10, d: 15, delay: -4, drift: 70 },
  { x: 89, s: 14, d: 16, delay: -13, drift: -50 },
  { x: 96, s: 9, d: 12, delay: -6, drift: 30 },
];

/** Petals drifting down over a section. Put inside a `relative overflow-hidden` element. */
export function SakuraFall({ className, count = PETALS.length, fall = 760 }: { className?: string; count?: number; fall?: number }) {
  return (
    <div className={cn("sakura-fall", className)} aria-hidden>
      {PETALS.slice(0, count).map((p, i) => (
        <i
          key={i}
          style={
            {
              left: `${p.x}%`,
              "--size": `${p.s}px`,
              "--duration": `${p.d}s`,
              "--delay": `${p.delay}s`,
              "--drift": `${p.drift}px`,
              "--fall": `${fall}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Small five-petal sakura mark, coloured with currentColor. */
export function SakuraIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="-12 -12 24 24" className={cn("size-3.5", className)} aria-hidden fill="currentColor">
      {[0, 72, 144, 216, 288].map((r) => (
        <path key={r} transform={`rotate(${r})`} d="M0-1.6C-3-3.6-4.2-8-2.2-10.8L0-9.3 2.2-10.8C4.2-8 3-3.6 0-1.6Z" />
      ))}
      <circle r="1.7" />
    </svg>
  );
}
