"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { GURU_HOME, WALI_KELAS_HOME, type Workspace } from "@/lib/navigation";

type Gsap = typeof import("gsap").default;

let gsapPromise: Promise<Gsap> | null = null;

/**
 * GSAP is only needed for the Guru <-> Wali Kelas switch animation, so it is loaded
 * on demand (and warmed up when the switch button is hovered/focused) instead of
 * being part of the root layout bundle for every role.
 */
export function preloadGsap(): Promise<Gsap> {
  if (!gsapPromise) {
    gsapPromise = import("gsap").then((m) => m.default).catch((err) => {
      gsapPromise = null;
      throw err;
    });
  }
  return gsapPromise;
}

/** Learnix blue palette — bottom (1) to top (4). */
export const TRANSITION_COLORS = ["#60A5FA", "#3B82F6", "#2563EB", "#1E3A8A"] as const;

const DOT_SIZE = 14;
const LAYER_DURATION = 0.47;
const LAYER_STAGGER = 0.06;
const LAYER_START = 0.1;
const REVEAL_DURATION = 0.6;
const READY_TIMEOUT_MS = 6000;

type StartArgs = { button: HTMLElement; href: string };

type TransitionContextValue = {
  startWorkspaceSwitch: (args: StartArgs) => void;
  isSwitching: boolean;
  notifyWorkspaceReady: (workspace: Workspace) => void;
};

const noop = () => {};
const TransitionContext = createContext<TransitionContextValue>({
  startWorkspaceSwitch: noop,
  isSwitching: false,
  notifyWorkspaceReady: noop,
});

export function useWorkspaceTransition() {
  return useContext(TransitionContext);
}

/** Destination workspace shells call this on mount so the overlay knows it can reveal. */
export function useWorkspaceReady(workspace: Workspace) {
  const { notifyWorkspaceReady } = useContext(TransitionContext);
  useEffect(() => {
    notifyWorkspaceReady(workspace);
  }, [notifyWorkspaceReady, workspace]);
}

type SwitchSession = {
  id: number;
  gsap: Gsap;
  href: string;
  targetWorkspace: Workspace;
  originX: number;
  originY: number;
  rect: { left: number; top: number; width: number; height: number };
  className: string;
  backgroundColor: string;
  borderRadius: string;
  color: string;
};

function resolveWorkspaceFromHref(href: string): Workspace {
  return href === WALI_KELAS_HOME || href.startsWith(`${WALI_KELAS_HOME}/`)
    ? "wali-kelas"
    : "guru";
}

function sanitizeClassName(className: string) {
  // Drop tokens that would fight GSAP (CSS transitions, sizing constraints, margins) or are interaction-only.
  return className
    .split(/\s+/)
    .filter(
      (t) =>
        t &&
        !t.startsWith("transition") &&
        !t.startsWith("duration") &&
        !t.startsWith("hover:") &&
        !t.startsWith("focus") &&
        !t.startsWith("disabled:") &&
        !t.startsWith("active:") &&
        !t.startsWith("w-") &&
        !t.startsWith("h-") &&
        !t.startsWith("min-w-") &&
        !t.startsWith("min-h-") &&
        !t.startsWith("max-w-") &&
        !t.startsWith("max-h-") &&
        !t.startsWith("mb-")
    )
    .join(" ");
}

type OverlayProps = {
  data: SwitchSession;
  getButtonNodes: () => Node[];
  setOriginHidden: (hidden: boolean) => void;
  navigate: () => void;
  waitForDestination: () => Promise<void>;
  onDone: () => void;
};

function TransitionOverlay({
  data,
  getButtonNodes,
  setOriginHidden,
  navigate,
  waitForDestination,
  onDone,
}: OverlayProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const proxyRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<(SVGCircleElement | null)[]>([]);
  const holeRef = useRef<SVGCircleElement>(null);

  // Keep latest callbacks without retriggering the timeline effect.
  const cbRef = useRef({
    getButtonNodes,
    setOriginHidden,
    navigate,
    waitForDestination,
    onDone,
  });
  useEffect(() => {
    cbRef.current = {
      getButtonNodes,
      setOriginHidden,
      navigate,
      waitForDestination,
      onDone,
    };
  });

  useLayoutEffect(() => {
    const gsap = data.gsap;
    const svg = svgRef.current;
    const proxy = proxyRef.current;
    const hole = holeRef.current;
    const layers = layerRefs.current.filter(Boolean) as SVGCircleElement[];
    if (!svg || !proxy || !hole || layers.length !== 4) return;

    let cancelled = false;

    // Proxy takes over visually from the real button in the same frame.
    const clonedNodes = cbRef.current.getButtonNodes().map((n) => n.cloneNode(true));
    proxy.replaceChildren(...clonedNodes);
    const proxyChildren = Array.from(proxy.children);
    cbRef.current.setOriginHidden(true);

    const vp = svg.getBoundingClientRect();
    const vw = vp.width;
    const vh = vp.height;
    const { originX, originY } = data;
    // Radius so that every viewport corner is covered from the clicked origin.
    const radius = Math.hypot(Math.max(originX, vw - originX), Math.max(originY, vh - originY)) + 4;
    const holeMax = 1.5 * Math.max(vw, vh);

    for (const c of layers) {
      c.setAttribute("cx", String(originX));
      c.setAttribute("cy", String(originY));
      c.setAttribute("r", "0");
    }
    hole.setAttribute("cx", String(vw / 2));
    hole.setAttribute("cy", String(vh / 2));
    hole.setAttribute("r", "0");

    const tl = gsap.timeline({ defaults: { overwrite: "auto" } });

    // B. Button -> circle morph (0.0s – 0.15s)
    tl.to(proxyChildren, { opacity: 0, duration: 0.07, ease: "power1.out" }, 0);
    tl.to(
      proxy,
      {
        left: originX - DOT_SIZE / 2,
        top: originY - DOT_SIZE / 2,
        width: DOT_SIZE,
        height: DOT_SIZE,
        minWidth: 0,
        minHeight: 0,
        padding: 0,
        borderRadius: `${DOT_SIZE / 2}px`,
        backgroundColor: TRANSITION_COLORS[0],
        borderColor: TRANSITION_COLORS[0],
        duration: 0.15,
        ease: "power2.inOut",
      },
      0
    );

    // C. Four staggered solid circles (≈0.1s – 0.75s)
    layers.forEach((c, i) => {
      tl.to(
        c,
        { attr: { r: radius }, duration: LAYER_DURATION, ease: "power4.inOut" },
        LAYER_START + i * LAYER_STAGGER
      );
    });

    // D. Fully covered -> swap workspace behind the overlay, wait for destination mount.
    tl.call(() => {
      tl.pause();
      // Layers 1-3 and the dot are fully hidden beneath layer 4; remove them so the
      // inverted cutout reveals the live workspace, not lower layers.
      gsap.set([layers[0], layers[1], layers[2], proxy], { display: "none" });
      void (async () => {
        try {
          cbRef.current.navigate();
        } catch {
          /* navigation failure: reveal whatever is mounted */
        }
        try {
          await cbRef.current.waitForDestination();
        } catch {
          /* ignore */
        }
        // Let the destination paint beneath the overlay before opening the cutout.
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        if (!cancelled) tl.play();
      })();
    });

    // E. Inverted circular cutout from viewport center (≈0.75s – 1.35s)
    tl.to(hole, {
      attr: { r: holeMax },
      duration: REVEAL_DURATION,
      ease: "power3.inOut",
    });
    tl.call(() => {
      if (!cancelled) cbRef.current.onDone();
    });

    return () => {
      cancelled = true;
      tl.kill();
      proxy.replaceChildren();
      cbRef.current.setOriginHidden(false);
    };
  }, [data]);

  const maskId = `ws-mask-${data.id}`;

  return (
    <div
      aria-hidden="true"
      data-workspace-transition="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483000,
        overflow: "hidden",
        pointerEvents: "auto",
        touchAction: "none",
      }}
    >
      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        style={{ position: "absolute", inset: 0, display: "block" }}
      >
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            <circle ref={holeRef} cx="0" cy="0" r="0" fill="black" />
          </mask>
        </defs>
        {TRANSITION_COLORS.map((color, i) => (
          <circle
            key={color}
            ref={(el) => {
              layerRefs.current[i] = el;
            }}
            cx="0"
            cy="0"
            r="0"
            fill={color}
            mask={i === 3 ? `url(#${maskId})` : undefined}
          />
        ))}
      </svg>
      <div
        ref={proxyRef}
        className={sanitizeClassName(data.className)}
        style={{
          position: "fixed",
          left: data.rect.left,
          top: data.rect.top,
          width: data.rect.width,
          height: data.rect.height,
          minWidth: 0,
          minHeight: 0,
          margin: 0,
          overflow: "hidden",
          pointerEvents: "none",
          boxSizing: "border-box",
          backgroundColor: data.backgroundColor,
          borderRadius: data.borderRadius,
          color: data.color,
        }}
      />
    </div>
  );
}

export function WorkspaceTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<SwitchSession | null>(null);
  const runningRef = useRef(false);
  const awaitingWorkspaceRef = useRef<Workspace | null>(null);
  const waiterRef = useRef<(() => void) | null>(null);
  const originButtonRef = useRef<HTMLElement | null>(null);
  const clonedNodesRef = useRef<Node[]>([]);

  const getButtonNodes = useCallback(() => clonedNodesRef.current, []);

  const setOriginHidden = useCallback((hidden: boolean) => {
    const btn = originButtonRef.current;
    if (btn && btn.isConnected) {
      btn.style.visibility = hidden ? "hidden" : "";
    }
  }, []);

  const notifyWorkspaceReady = useCallback((workspace: Workspace) => {
    if (awaitingWorkspaceRef.current === workspace && waiterRef.current) {
      waiterRef.current();
    }
  }, []);

  const waitForDestination = useCallback(
    () =>
      new Promise<void>((resolve) => {
        let settled = false;
        const finishWait = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          awaitingWorkspaceRef.current = null;
          waiterRef.current = null;
          resolve();
        };
        const timer = setTimeout(finishWait, READY_TIMEOUT_MS);
        waiterRef.current = finishWait;
      }),
    []
  );

  const finish = useCallback(() => {
    setOriginHidden(false);
    originButtonRef.current = null;
    clonedNodesRef.current = [];
    awaitingWorkspaceRef.current = null;
    waiterRef.current = null;
    runningRef.current = false;
    setSession(null);
  }, [setOriginHidden]);

  const startWorkspaceSwitch = useCallback(
    ({ button, href }: StartArgs) => {
      if (runningRef.current) return;
      runningRef.current = true;

      const targetWorkspace = resolveWorkspaceFromHref(href);

      const reduce =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        awaitingWorkspaceRef.current = targetWorkspace;
        const fallbackTimer = window.setTimeout(() => {
          awaitingWorkspaceRef.current = null;
          waiterRef.current = null;
          runningRef.current = false;
        }, 600);
        waiterRef.current = () => {
          window.clearTimeout(fallbackTimer);
          awaitingWorkspaceRef.current = null;
          waiterRef.current = null;
          runningRef.current = false;
        };
        router.push(href);
        return;
      }

      try {
        const rect = button.getBoundingClientRect();
        const cs = window.getComputedStyle(button);
        originButtonRef.current = button;
        clonedNodesRef.current = Array.from(button.childNodes).map((n) => n.cloneNode(true));
        router.prefetch(href);
        const snapshot = {
          id: Date.now(),
          href,
          targetWorkspace,
          originX: rect.left + rect.width / 2,
          originY: rect.top + rect.height / 2,
          rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
          className: button.className,
          backgroundColor: cs.backgroundColor,
          borderRadius: cs.borderRadius,
          color: cs.color,
        };
        // Button geometry/styles are captured synchronously above; the overlay mounts
        // as soon as GSAP is available (already cached when the button was hovered).
        preloadGsap()
          .then((gsap) => setSession({ ...snapshot, gsap }))
          .catch(() => {
            originButtonRef.current = null;
            clonedNodesRef.current = [];
            runningRef.current = false;
            router.push(href);
          });
      } catch {
        originButtonRef.current = null;
        clonedNodesRef.current = [];
        runningRef.current = false;
        router.push(href);
      }
    },
    [router]
  );

  // Block keyboard interaction with the covered app while animating.
  useEffect(() => {
    if (!session) return;
    const block = (e: KeyboardEvent) => {
      if (["Tab", "Enter", " ", "Spacebar"].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, [session]);

  const navigate = useCallback(() => {
    if (!session) return;
    awaitingWorkspaceRef.current = session.targetWorkspace;
    router.push(session.href);

    // If switching to Wali Kelas, verify backend eligibility in parallel so a revoked
    // assignment (which server-redirects back to /guru) resolves immediately instead
    // of waiting for the full fallback timeout.
    if (session.targetWorkspace === "wali-kelas") {
      void fetch("/api/guru/wali-kelas/me", { cache: "no-store" })
        .then((res) => {
          if (!res.ok) {
            router.replace(GURU_HOME);
            router.refresh();
            if (waiterRef.current) waiterRef.current();
          }
        })
        .catch(() => {
          /* let waitForDestination handle normal ready or timeout */
        });
    }
  }, [router, session]);

  const value = useMemo(
    () => ({ startWorkspaceSwitch, isSwitching: session !== null, notifyWorkspaceReady }),
    [startWorkspaceSwitch, session, notifyWorkspaceReady]
  );

  return (
    <TransitionContext.Provider value={value}>
      {children}
      {session ? (
        <TransitionOverlay
          key={session.id}
          data={session}
          getButtonNodes={getButtonNodes}
          setOriginHidden={setOriginHidden}
          navigate={navigate}
          waitForDestination={waitForDestination}
          onDone={finish}
        />
      ) : null}
    </TransitionContext.Provider>
  );
}
