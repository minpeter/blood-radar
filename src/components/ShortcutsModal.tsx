import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "../lib/useFocusTrap";

interface ShortcutsModalProps {
  open: boolean;
  isTopMost?: boolean;
  onClose: () => void;
}

const GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; label: string }>;
}> = [
  {
    title: "Jump to view",
    items: [
      { keys: ["g", "i"], label: "Index" },
      { keys: ["g", "f"], label: "Releases & log" },
      { keys: ["g", "t"], label: "Builders" },
      { keys: ["g", "p"], label: "Ecosystem pulse" },
      { keys: ["g", "s"], label: "The Blood stack" },
      { keys: ["g", "g"], label: "Constellation graph" },
    ],
  },
  {
    title: "Browse & inspect",
    items: [
      { keys: ["j", "k"], label: "Move down / up" },
      { keys: ["↵"], label: "Open selected dossier" },
      { keys: ["/"], label: "Focus page search" },
      { keys: ["←", "→"], label: "Previous / next dossier" },
      { keys: ["Esc"], label: "Close or clear" },
    ],
  },
  {
    title: "Command & facets",
    items: [
      { keys: ["⌘", "K"], label: "Search everything" },
      { keys: ["by:ananjaemin"], label: "Builder" },
      { keys: ["cat:ai"], label: "Category" },
      { keys: ["target:wasm"], label: "Target" },
      { keys: ["is:official", "is:live"], label: "Status" },
      { keys: ["has:demo"], label: "Has a live site" },
      { keys: ["?"], label: "This guide" },
    ],
  },
];

export function ShortcutsModal({
  open,
  isTopMost = true,
  onClose,
}: ShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(dialogRef, open && isTopMost);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !isTopMost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isTopMost, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden border border-rule bg-plate"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-rule py-3 pr-3 pl-5 sm:pl-8">
          <h2 className="blood-heading text-[22px] text-ink">
            Shortcuts &amp; facets
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="flex h-11 w-11 cursor-pointer items-center justify-center text-ink-3 transition-colors hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-x-12 gap-y-8 overflow-y-auto px-5 py-6 sm:px-8 sm:py-7 md:grid-cols-[1fr_1.15fr_1.25fr]">
          {GROUPS.map((group) => (
            <section key={group.title}>
              <h3 className="label pb-2 text-ink-3">{group.title}</h3>
              <dl className="border-t border-rule text-[13px]">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex min-h-10 items-center justify-between gap-4 border-b border-rule-2"
                  >
                    <dt className="text-ink-2">{item.label}</dt>
                    <dd className="font-mono-tech flex shrink-0 gap-2 text-ink">
                      {item.keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        <p className="shrink-0 border-t border-rule px-5 py-3 text-[13px] text-ink-3 sm:px-8">
          Shortcuts are off while you type in a field. Press{" "}
          <kbd className="font-mono-tech">?</kbd> or{" "}
          <kbd className="font-mono-tech">Esc</kbd> to close.
        </p>
      </div>
    </div>
  );
}
