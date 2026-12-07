"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/* ── Content (unchanged: five Learnix checkpoints) ── */

const checkpoints = [
  {
    title: "Guru",
    description:
      "Kelola kelas, bagikan tugas dan kuis, lalu pantau pembelajaran siswa dalam satu tempat.",
  },
  {
    title: "Siswa",
    description:
      "Temukan mata pelajaran, kerjakan tugas dan kuis, kumpulkan pekerjaan, dan lihat hasil belajar.",
  },
  {
    title: "Penilaian",
    description:
      "Pengumpulan, nilai, dan feedback terhubung langsung dengan aktivitas pembelajaran.",
  },
  {
    title: "Kurikulum",
    description:
      "Pantau aktivitas dan hasil akademik tanpa mengubah data pembelajaran.",
  },
  {
    title: "Kepsek",
    description:
      "Dapatkan gambaran menyeluruh tentang perkembangan pembelajaran di sekolah.",
  },
];

const N = checkpoints.length;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/* ── Geometry ──
 * Snake path: CENTER → LEFT → RIGHT → LEFT → RIGHT.
 * x values are fractions of the container width, y values are px in "world"
 * space. The world scrolls under a sticky stage (camera follows progress).
 */

type LayoutKey = "side" | "stack";

const LAYOUTS: Record<
  LayoutKey,
  { xs: number[]; step: number; top: number; cardW: number }
> = {
  // desktop: card sits beside its checkpoint, on the outer side
  side: { xs: [0.5, 0.32, 0.68, 0.32, 0.68], step: 320, top: 220, cardW: 248 },
  // tablet / mobile: narrower zig-zag, card sits below its checkpoint
  stack: { xs: [0.5, 0.3, 0.7, 0.3, 0.7], step: 380, top: 220, cardW: 256 },
};

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

/* ── Component ── */

export function LearnixRailway() {
  const sectionRef = useRef<HTMLElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const moverRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Continuous checkpoint index (0..N-1). Lives in a ref: it changes every
  // scroll frame and is applied straight to the DOM, not through React state.
  const posRef = useRef(0);
  const geoRef = useRef({ ys: [0], h: 800 });

  const [active, setActive] = useState(0); // only changes when the stop changes
  const [viewport, setViewport] = useState({ w: 1000, h: 800 });
  const [layoutKey, setLayoutKey] = useState<LayoutKey>("side");

  const layout = LAYOUTS[layoutKey];
  const worldW = viewport.w;
  const ys = Array.from({ length: N }, (_, i) => layout.top + i * layout.step);
  const worldH = ys[N - 1] + 300;
  const xs = layout.xs.map((f) => f * worldW);
  const cardW = Math.min(layout.cardW, worldW - 8);

  /* Camera + path reveal: direct DOM writes (no React render) */
  const apply = useCallback(() => {
    const { ys: gy, h } = geoRef.current;
    const pos = posRef.current;
    const lo = Math.floor(clamp(pos, 0, N - 1));
    const hi = Math.min(N - 1, lo + 1);
    const camY = gy[lo] + (gy[hi] - gy[lo]) * (pos - lo);
    if (moverRef.current) {
      moverRef.current.style.transform = `translate3d(0, ${h * 0.52 - camY}px, 0)`;
    }
    svgRef.current
      ?.querySelectorAll<SVGPathElement>("[data-seg]")
      .forEach((p) => {
        const i = Number(p.dataset.seg);
        p.setAttribute("stroke-dashoffset", String(1 - clamp(pos - i, 0, 1)));
      });
  }, []);

  // Keep geometry in sync and re-apply after any geometry change.
  useLayoutEffect(() => {
    geoRef.current = { ys, h: viewport.h };
    apply();
  });

  /* Measure container + pick layout */
  useEffect(() => {
    const el = worldRef.current;
    if (!el) return;
    const measure = () => {
      const next = { w: el.clientWidth, h: window.innerHeight };
      setViewport((v) => (v.w === next.w && v.h === next.h ? v : next));
      setLayoutKey(window.innerWidth >= 1024 ? "side" : "stack");
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  /*
   * Scroll progress. Native scrolling is never intercepted: we only read the
   * section's position (passive listener, one update per animation frame).
   */
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const range = rect.height - window.innerHeight;
      if (range <= 0) return;
      const progress = clamp(-rect.top / range, 0, 1);
      posRef.current = progress * (N - 1);
      apply();
      // Re-render React only when the active checkpoint actually changes
      setActive(clamp(Math.round(posRef.current), 0, N - 1));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [apply]);

  /* Click → scroll to that checkpoint's position */
  const goTo = useCallback((i: number) => {
    const el = sectionRef.current;
    if (!el) return;
    const range = el.offsetHeight - window.innerHeight;
    const top =
      el.getBoundingClientRect().top + window.scrollY + range * (i / (N - 1));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: top + 2, behavior: reduce ? "auto" : "smooth" });
  }, []);

  /* Path segments between consecutive checkpoints (reveal is applied via apply()) */
  const segments = Array.from({ length: N - 1 }, (_, i) => {
    const dy = ys[i + 1] - ys[i];
    const d = `M ${xs[i]} ${ys[i]} C ${xs[i]} ${ys[i] + dy * 0.62}, ${
      xs[i + 1]
    } ${ys[i + 1] - dy * 0.62}, ${xs[i + 1]} ${ys[i + 1]}`;
    return { d };
  });
  const travelSeg = active > 0 ? active - 1 : -1;

  return (
    <section
      ref={sectionRef}
      id="roles"
      className="relative h-[420svh] bg-[#0a0e1d]"
    >
      <div className="sticky top-0 h-[100svh] overflow-clip">
        {/* ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(49,85,255,0.16),transparent_62%)]"
        />

        {/* Moving world (transform is written by apply(); constant initial value keeps SSR/hydration stable) */}
        <div
          ref={moverRef}
          className="absolute inset-x-0 top-0 will-change-transform"
          style={{
            transform: `translate3d(0, ${800 * 0.52 - LAYOUTS.side.top}px, 0)`,
          }}
        >
          <div
            ref={worldRef}
            className="relative mx-auto w-full max-w-5xl px-0"
            style={{ height: worldH }}
          >
            <svg
              ref={svgRef}
              aria-hidden="true"
              className="absolute inset-0 overflow-visible"
              width={worldW}
              height={worldH}
              viewBox={`0 0 ${worldW} ${worldH}`}
              fill="none"
              strokeLinecap="round"
            >
              {segments.map((s, i) => {
                const leadsToActive = i === active - 1;
                const passed = i < active - 1;
                return (
                  <g key={i}>
                    {/* inactive path: faint halo + thin core */}
                    <path d={s.d} stroke="rgba(49,85,255,0.10)" strokeWidth={14} />
                    <path d={s.d} stroke="rgba(130,155,255,0.26)" strokeWidth={1.5} />
                    {/* active (revealed) path — glow from stacked low-opacity strokes (no blur filters) */}
                    <g
                      style={{
                        opacity: leadsToActive ? 1 : passed ? 0.55 : 0.9,
                        transition: `opacity 600ms ${EASE}`,
                      }}
                    >
                      <path
                        data-seg={i}
                        d={s.d}
                        pathLength={1}
                        stroke="#3155FF"
                        strokeOpacity={leadsToActive ? 0.16 : 0.09}
                        strokeWidth={26}
                        strokeDasharray="1 1"
                        strokeDashoffset={1}
                        style={{ transition: `stroke-opacity 600ms ${EASE}` }}
                      />
                      <path
                        data-seg={i}
                        d={s.d}
                        pathLength={1}
                        stroke="#3155FF"
                        strokeOpacity={leadsToActive ? 0.32 : 0.18}
                        strokeWidth={14}
                        strokeDasharray="1 1"
                        strokeDashoffset={1}
                        style={{ transition: `stroke-opacity 600ms ${EASE}` }}
                      />
                      <path
                        data-seg={i}
                        d={s.d}
                        pathLength={1}
                        stroke="#6f8cff"
                        strokeOpacity={0.4}
                        strokeWidth={6}
                        strokeDasharray="1 1"
                        strokeDashoffset={1}
                      />
                      <path
                        data-seg={i}
                        d={s.d}
                        pathLength={1}
                        stroke="#e6edff"
                        strokeWidth={1.8}
                        strokeDasharray="1 1"
                        strokeDashoffset={1}
                      />
                    </g>
                    {/* subtle traveling highlight on the path leading to the active stop */}
                    {i === travelSeg && (
                      <>
                        <path
                          d={s.d}
                          pathLength={1}
                          stroke="#9db2ff"
                          strokeOpacity={0.35}
                          strokeWidth={7}
                          strokeDasharray="0.06 0.94"
                          className="rail-anim rail-travel"
                        />
                        <path
                          d={s.d}
                          pathLength={1}
                          stroke="#ffffff"
                          strokeWidth={2.6}
                          strokeDasharray="0.06 0.94"
                          className="rail-anim rail-travel"
                        />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Cards + pointers (always rendered; active one fades in) */}
            {checkpoints.map((cp, i) => {
              const isActive = i === active;
              const x = xs[i];
              const y = ys[i];
              const isSide = layoutKey === "side";
              const dirRight = i % 2 === 0;

              const cardLeft = isSide
                ? clamp(
                    dirRight ? x + 38 : x - 38 - cardW,
                    0,
                    worldW - cardW
                  )
                : clamp(x - cardW / 2, 4, worldW - cardW - 4);

              const offset = isActive ? 0 : 16;
              const cardStyle = isSide
                ? {
                    top: y,
                    transform: `translateY(calc(-50% + ${offset}px)) scale(${
                      isActive ? 1 : 0.97
                    })`,
                  }
                : {
                    top: y + 32,
                    transform: `translateY(${offset}px) scale(${
                      isActive ? 1 : 0.97
                    })`,
                  };

              const pointerStyle = isSide
                ? {
                    left: (dirRight ? x + 30 : x - 30) - 7,
                    top: y - 7,
                    transform: `translateX(${
                      isActive ? 0 : dirRight ? -6 : 6
                    }px) rotate(45deg)`,
                  }
                : {
                    left: x - 7,
                    top: y + 25,
                    transform: `translateY(${offset}px) rotate(45deg)`,
                  };

              const fade = `opacity 600ms ${EASE}, transform 600ms ${EASE}`;

              return (
                <div key={cp.title}>
                  <div
                    id={`railway-card-${i}`}
                    className="pointer-events-none absolute z-10"
                    style={{
                      left: cardLeft,
                      width: cardW,
                      opacity: isActive ? 1 : 0,
                      transition: fade,
                      ...cardStyle,
                    }}
                  >
                    <div className="rounded-2xl bg-[var(--landing-accent)] p-5 text-white shadow-[0_20px_50px_-12px_rgba(49,85,255,0.75)] ring-1 ring-white/20">
                      <p className="font-[family-name:var(--font-landing-display)] text-lg font-bold">
                        {cp.title}
                      </p>
                      <p className="mt-2 text-sm leading-6 text-white/90">
                        {cp.description}
                      </p>
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute z-10 size-3.5 rounded-[3px] bg-[var(--landing-accent)]"
                    style={{
                      opacity: isActive ? 1 : 0,
                      transition: fade,
                      ...pointerStyle,
                    }}
                  />
                </div>
              );
            })}

            {/* Checkpoint dots */}
            {checkpoints.map((cp, i) => {
              const isActive = i === active;
              const reached = i < active;
              return (
                <button
                  key={cp.title}
                  type="button"
                  aria-label={cp.title}
                  aria-current={isActive ? "step" : undefined}
                  aria-describedby={`railway-card-${i}`}
                  onClick={() => goTo(i)}
                  className="group absolute z-20 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full outline-none"
                  style={{ left: xs[i], top: ys[i] }}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="rail-anim rail-pulse absolute size-7 rounded-full bg-[var(--landing-accent)]/50"
                    />
                  )}
                  <span
                    className="relative grid size-7 place-items-center rounded-full border-2 transition-all duration-500 group-focus-visible:ring-4 group-focus-visible:ring-white/40"
                    style={{
                      transform: `scale(${isActive ? 1.2 : 1})`,
                      borderColor: isActive
                        ? "#e6edff"
                        : reached
                          ? "rgba(160,180,255,0.85)"
                          : "rgba(120,145,255,0.4)",
                      background: isActive ? "#3155FF" : "#0a0e1d",
                      boxShadow: isActive
                        ? "0 0 0 5px rgba(49,85,255,0.22), 0 0 26px 6px rgba(49,85,255,0.75)"
                        : reached
                          ? "0 0 14px 1px rgba(49,85,255,0.5)"
                          : "0 0 10px 0 rgba(49,85,255,0.28)",
                    }}
                  >
                    <span
                      className="size-2 rounded-full bg-white transition-opacity duration-500"
                      style={{ opacity: isActive ? 1 : reached ? 0.7 : 0.25 }}
                    />
                  </span>
                  {/* label for non-active checkpoints */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-full mt-1 whitespace-nowrap text-xs font-semibold text-white/55 transition-opacity duration-500"
                    style={{ opacity: isActive ? 0 : 1 }}
                  >
                    {cp.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pinned heading with fade so the path slides beneath it */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-[#0a0e1d] via-[#0a0e1d]/85 to-transparent px-5 pb-12 pt-24 text-center md:pt-28">
          <h2 className="font-[family-name:var(--font-landing-display)] text-3xl font-bold tracking-[-0.03em] text-white md:text-4xl">
            Satu alur. Setiap peran.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-white/60">
            Dari guru hingga kepala sekolah, semua terhubung di Learnix.
          </p>
        </div>
      </div>
    </section>
  );
}
