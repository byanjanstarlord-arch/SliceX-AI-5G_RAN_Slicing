import React, { useState } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Compass,
  Cpu,
  FileText,
  FlaskConical,
  GitBranch,
  Layers,
  MapPin,
  Menu,
  Moon,
  Radio,
  Sliders,
  Sun,
  X,
} from "lucide-react";

export type NavRoute =
  | "dashboard"
  | "judge"
  | "lab"
  | "configure"
  | "slices"
  | "decisions"
  | "evaluation"
  | "analytics"
  | "artifacts"
  | "system"
  | "learn";

interface NavGroup {
  label: string;
  items: Array<{ id: NavRoute; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [{ id: "dashboard", label: "Operations Dashboard", icon: Activity }],
  },
  {
    label: "City Twin",
    items: [{ id: "judge", label: "Bhubaneswar Judge Mode", icon: MapPin }],
  },
  {
    label: "Cell-Level Lab",
    items: [{ id: "lab", label: "Live Network Lab", icon: Radio }],
  },
  {
    label: "Configure",
    items: [
      { id: "configure", label: "Scenario & Zone Builder", icon: Sliders },
      { id: "slices", label: "Slice Profiles", icon: Layers },
    ],
  },
  {
    label: "AI & Decisions",
    items: [{ id: "decisions", label: "AI Decision Explorer", icon: GitBranch }],
  },
  {
    label: "Evaluation",
    items: [
      { id: "evaluation", label: "Benchmark Centre", icon: FlaskConical },
      { id: "analytics", label: "Network & AI Analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Artifacts",
    items: [{ id: "artifacts", label: "Reports & Run History", icon: FileText }],
  },
  {
    label: "System",
    items: [{ id: "system", label: "Model & System Status", icon: Cpu }],
  },
  {
    label: "Learn / Help",
    items: [{ id: "learn", label: "Boundaries & Judge Guide", icon: BookOpen }],
  },
];

interface AppShellProps {
  route: NavRoute;
  onNavigate: (r: NavRoute) => void;
  apiOnline: boolean;
  wsStatus: string;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  presentationMode?: boolean;
  onExitPresentationMode?: () => void;
  onOpenPublicOverview?: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  apiOnline,
  wsStatus,
  theme,
  onToggleTheme,
  presentationMode = false,
  onExitPresentationMode,
  onOpenPublicOverview,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarBody = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 flex items-center justify-between hairline-b">
        <div className="flex items-center gap-2.5">
          <div
            className="w-7 h-7 rounded-md flex items-center justify-center"
            style={{ backgroundColor: "var(--bg-raised)", border: "1px solid var(--border-strong)" }}
          >
            <Compass size={16} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
          </div>
          <div>
            <div className="text-[15px] font-semibold tracking-tight leading-none">SliceX AI</div>
            <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
              5G RAN Lab · TRL 4
            </div>
          </div>
        </div>
        <button
          type="button"
          className="lg:hidden p-1.5 rounded"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Primary navigation">
        {NAV_GROUPS.map((grp) => (
          <div key={grp.label}>
            <div className="px-2 pb-1.5 text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
              {grp.label}
            </div>
            <div className="space-y-0.5">
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className="w-full h-8.5 px-2.5 rounded-lg flex items-center gap-2.5 text-[13px] transition-colors cursor-pointer text-left"
                    style={{
                      backgroundColor: active ? "var(--bg-raised)" : "transparent",
                      color: active ? "var(--text-primary)" : "var(--text-secondary)",
                      border: active ? "1px solid var(--border-strong)" : "1px solid transparent",
                      fontWeight: active ? 500 : 400,
                    }}
                  >
                    <Icon size={16} strokeWidth={1.5} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 hairline-t text-[11px] space-y-1.5" style={{ color: "var(--text-muted)" }}>
        {onOpenPublicOverview && (
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              setMobileOpen(false);
              onOpenPublicOverview();
            }}
            className="w-full mb-1.5 h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors"
            style={{
              backgroundColor: "var(--bg-raised)",
              border: "1px solid var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            <ArrowLeft size={14} strokeWidth={1.5} style={{ color: "var(--accent)" }} />
            Public Overview
          </a>
        )}
        <div className="flex items-center justify-between">
          <span>Backend API</span>
          <span className="font-mono-num flex items-center gap-1.5" style={{ color: apiOnline ? "var(--ok)" : "var(--fail)" }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: apiOnline ? "var(--ok)" : "var(--fail)" }} />
            {apiOnline ? "Connected" : "Offline copy"}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Lab WebSocket</span>
          <span className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
            {wsStatus}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`min-h-[100dvh] flex ${presentationMode ? "presentation-mode" : ""}`}
      style={{ backgroundColor: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      {/* Desktop sidebar (hidden in Judge Presentation Mode) */}
      {!presentationMode && (
        <aside
          className="hidden lg:block w-[248px] shrink-0 hairline-r sticky top-0 h-[100dvh]"
          style={{ backgroundColor: "var(--bg-deepest)" }}
        >
          {sidebarBody}
        </aside>
      )}

      {/* Mobile sidebar drawer */}
      {!presentationMode && mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] h-full hairline-r" style={{ backgroundColor: "var(--bg-deepest)" }}>
            {sidebarBody}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {!presentationMode ? (
          <header
            className="h-14 px-4 lg:px-6 flex items-center justify-between hairline-b sticky top-0 z-30"
            style={{ backgroundColor: "var(--bg-page)" }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                className="lg:hidden p-1.5 rounded btn-secondary"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
              >
                <Menu size={16} strokeWidth={1.5} />
              </button>
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-medium truncate" style={{ color: "var(--text-secondary)" }}>
                  {NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === route)?.label ?? "SliceX AI"}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate("judge")}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs transition-colors cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                  title="Open Bhubaneswar City Twin Judge Mode"
                >
                  <span style={{ color: "var(--border-strong)" }}>/</span>
                  <span className="hover:underline">Bhubaneswar Judge Mode</span>
                </button>
                {!apiOnline && (
                  <span
                    className="text-xs font-mono-num px-2 py-0.5 rounded"
                    style={{
                      backgroundColor: "rgba(229,72,77,0.14)",
                      color: "#e5484d",
                      border: "1px solid rgba(229,72,77,0.36)",
                    }}
                  >
                    OFFLINE COPY — SAVED SIMULATION OUTPUT
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <a
                href="/docs"
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex items-center px-2.5 py-1 text-xs btn-secondary"
              >
                API Docs
              </a>
              <button
                type="button"
                onClick={onToggleTheme}
                className="p-2 btn-secondary"
                aria-label="Toggle light or dark theme"
                title="Toggle theme"
              >
                {theme === "dark" ? <Sun size={15} strokeWidth={1.5} /> : <Moon size={15} strokeWidth={1.5} />}
              </button>
            </div>
          </header>
        ) : (
          <header
            className="h-12 px-5 flex items-center justify-between hairline-b sticky top-0 z-30"
            style={{ backgroundColor: "var(--bg-deepest)" }}
          >
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold tracking-wide">SLICEX AI — JUDGE PRESENTATION MODE</span>
              <span
                className="font-mono-num text-[11px] px-2 py-0.5 rounded"
                style={{ backgroundColor: "rgba(56,189,248,0.14)", color: "#38bdf8", border: "1px solid rgba(56,189,248,0.3)" }}
              >
                Bhubaneswar City Twin · SIMULATED DATA
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="p-1.5 btn-secondary"
                aria-label="Toggle light or dark theme"
                title="Toggle theme"
              >
                {theme === "dark" ? <Sun size={14} strokeWidth={1.5} /> : <Moon size={14} strokeWidth={1.5} />}
              </button>
              {onExitPresentationMode && (
                <button
                  type="button"
                  onClick={onExitPresentationMode}
                  className="btn-secondary px-3 py-1 text-xs"
                >
                  Exit Presentation Mode
                </button>
              )}
            </div>
          </header>
        )}

        <main
          className={`flex-1 w-full mx-auto ${
            presentationMode ? "px-5 py-4 max-w-[1800px]" : "px-4 py-5 lg:px-7 lg:py-6 max-w-[1540px]"
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
};
