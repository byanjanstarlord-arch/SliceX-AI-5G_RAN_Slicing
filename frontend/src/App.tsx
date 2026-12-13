import React, { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { AppShell, NavRoute } from "./components/layout/AppShell";
import { PublicLayout } from "./components/public/PublicLayout";
import { useTelemetrySocket } from "./lib/useTelemetrySocket";
import { api } from "./lib/api";
import { usePublicEvidence } from "./lib/publicData";
import {
  APP_ROUTE_TO_PATH,
  AppRouteMatch,
  applyRouteDocumentMeta,
  resolveLocation,
} from "./lib/routes";
import { HomePage } from "./pages/public/HomePage";
import { ProblemPage } from "./pages/public/ProblemPage";
import { SolutionPage } from "./pages/public/SolutionPage";
import { TechnologyPage } from "./pages/public/TechnologyPage";
import { ResearchPage } from "./pages/public/ResearchPage";
import { ModelBoundariesPage } from "./pages/public/ModelBoundariesPage";
import { DashboardPage } from "./pages/DashboardPage";
import { JudgeModePage } from "./pages/JudgeModePage";
import { CellLabPage } from "./pages/CellLabPage";
import { ConfigurePage } from "./pages/ConfigurePage";
import { SliceProfilesPage } from "./pages/SliceProfilesPage";
import { DecisionsPage } from "./pages/DecisionsPage";
import { EvaluationPage } from "./pages/EvaluationPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { ArtifactsPage } from "./pages/ArtifactsPage";
import { SystemPage } from "./pages/SystemPage";
import { LearnPage } from "./pages/LearnPage";

export const App: React.FC = () => {
  const [match, setMatch] = useState<AppRouteMatch>(() => resolveLocation());
  const [judgeScenarioId, setJudgeScenarioId] = useState<string>(() => {
    const initial = resolveLocation();
    return initial.kind === "app" && initial.scenarioId ? initial.scenarioId : "cyclone_day";
  });
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [apiOnline, setApiOnline] = useState(true);
  const [presentationMode, setPresentationMode] = useState(false);

  const isAppMode = match.kind === "app";
  const publicEvidence = usePublicEvidence();
  const { frame, setFrame, status: wsStatus, requestSnapshot } = useTelemetrySocket(isAppMode);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    const pathKey =
      match.kind === "public" ? match.page : APP_ROUTE_TO_PATH[match.nav] || "/app";
    applyRouteDocumentMeta(pathKey);
  }, [match]);

  useEffect(() => {
    const syncFromLocation = () => {
      const next = resolveLocation();
      setMatch(next);
      if (next.kind === "app" && next.scenarioId) {
        setJudgeScenarioId(next.scenarioId);
      }
      if (next.kind !== "app" || next.nav !== "judge") {
        setPresentationMode(false);
      }
    };
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("hashchange", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("hashchange", syncFromLocation);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      api
        .getStatus()
        .then(() => {
          if (!cancelled) setApiOnline(true);
        })
        .catch(() => {
          if (!cancelled) setApiOnline(false);
        });
    };
    check();
    const t = window.setInterval(check, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, []);

  const navigateToPath = useCallback((targetPath: string) => {
    const [rawPath, hashPart] = targetPath.split("#");
    const cleanTarget = rawPath || "/";
    if (window.location.pathname !== cleanTarget || window.location.hash) {
      window.history.pushState({}, "", cleanTarget);
    }
    const next = resolveLocation(cleanTarget, "", "");
    setMatch(next);
    if (next.kind !== "app" || next.nav !== "judge") {
      setPresentationMode(false);
    }
    if (hashPart) {
      window.requestAnimationFrame(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const handleNavigateApp = useCallback((nextRoute: NavRoute, scenarioId?: string) => {
    if (scenarioId) setJudgeScenarioId(scenarioId);
    if (nextRoute !== "judge") setPresentationMode(false);
    const nextPath = APP_ROUTE_TO_PATH[nextRoute] || "/app";
    if (window.location.pathname !== nextPath || window.location.search || window.location.hash) {
      window.history.pushState({}, "", nextPath);
    }
    setMatch({ kind: "app", nav: nextRoute, scenarioId });
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  if (match.kind === "public") {
    return (
      <MotionConfig reducedMotion="user">
        <PublicLayout
          currentRoute={match.page}
          onNavigatePath={navigateToPath}
          theme={theme}
          onToggleTheme={toggleTheme}
        >
          {match.page === "/" && (
            <HomePage evidence={publicEvidence} onNavigatePath={navigateToPath} />
          )}
          {match.page === "/problem" && <ProblemPage onNavigatePath={navigateToPath} />}
          {match.page === "/solution" && <SolutionPage onNavigatePath={navigateToPath} />}
          {match.page === "/technology" && (
            <TechnologyPage evidence={publicEvidence} onNavigatePath={navigateToPath} />
          )}
          {match.page === "/research" && (
            <ResearchPage evidence={publicEvidence} onNavigatePath={navigateToPath} />
          )}
          {match.page === "/model-boundaries" && (
            <ModelBoundariesPage onNavigatePath={navigateToPath} />
          )}
        </PublicLayout>
      </MotionConfig>
    );
  }

  const route = match.nav;

  return (
    <MotionConfig reducedMotion="user">
      <AppShell
        route={route}
        onNavigate={(r) => handleNavigateApp(r)}
        apiOnline={apiOnline}
        wsStatus={wsStatus}
        theme={theme}
        onToggleTheme={toggleTheme}
        presentationMode={presentationMode && route === "judge"}
        onExitPresentationMode={() => setPresentationMode(false)}
        onOpenPublicOverview={() => navigateToPath("/")}
      >
        {route === "dashboard" && <DashboardPage onNavigate={handleNavigateApp} apiOnline={apiOnline} />}
        {route === "judge" && (
          <JudgeModePage
            key={judgeScenarioId}
            initialScenarioId={judgeScenarioId}
            presentationMode={presentationMode}
            onTogglePresentationMode={() => setPresentationMode((p) => !p)}
          />
        )}
        {route === "lab" && (
          <CellLabPage frame={frame} setFrame={setFrame} wsStatus={wsStatus} onRefreshSnapshot={requestSnapshot} />
        )}
        {route === "configure" && <ConfigurePage onNavigate={handleNavigateApp} />}
        {route === "slices" && <SliceProfilesPage />}
        {route === "decisions" && <DecisionsPage />}
        {route === "evaluation" && <EvaluationPage />}
        {route === "analytics" && <AnalyticsPage />}
        {route === "artifacts" && <ArtifactsPage />}
        {route === "system" && <SystemPage />}
        {route === "learn" && <LearnPage />}
      </AppShell>
    </MotionConfig>
  );
};

export default App;
