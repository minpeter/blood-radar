import type { RefObject } from "react";
import { Search, X } from "lucide-react";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  clearLabel: string;
  inputRef: RefObject<HTMLInputElement | null>;
  className?: string;
}

export function SearchField({
  value,
  onChange,
  placeholder,
  clearLabel,
  inputRef,
  className = "",
}: SearchFieldProps) {
  return (
    <div
      className={`relative flex items-center border-b border-rule transition-colors focus-within:border-blood-lit lg:-mb-px lg:h-16 lg:not-focus-within:border-transparent ${className}`}
    >
      <Search className="pointer-events-none h-4 w-4 shrink-0 text-ink-3" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder.replace(/\.+$/, "")}
        className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[16px] text-ink focus-visible:outline-none sm:text-[15px]"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center text-ink-3 transition-colors hover:text-ink sm:w-8"
        >
          <X className="h-4 w-4" />
        </button>
      ) : (
        <kbd className="font-mono-tech hidden pr-1 text-xs text-ink-3 sm:inline">
          /
        </kbd>
      )}
    </div>
  );
}
