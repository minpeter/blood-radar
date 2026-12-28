export function Footer() {
  const siteHost =
    typeof window !== "undefined" && window.location.host
      ? window.location.host
      : "blood.minpeter.internal";

  return (
    <footer className="border-t border-white/[0.1] bg-black">
      <div className="mx-auto max-w-[1380px] space-y-8 px-5 py-12 sm:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2.5">
              <img
                src="/assets/brand/blood.svg"
                alt="Blood"
                className="h-6 w-auto opacity-90 select-none"
              />
              <span className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-white/55">
                Index
              </span>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-white/66">
              An independent ecosystem radar at{" "}
              <span className="font-mono-tech text-white/75">{siteHost}</span>{" "}
              indexing the official Blood toolchain, standout community apps,
              LOC telemetry, and builders across GitHub.
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 md:items-end">
            <div className="flex flex-wrap items-center gap-5 text-xs text-white/62">
              <a
                href="https://blood-lang.org"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-white"
              >
                blood-lang.org
              </a>
              <a
                href="https://github.com/anomalyco/blood"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-white"
              >
                anomalyco/blood
              </a>
              <a
                href="https://github.com/anomalyco/blood-watch"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-white"
              >
                Blood Watch
              </a>
              <a
                href="https://anomaly.minpeter.com"
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-white"
              >
                Anomaly Index
              </a>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-white/[0.08] pt-5 text-[11px] leading-relaxed text-white/58 md:flex-row md:items-center md:justify-between">
          <p className="max-w-3xl">
            <span className="font-mono-tech uppercase tracking-[0.08em] text-[#dc1f3a]">
              Unofficial radar
            </span>{" "}
            — <span className="font-mono-tech text-white/66">{siteHost}</span>{" "}
            is an independent community archive inspired by Anomaly Index and is
            not affiliated with or endorsed by Anomaly. Upstream census data
            credited to{" "}
            <span className="font-mono-tech text-white/66">
              anomalyco/blood-watch
            </span>
            ,{" "}
            <span className="font-mono-tech text-white/66">
              ExtraBinoss/awesome-blood
            </span>
            , and{" "}
            <span className="font-mono-tech text-white/66">
              hashgraph-online/awesome-blood
            </span>
            .
          </p>
          <span className="font-mono-tech shrink-0 text-[10px] text-white/58">
            Curated by minpeter
          </span>
        </div>
      </div>
    </footer>
  );
}
