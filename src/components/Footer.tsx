const LINKS = [
  { href: "https://blood-lang.org", label: "blood-lang.org" },
  { href: "https://github.com/anomalyco/blood", label: "anomalyco/blood" },
  { href: "https://github.com/anomalyco/blood-watch", label: "Blood Watch" },
  { href: "https://anomaly.minpeter.com", label: "Anomaly Index" },
];

export function Footer() {
  const siteHost =
    typeof window !== "undefined" && window.location.host
      ? window.location.host
      : "blood.minpeter.internal";

  return (
    <footer className="border-t border-rule bg-black">
      <div className="axis mx-auto max-w-[1380px] gap-y-8 px-5 pt-10 pb-14 text-[13px] leading-[1.55] text-ink-3 sm:px-8">
        <div className="max-w-[62ch]">
          <img
            src="/assets/brand/blood.svg"
            alt="Blood"
            width={1307}
            height={371}
            className="-ml-[1px] h-9 w-auto select-none"
          />
          <p className="mt-5 text-[15px] text-ink-2">
            An independent ecosystem radar at {siteHost} indexing the official
            Blood toolchain, standout community apps, LOC telemetry, and
            builders across GitHub.
          </p>
          <p className="mt-4">
            <span className="font-medium text-blood-lit">Unofficial radar.</span>{" "}
            {siteHost} is an independent community archive inspired by Anomaly
            Index and is not affiliated with or endorsed by Anomaly. Upstream
            census data credited to anomalyco/blood-watch,
            ExtraBinoss/awesome-blood, and hashgraph-online/awesome-blood.
          </p>
        </div>

        <div className="flex flex-col justify-between gap-6">
          <ul className="border-t border-rule-2">
            {LINKS.map((l) => (
              <li key={l.href} className="border-b border-rule-2">
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center text-ink-2 transition-colors hover:text-ink sm:pointer-fine:min-h-9"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <p>Curated by minpeter</p>
        </div>
      </div>
    </footer>
  );
}
