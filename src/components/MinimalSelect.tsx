import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Check, ChevronDown } from "lucide-react";
import { BuilderAvatar } from "./BuilderAvatar";

export interface SelectOption {
  value: string;
  label: string;
  meta?: string;
  avatar?: string;
}

interface MinimalSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  align?: "left" | "right";
  menuWidthClass?: string;
}

export function MinimalSelect({
  value,
  options,
  onChange,
  ariaLabel,
  align = "right",
  menuWidthClass = "w-56",
}: MinimalSelectProps) {
  const [open, setOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  const [horizontalStyle, setHorizontalStyle] = useState<React.CSSProperties>(
    {},
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  // Facet links may carry any casing (target=wasm), so match without it
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value.toLowerCase() === value.toLowerCase()),
  );
  const active = options[selectedIndex];

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }, []);

  // Clamp dropdown horizontally inside viewport so mobile never clips off left or right edge
  const computePosition = useCallback(() => {
    const root = rootRef.current;
    const menu = menuRef.current;
    if (!root || !menu) return;
    const vw = window.innerWidth;
    const pad = 12;
    const triggerRect = root.getBoundingClientRect();
    const menuWidth = Math.min(menu.offsetWidth || 240, vw - pad * 2);

    const desiredLeft =
      align === "right"
        ? triggerRect.right - menuWidth
        : triggerRect.left;
    const clampedLeft = Math.max(
      pad,
      Math.min(desiredLeft, vw - pad - menuWidth),
    );
    const offsetLeft = Math.round(clampedLeft - triggerRect.left);
    setHorizontalStyle({ left: `${offsetLeft}px`, right: "auto" });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const onResize = () => computePosition();
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = selectedIndex;
    setFocusIdx(selectedIdx);
    const raf = requestAnimationFrame(() => {
      optionRefs.current[selectedIdx]?.focus({ preventScroll: false });
      optionRefs.current[selectedIdx]?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, options, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        closeMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu(true);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusIdx((prev) => {
          const next = options.length ? (prev + 1) % options.length : 0;
          optionRefs.current[next]?.focus();
          optionRefs.current[next]?.scrollIntoView({ block: "nearest" });
          return next;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusIdx((prev) => {
          const next = options.length
            ? (prev - 1 + options.length) % options.length
            : 0;
          optionRefs.current[next]?.focus();
          optionRefs.current[next]?.scrollIntoView({ block: "nearest" });
          return next;
        });
      } else if (e.key === "Home") {
        e.preventDefault();
        setFocusIdx(0);
        optionRefs.current[0]?.focus();
        optionRefs.current[0]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "End") {
        e.preventDefault();
        const last = Math.max(0, options.length - 1);
        setFocusIdx(last);
        optionRefs.current[last]?.focus();
        optionRefs.current[last]?.scrollIntoView({ block: "nearest" });
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, options.length, closeMenu]);

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((o) => !o)}
        data-on={selectedIndex > 0}
        className="ctl"
      >
        {active?.avatar && (
          <BuilderAvatar
            src={active.avatar}
            name={active.label}
            handle={active.value}
            className="h-4 w-4 grayscale"
          />
        )}
        <span className="max-w-[9rem] truncate">{active?.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-ink-3 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          style={horizontalStyle}
          className={`absolute top-full z-50 mt-1 ${menuWidthClass} max-w-[calc(100vw-24px)] max-h-[336px] overflow-y-auto border border-rule bg-plate py-1 shadow-[0_16px_40px_#000]`}
        >
          {options.map((opt, idx) => {
            const isSelected = idx === selectedIndex;
            const isFocused = idx === focusIdx;
            return (
              <button
                key={opt.value}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setFocusIdx(idx)}
                onClick={() => {
                  onChange(opt.value);
                  closeMenu(true);
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-2.5 min-h-11 px-3 text-left text-[13px] transition-colors sm:pointer-fine:min-h-9 ${
                  isSelected
                    ? "bg-blood/20 text-ink"
                    : isFocused
                      ? "bg-white/[0.08] text-ink"
                      : "text-ink-2"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {opt.avatar ? (
                    <BuilderAvatar
                      src={opt.avatar}
                      name={opt.label}
                      handle={opt.value}
                      className="h-4 w-4 grayscale"
                    />
                  ) : null}
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {opt.meta && (
                    <span className="text-xs text-ink-3 tabular-nums">
                      {opt.meta}
                    </span>
                  )}
                  {isSelected && <Check className="h-3.5 w-3.5 text-blood-lit" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
