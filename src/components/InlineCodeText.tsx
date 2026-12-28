import { Fragment } from "react";

interface InlineCodeTextProps {
  text: string;
  className?: string;
}

/**
 * Renders inline `code` backtick segments as subtle monospace pills
 * while keeping surrounding prose untouched.
 */
export function InlineCodeText({ text, className }: InlineCodeTextProps) {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <span className={className}>
      {parts.map((part, idx) => {
        if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
          return (
            <code
              key={idx}
              className="bg-white/[0.1] px-1 py-px font-mono-tech text-[0.92em] text-ink"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </span>
  );
}
