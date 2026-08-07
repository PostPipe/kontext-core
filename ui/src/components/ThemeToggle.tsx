'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  useEffect,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';

// ── Motion presets ──────────────────────────────────────────────────────────
export const SPRING_SWAP = {
  type: 'spring',
  stiffness: 460,
  damping: 30,
  mass: 0.55,
} as const;

// ── Types ───────────────────────────────────────────────────────────────────
export type ThemeVariant = 'rectangle' | 'circle' | 'circle-blur';
export type RectStart =
  | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' | 'bottom-up';

export interface ThemeToggleProps
  extends Omit<ComponentPropsWithoutRef<'button'>, 'children' | 'onClick'> {
  variant?: ThemeVariant;
  start?: RectStart;
}

// ── Animated icon swap ───────────────────────────────────────────────────────
function ActionSwapIcon({ value, children }: { value: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode='wait'>
      <motion.span
        key={value}
        initial={reduce ? { opacity: 1 } : { opacity: 0, scale: 0.75, filter: 'blur(6px)' }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, filter: 'blur(0px)' }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.75, filter: 'blur(6px)' }}
        transition={reduce ? { duration: 0 } : SPRING_SWAP}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

// ── View-transition CSS (injected once) ─────────────────────────────────────
const VT_STYLE_ID = 'kontext-theme-toggle-vt';
const VT_CSS = `
html[data-kvt="rect"]::view-transition-old(root) { animation: none; mix-blend-mode: normal; }
html[data-kvt="rect"]::view-transition-new(root) { mix-blend-mode: normal; animation: kvt-rect-reveal 400ms ease-out; }
html[data-kvt="circle"]::view-transition-old(root),
html[data-kvt="circle-blur"]::view-transition-old(root) { animation: none; mix-blend-mode: normal; }
html[data-kvt="circle"]::view-transition-new(root) { mix-blend-mode: normal; animation: kvt-circle-reveal 700ms cubic-bezier(0.4,0,0.2,1); }
html[data-kvt="circle-blur"]::view-transition-new(root) { mix-blend-mode: normal; animation: kvt-circle-blur-reveal 700ms cubic-bezier(0.4,0,0.2,1); }
@keyframes kvt-rect-reveal {
  from { clip-path: var(--kvt-from, inset(100% 0 0 0)); }
  to   { clip-path: inset(0 0 0 0); }
}
@keyframes kvt-circle-reveal {
  from { clip-path: circle(0% at var(--kvt-origin, 50% 100%)); }
  to   { clip-path: circle(150% at var(--kvt-origin, 50% 100%)); }
}
@keyframes kvt-circle-blur-reveal {
  from { clip-path: circle(0% at var(--kvt-origin, 50% 100%)); filter: blur(8px); }
  to   { clip-path: circle(150% at var(--kvt-origin, 50% 100%)); filter: blur(0); }
}
`;

const RECT_FROM: Record<RectStart, string> = {
  'top-left':     'inset(0 100% 100% 0)',
  'top-right':    'inset(0 0 100% 100%)',
  'bottom-left':  'inset(100% 100% 0 0)',
  'bottom-right': 'inset(100% 0 0 100%)',
  'center':       'inset(50% 50% 50% 50%)',
  'bottom-up':    'inset(100% 0 0 0)',
};
const CIRCLE_ORIGIN: Record<RectStart, string> = {
  'top-left':     '0% 0%',
  'top-right':    '100% 0%',
  'bottom-left':  '0% 100%',
  'bottom-right': '100% 100%',
  'center':       '50% 50%',
  'bottom-up':    '50% 100%',
};

// ── Hook ─────────────────────────────────────────────────────────────────────
export function useThemeToggle({
  variant = 'rectangle',
  start = 'bottom-up',
}: {
  variant?: ThemeVariant;
  start?: RectStart;
} = {}) {
  const { setTheme, resolvedTheme } = useTheme();
  const reduce = useReducedMotion() ?? false;
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (document.getElementById(VT_STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = VT_STYLE_ID;
    el.textContent = VT_CSS;
    document.head.appendChild(el);
  }, []);

  const isDark = mounted && resolvedTheme === 'dark';

  const toggle = () => {
    const next = isDark ? 'light' : 'dark';
    if (reduce || !('startViewTransition' in document)) {
      setTheme(next);
      return;
    }
    const root = document.documentElement;
    if (variant === 'rectangle') {
      root.style.setProperty('--kvt-from', RECT_FROM[start]);
      root.dataset.kvt = 'rect';
    } else {
      root.style.setProperty('--kvt-origin', CIRCLE_ORIGIN[start]);
      root.dataset.kvt = variant;
    }
    const vt = (document as unknown as {
      startViewTransition(cb: () => void): { finished: Promise<void> };
    }).startViewTransition(() => setTheme(next));
    vt.finished.finally(() => { delete root.dataset.kvt; });
  };

  return { isDark, mounted, toggle };
}

// ── Component ─────────────────────────────────────────────────────────────────
export function ThemeToggle({
  variant = 'circle-blur',
  start = 'bottom-up',
  className,
  ...rest
}: ThemeToggleProps) {
  const { isDark, mounted, toggle } = useThemeToggle({ variant, start });

  return (
    <button
      type='button'
      aria-label={mounted && isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={toggle}
      className={`theme-toggle-btn${className ? ' ' + className : ''}`}
      title={mounted && isDark ? 'Light mode' : 'Dark mode'}
      {...rest}
    >
      {mounted ? (
        <ActionSwapIcon value={isDark ? 'dark' : 'light'}>
          {isDark
            ? <Sun size={15} />
            : <Moon size={15} />}
        </ActionSwapIcon>
      ) : (
        <span style={{ width: 15, height: 15 }} aria-hidden='true' />
      )}
    </button>
  );
}
