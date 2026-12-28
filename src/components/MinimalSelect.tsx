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

  const active = options.find((o) => o.value === value) || options[0];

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
    const selectedIdx = Math.max(
      0,
      options.findIndex((o) => o.value === value),
    );
    setFocusIdx(selectedIdx);
    const raf = requestAnimationFrame(() => {
      optionRefs.current[selectedIdx]?.focus({ preventScroll: false });
      optionRefs.current[selectedIdx]?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, options, value]);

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
        className={`inline-flex min-h-[36px] sm:min-h-0 cursor-pointer items-center gap-1.5 py-1.5 sm:py-1 text-[12px] whitespace-nowrap transition-colors ${
          open || value !== options[0]?.value
            ? "text-white"
            : "text-white/66 hover:text-white"
        }`}
      >
        {active?.avatar && (
          <BuilderAvatar
            src={active.avatar}
            name={active.label}
            handle={active.value}
            className="h-4 w-4 grayscale"
          />
        )}
        <span>{active?.label}</span>
        <ChevronDown
          className={`h-3 w-3 text-white/62 transition-transform duration-150 ${
            open ? "rotate-180 text-white/75" : ""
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
          className={`absolute top-full z-50 mt-2 ${menuWidthClass} max-w-[calc(100vw-24px)] max-h-[300px] overflow-y-auto border border-white/[0.14] bg-[#09090b] py-1 shadow-2xl`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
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
                className={`flex w-full cursor-pointer items-center justify-between gap-2.5 px-3 py-2.5 sm:py-2 text-left text-[12px] transition-colors ${
                  isSelected
                    ? "bg-[#dc1f3a]/15 text-white"
                    : isFocused
                      ? "bg-white/[0.06] text-white"
                      : "text-white/66 hover:bg-white/[0.045] hover:text-white"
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
                    <span className="font-mono-tech text-[10px] text-white/58">
                      {opt.meta}
                    </span>
                  )}
                  {isSelected && <Check className="h-3 w-3 text-[#dc1f3a]" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
