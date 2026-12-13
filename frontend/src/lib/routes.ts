import { NavRoute } from "../components/layout/AppShell";

export type PublicRoute =
  | "/"
  | "/problem"
  | "/solution"
  | "/technology"
  | "/research"
  | "/model-boundaries";

export type AppRouteMatch =
  | { kind: "public"; page: PublicRoute }
  | { kind: "app"; nav: NavRoute; scenarioId?: string };

export const APP_ROUTE_TO_PATH: Record<NavRoute, string> = {
  dashboard: "/app",
  judge: "/app/judge-mode",
  lab: "/app/lab",
  configure: "/app/configure",
  slices: "/app/slices",
  decisions: "/app/decisions",
  evaluation: "/app/evaluation",
  analytics: "/app/analytics",
  artifacts: "/app/artifacts",
  system: "/app/system",
  learn: "/app/learn",
};

const VALID_NAV_ROUTES: NavRoute[] = [
  "dashboard",
  "judge",
  "lab",
  "configure",
  "slices",
  "decisions",
  "evaluation",
  "analytics",
  "artifacts",
  "system",
  "learn",
];

const PUBLIC_PATHS: PublicRoute[] = [
  "/",
  "/problem",
  "/solution",
  "/technology",
  "/research",
  "/model-boundaries",
];

export const ROUTE_META: Record<string, { title: string; description: string }> = {
  "/": {
    title: "SliceX AI — Predictive 5G RAN Slicing & Emergency Connectivity",
    description:
      "AI-powered 5G RAN slicing platform predicting network demand quantiles, optimizing allocations with HiGHS LP, and protecting emergency connectivity.",
  },
  "/problem": {
    title: "The Problem — Shared 5G RAN Contention | SliceX AI",
    description:
      "Why static resource splits waste idle bandwidth and reactive allocation fails one tick too late during urban emergency surges.",
  },
  "/solution": {
    title: "The Solution — Predictive RAN Slicing Pipeline | SliceX AI",
    description:
      "How SliceX AI moves from reactive slicing to Detect, Forecast, Optimise, and Protect across URLLC, eMBB, and mMTC.",
  },
  "/technology": {
    title: "Technology — ML, HiGHS LP & Safety Controller | SliceX AI",
    description:
      "Deep technical architecture: Random Forest event classifier, XGBoost quantile forecaster, 15-variable HiGHS LP, M/M/1 safety floor, and SimPy queues.",
  },
  "/research": {
    title: "Research & Benchmarks — X1–X10 & City Twin | SliceX AI",
    description:
      "Paired-seed evaluation methodology, X1–X10 benchmarks, Bhubaneswar stress sweeps, ablations, confidence intervals, and honest trade-offs.",
  },
  "/model-boundaries": {
    title: "Model Boundaries & O-RAN Roadmap | SliceX AI",
    description:
      "TRL 4 scientific boundaries, explicit simulation assumptions, proposed O-RAN RIC mapping, and validation roadmap to ns-3 5G-LENA.",
  },
  "/app": {
    title: "Operations Workbench | SliceX AI",
    description: "Interactive 5G RAN slicing simulation workbench, digital twin replay, and live telemetry lab.",
  },
  "/app/judge-mode": {
    title: "Bhubaneswar City Twin — Judge Mode | SliceX AI",
    description:
      "Synchronized baseline vs SliceX AI digital twin replay for the Bhubaneswar emergency network simulation.",
  },
  "/app/lab": {
    title: "Cell-Level Network Lab | SliceX AI",
    description: "Real-time lockstep multi-cell WebSocket telemetry simulator with UE mobility and fault injection.",
  },
};

export function resolveLocation(
  pathname: string = window.location.pathname,
  search: string = window.location.search,
  hash: string = window.location.hash
): AppRouteMatch {
  const cleanPath = (pathname.replace(/\/+$/, "") || "/") as string;

  // Support legacy query param ?route=judge
  const params = new URLSearchParams(search);
  const qRoute = params.get("route") as NavRoute | null;
  if (qRoute && VALID_NAV_ROUTES.includes(qRoute)) {
    return { kind: "app", nav: qRoute, scenarioId: params.get("scenario") || undefined };
  }

  // Support legacy hash routes like /#judge, /#lab, /#dashboard
  const cleanHash = hash.replace(/^#\/?/, "").toLowerCase();
  if (cleanHash === "judge-mode") return { kind: "app", nav: "judge" };
  if (cleanHash === "cell-lab") return { kind: "app", nav: "lab" };
  if (cleanHash && VALID_NAV_ROUTES.includes(cleanHash as NavRoute)) {
    return { kind: "app", nav: cleanHash as NavRoute };
  }

  // Public routes
  if (PUBLIC_PATHS.includes(cleanPath as PublicRoute)) {
    return { kind: "public", page: cleanPath as PublicRoute };
  }

  // Application routes (/app and /app/...)
  if (cleanPath === "/app") {
    return { kind: "app", nav: "dashboard" };
  }
  if (cleanPath.startsWith("/app/")) {
    const seg = cleanPath.slice("/app/".length);
    if (seg === "judge-mode" || seg === "judge") return { kind: "app", nav: "judge" };
    if (seg === "lab" || seg === "cell-lab") return { kind: "app", nav: "lab" };
    if (seg === "city-twin/judge-mode") return { kind: "app", nav: "judge" };
    if (VALID_NAV_ROUTES.includes(seg as NavRoute)) {
      return { kind: "app", nav: seg as NavRoute };
    }
    return { kind: "app", nav: "dashboard" };
  }

  return { kind: "public", page: "/" };
}

export function applyRouteDocumentMeta(pathKey: string): void {
  const meta = ROUTE_META[pathKey] || ROUTE_META["/app"];
  document.title = meta.title;
  const descEl = document.querySelector('meta[name="description"]');
  if (descEl) descEl.setAttribute("content", meta.description);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute("content", meta.title);
  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute("content", meta.description);
}
