import { useEffect, useState } from "react";

interface BuilderAvatarProps {
  src?: string | null;
  name: string;
  handle?: string;
  className?: string;
  rounded?: "full" | "none";
  loading?: "eager" | "lazy";
  decoding?: "sync" | "async";
  alt?: string;
}

function getInitials(name: string, handle?: string): string {
  const source = (name || handle || "?").replace(/^@/, "").trim();
  const words = source.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || "BL";
}

export function BuilderAvatar({
  src,
  name,
  handle,
  className = "h-6 w-6",
  rounded = "full",
  loading = "lazy",
  decoding = "async",
  alt,
}: BuilderAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const shapeClass = rounded === "full" ? "rounded-full" : "";
  const effectiveSrc =
    src || (handle ? `https://github.com/${encodeURIComponent(handle)}.png?size=96` : null);

  if (!effectiveSrc || failed) {
    return (
      <span
        role="img"
        aria-label={alt ?? name}
        className={`inline-flex shrink-0 items-center justify-center border border-white/[0.18] bg-[#141418] font-mono-tech text-[10px] font-medium uppercase text-white/78 select-none ${shapeClass} ${className}`}
      >
        {getInitials(name, handle)}
      </span>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={alt ?? name}
      loading={loading}
      decoding={decoding}
      onError={() => setFailed(true)}
      className={`shrink-0 bg-[#141418] object-cover ${shapeClass} ${className}`}
    />
  );
}
