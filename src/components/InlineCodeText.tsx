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
              className="mx-0.5 border border-white/[0.1] bg-white/[0.06] px-1 py-0.5 font-mono-tech text-[0.9em] text-white/92"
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
