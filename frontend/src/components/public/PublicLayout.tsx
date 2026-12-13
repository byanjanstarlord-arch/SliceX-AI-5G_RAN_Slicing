import React, { useEffect, useState } from "react";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import { PublicRoute } from "../../lib/routes";

interface PublicLayoutProps {
  currentRoute: PublicRoute;
  onNavigatePath: (path: string) => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  children: React.ReactNode;
}

const PUBLIC_NAV: Array<{ path: PublicRoute; label: string }> = [
  { path: "/problem", label: "Problem" },
  { path: "/solution", label: "Solution" },
  { path: "/technology", label: "Technology" },
  { path: "/research", label: "Research" },
  { path: "/model-boundaries", label: "Boundaries" },
];

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  currentRoute,
  onNavigatePath,
  theme,
  onToggleTheme,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        const doc = document.documentElement;
        const max = Math.max(1, doc.scrollHeight - window.innerHeight);
        setScrollProgress(Math.min(1, Math.max(0, window.scrollY / max)));
        raf = 0;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [currentRoute]);

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setMobileOpen(false);
    onNavigatePath(path);
  };

  return (
    <div
      className="min-h-[100dvh] flex flex-col"
      style={{ backgroundColor: "var(--bg-page)", color: "var(--text-primary)" }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg btn-primary text-xs"
      >
        Skip to content
      </a>

      {/* Sticky Top Header */}
      <header
        className="sticky top-0 z-40 hairline-b backdrop-blur-md"
        style={{ backgroundColor: "color-mix(in srgb, var(--bg-page) 84%, transparent)" }}
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Flat Architectural Brand Mark + Wordmark */}
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, "/")}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true">
              <line x1="5" y1="14" x2="13" y2="14" stroke="var(--text-primary)" strokeWidth="2" strokeLinecap="round" />
              <path d="M13 14 L22 7" stroke="#e5484d" strokeWidth="1.75" strokeLinecap="round" />
              <path d="M13 14 L22 14" stroke="#3b82f6" strokeWidth="1.75" strokeLinecap="round" />
              <path d="M13 14 L22 21" stroke="#22c55e" strokeWidth="1.75" strokeLinecap="round" />
              <circle cx="13" cy="14" r="2.2" fill="var(--text-primary)" />
            </svg>
            <span className="font-display text-[17px] font-medium tracking-tight">SliceX AI</span>
          </a>

          {/* Primary Navigation Links */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Public navigation">
            {PUBLIC_NAV.map((item) => {
              const active = currentRoute === item.path;
              return (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => handleLinkClick(e, item.path)}
                  className="px-3 py-1.5 rounded-lg text-[14px] transition-colors cursor-pointer"
                  style={{
                    color: active ? "var(--text-primary)" : "var(--text-secondary)",
                    backgroundColor: active ? "var(--bg-raised)" : "transparent",
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2.5">
            <a
              href="/app"
              onClick={(e) => handleLinkClick(e, "/app")}
              className="hidden lg:inline-flex items-center px-3 py-1.5 text-[14px] transition-colors cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              Workbench
            </a>
            <a
              href="/app/judge-mode"
              onClick={(e) => handleLinkClick(e, "/app/judge-mode")}
              className="btn-primary px-3.5 h-9 text-[13px] inline-flex items-center gap-1.5 shrink-0"
            >
              <span>Launch Judge Mode</span>
              <ArrowUpRight size={15} strokeWidth={1.5} />
            </a>
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer"
              style={{
                backgroundColor: "transparent",
                border: "1px solid var(--border-hairline)",
                color: "var(--text-secondary)",
              }}
              aria-label="Toggle light or dark theme"
              title="Toggle theme"
            >
              {theme === "dark" ? <Sun size={16} strokeWidth={1.5} /> : <Moon size={16} strokeWidth={1.5} />}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              className="md:hidden w-9 h-9 inline-flex items-center justify-center btn-secondary"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
            >
              {mobileOpen ? <X size={16} strokeWidth={1.5} /> : <Menu size={16} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {/* Hairline Scroll Progress Bar */}
        <div
          aria-hidden="true"
          className="h-[2px] w-full origin-left"
          style={{
            backgroundColor: "var(--accent)",
            transform: `scaleX(${scrollProgress})`,
            opacity: scrollProgress > 0.01 ? 0.85 : 0,
            transition: "opacity 160ms var(--ease-instrument)",
          }}
        />
      </header>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-x-0 top-16 z-30 hairline-b p-4 space-y-2"
          style={{ backgroundColor: "var(--bg-deepest)" }}
        >
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, "/")}
              className="px-3 py-2.5 rounded-lg text-sm"
              style={{
                backgroundColor: currentRoute === "/" ? "var(--bg-raised)" : "transparent",
                color: "var(--text-primary)",
              }}
            >
              Overview
            </a>
            {PUBLIC_NAV.map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => handleLinkClick(e, item.path)}
                className="px-3 py-2.5 rounded-lg text-sm"
                style={{
                  backgroundColor: currentRoute === item.path ? "var(--bg-raised)" : "transparent",
                  color: currentRoute === item.path ? "var(--text-primary)" : "var(--text-secondary)",
                }}
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2 mt-1 hairline-t flex flex-col gap-2">
              <a
                href="/app"
                onClick={(e) => handleLinkClick(e, "/app")}
                className="btn-secondary px-3 py-2.5 text-xs text-center"
              >
                Open Operations Workbench (/app)
              </a>
              <a
                href="/app/lab"
                onClick={(e) => handleLinkClick(e, "/app/lab")}
                className="btn-secondary px-3 py-2.5 text-xs text-center"
              >
                Open Cell-Level Lab (/app/lab)
              </a>
            </div>
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Footer */}
      <footer
        className="hairline-t mt-20"
        style={{ backgroundColor: "var(--bg-deepest)" }}
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-12 gap-8 text-[13px]">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-3">
              <span className="font-display text-base font-medium">SliceX AI</span>
              <span className="font-mono-num text-xs" style={{ color: "var(--text-muted)" }}>
                TRL 4 research prototype
              </span>
            </div>
            <p className="leading-relaxed max-w-md" style={{ color: "var(--text-secondary)" }}>
              Software discrete-event 5G RAN slicing simulation and research workbench comparing Static, Reactive Dynamic, and predictive AI allocation across the schematic Bhubaneswar City Twin and Cell-Level Lab. All telemetry and benchmark figures originate from software simulation runs, not physical operator deployments.
            </p>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Credits: Original SliceSim baseline by Abdurrahman Dilmac &amp; Muhammed Emin Gure (Bogazici University, 2019; advised by Prof. Tuna Tugcu); earlier study by Prateek Patil, Adnan Ladji, Yash Mahale &amp; Suraj Baddi (KLE Tech, 2021–22); SliceX AI engine, City Twin, ML/LP/Safety &amp; benchmarks by Team SliceNet.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2">
            <div className="font-medium" style={{ color: "var(--text-primary)" }}>
              Research Documentation
            </div>
            <ul className="space-y-1.5" style={{ color: "var(--text-secondary)" }}>
              <li><a href="/" onClick={(e) => handleLinkClick(e, "/")} className="hover:underline">Overview</a></li>
              <li><a href="/problem" onClick={(e) => handleLinkClick(e, "/problem")} className="hover:underline">The Problem</a></li>
              <li><a href="/solution" onClick={(e) => handleLinkClick(e, "/solution")} className="hover:underline">Solution &amp; Slicing</a></li>
              <li><a href="/technology" onClick={(e) => handleLinkClick(e, "/technology")} className="hover:underline">AI &amp; LP Technology</a></li>
              <li><a href="/research" onClick={(e) => handleLinkClick(e, "/research")} className="hover:underline">Benchmarks &amp; Evidence</a></li>
              <li><a href="/model-boundaries" onClick={(e) => handleLinkClick(e, "/model-boundaries")} className="hover:underline">Model Boundaries &amp; O-RAN</a></li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2">
            <div className="font-medium" style={{ color: "var(--text-primary)" }}>
              Interactive Simulation Platform
            </div>
            <ul className="space-y-1.5" style={{ color: "var(--text-secondary)" }}>
              <li>
                <a href="/app/judge-mode" onClick={(e) => handleLinkClick(e, "/app/judge-mode")} className="hover:underline font-medium" style={{ color: "var(--accent)" }}>
                  Bhubaneswar City Twin — Judge Mode
                </a>
              </li>
              <li>
                <a href="/app/lab" onClick={(e) => handleLinkClick(e, "/app/lab")} className="hover:underline">
                  Cell-Level Live Network Lab
                </a>
              </li>
              <li>
                <a href="/app/decisions" onClick={(e) => handleLinkClick(e, "/app/decisions")} className="hover:underline">
                  AI Decision Explorer
                </a>
              </li>
              <li>
                <a href="/app/evaluation" onClick={(e) => handleLinkClick(e, "/app/evaluation")} className="hover:underline">
                  Benchmark &amp; Ablation Centre
                </a>
              </li>
              <li>
                <a href="/app" onClick={(e) => handleLinkClick(e, "/app")} className="hover:underline">
                  Operations Dashboard
                </a>
              </li>
              <li>
                <a href="/docs" target="_blank" rel="noreferrer" className="hover:underline">
                  FastAPI Swagger Specification (/docs)
                </a>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
};
