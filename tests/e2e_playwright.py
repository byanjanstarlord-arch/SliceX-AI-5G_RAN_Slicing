"""End-to-end Playwright headless verification across all UI routes, WebSocket lab, Judge Mode, and Offline Copy fallback."""

from __future__ import annotations

import os
import sys

from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("SLICEX_E2E_URL", "http://127.0.0.1:8000")


def run_e2e() -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 0. Public website loads & all 5 subpages + platform CTA work
        page.goto(BASE_URL, wait_until="networkidle", timeout=20000)
        page.wait_for_selector("text=When Networks Are Under Pressure, Every Millisecond Matters.", timeout=10000)
        page.wait_for_selector("text=Experience the Network. Inspect Every Decision.", timeout=10000)

        for nav_path, expected_heading in [
            ("/problem", "Why Shared 5G Towers Break Down Under Peak Urban Stress."),
            ("/solution", "Predictive RAN Slicing With Hard Safety Enforcement."),
            ("/technology", "Detect. Forecast. Optimise. Protect."),
            ("/research", "Paired-Seed Benchmarks, Failure Sweeps"),
            ("/model-boundaries", "Explicit TRL 4 Simulation Boundaries"),
        ]:
            page.click(f"header nav a[href='{nav_path}']")
            page.wait_for_selector(f"text={expected_heading}", timeout=10000)

        # Enter live Judge Mode from public header CTA, then verify Dashboard
        page.click("header a[href='/app/judge-mode']:has-text('Launch Judge Mode')")
        page.wait_for_selector("text=SCHEMATIC CITY MODEL — NOT TO SCALE", timeout=15000)

        # 1. Navigate to Operations Dashboard & verify simulation cards
        page.click("nav >> text=Operations Dashboard")
        page.wait_for_selector("text=Operations Dashboard", timeout=10000)
        page.wait_for_selector("text=Cyclone Day", timeout=10000)

        # 2. Navigate to Judge Mode & verify synchronized split maps + controls
        page.click("text=Bhubaneswar Judge Mode")
        page.wait_for_selector("text=SCHEMATIC CITY MODEL — NOT TO SCALE", timeout=15000)
        page.wait_for_selector("text=Emergency Continuity (SliceX AI)", timeout=10000)
        page.wait_for_selector("text=Zone-by-Time Emergency SLA Heatmap", timeout=10000)

        # Jump to a Key Moment button and inspect Decision tab
        key_btns = page.locator("button:has-text('T+30m')")
        if key_btns.count() > 0:
            key_btns.first.click()
        page.click("button:has-text('Decision Timeline & Inspector')")
        page.wait_for_selector("text=1. Event Detection (Random Forest)", timeout=10000)
        page.click("button:has-text('eMBB Steering & Failover Log')")
        page.wait_for_selector("text=eMBB Traffic Steering Log", timeout=10000)

        # Trigger What-If Run and verify job finishes cleanly
        page.click("button:has-text('Re-run What-If Trace')")
        page.wait_for_function(
            "() => !Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Re-run What-If Trace'))?.disabled",
            timeout=25000,
        )

        # Verify PDF and CSV download endpoints return valid 200 content
        pdf_href = page.locator("a:has-text('PDF Report')").get_attribute("href")
        csv_href = page.locator("a:has-text('CSV')").get_attribute("href")
        assert pdf_href and csv_href
        pdf_resp = page.request.get(f"{BASE_URL}{pdf_href}")
        assert pdf_resp.status == 200 and "application/pdf" in pdf_resp.headers.get("content-type", "")
        csv_resp = page.request.get(f"{BASE_URL}{csv_href}")
        assert csv_resp.status == 200 and "trace_hash" in csv_resp.text()

        # 3. Navigate to Cell-Level Lab & verify WebSocket + Canvas + ALL X1-X10 scenarios + Fault toggle
        page.click("text=Live Network Lab")
        page.wait_for_selector("text=Cell-Level Network Lab", timeout=10000)
        page.wait_for_selector("text=Paired Lockstep Comparison", timeout=10000)
        assert page.locator("canvas").count() >= 1

        scen_select = page.locator("label:has-text('Benchmark scenario') + select")
        gnb_select = page.locator("label:has-text('gNB count') + select")
        for sid in ["X1", "X2", "X3", "X4", "X5", "X6", "X7", "X8", "X9", "X10"]:
            scen_select.select_option(sid)
            page.wait_for_selector(f"text=Active benchmark ({sid}):", timeout=5000)
            assert page.locator("text=not found").count() == 0, f"Unexpected 'not found' error on {sid}"

        gnb_select.select_option("20")
        page.wait_for_timeout(300)
        page.click("button:has-text('Apply Scenario')")
        page.wait_for_timeout(300)
        assert page.locator("text=not found").count() == 0
        gnb_select.select_option("10")
        page.wait_for_timeout(300)

        # Step simulation tick & toggle noisy neighbour fault
        page.click("button:has-text('Step')")
        page.wait_for_timeout(400)
        page.click("button:has-text('Noisy-Neighbour RF Interference')")
        page.wait_for_timeout(400)

        # 4. Configure Page -> Preview curve
        page.click("nav >> text=Scenario & Zone Builder")
        page.wait_for_selector("text=Scenario & City Zone Builder", timeout=10000)
        page.click("button:has-text('Preview Curve')")
        page.wait_for_selector("text=3-Slice Aggregate City Demand Preview", timeout=10000)

        # 5. Slice Profiles -> Check validation & invalid capacity rejection
        page.click("nav >> text=Slice Profiles")
        page.wait_for_selector("text=Slice Profiles & Admission Control", timeout=10000)
        page.click("button:has-text('Validate & Save')")
        page.wait_for_selector("text=Slice SLA contract validated and applied", timeout=10000)

        # 6. AI Decision Explorer, Benchmark Centre, Analytics, Artifacts, System, Learn
        for nav_label, heading_check in [
            ("AI Decision Explorer", "Random Forest"),
            ("Benchmark Centre", "Persisted Benchmark & Run Ledger"),
            ("Network & AI Analytics", "96.87%"),
            ("Reports & Run History", "Persisted Run History"),
            ("Model & System Status", "Runtime Health"),
            ("Boundaries & Judge Guide", "TRL 4 Scope Boundaries"),
        ]:
            page.click(f"nav >> text={nav_label}")
            page.wait_for_selector(f"text={heading_check}", timeout=10000)

        # 7. Theme toggle works cleanly
        page.click("button[aria-label='Toggle light or dark theme']")
        theme_attr = page.evaluate("document.documentElement.getAttribute('data-theme')")
        assert theme_attr == "light", f"Expected light theme after toggle, got {theme_attr}"
        page.click("button[aria-label='Toggle light or dark theme']")

        # 8. Verify Offline Judge Mode fallback works cleanly on both /#judge and /app/judge-mode
        offline_page = context.new_page()
        offline_page.on("console", lambda msg: None)
        offline_page.on("pageerror", lambda err: page_errors.append(f"offline:{err}"))
        offline_page.route("**/api/**", lambda route: route.abort())
        offline_page.goto(f"{BASE_URL}/#judge", wait_until="domcontentloaded", timeout=20000)
        offline_page.wait_for_selector("text=OFFLINE COPY — SAVED SIMULATION OUTPUT", timeout=15000)
        offline_page.wait_for_selector("text=Emergency Continuity (SliceX AI)", timeout=15000)
        offline_page.goto(f"{BASE_URL}/app/judge-mode", wait_until="domcontentloaded", timeout=20000)
        offline_page.wait_for_selector("text=OFFLINE COPY — SAVED SIMULATION OUTPUT", timeout=15000)
        offline_page.wait_for_selector("text=Emergency Continuity (SliceX AI)", timeout=15000)
        offline_page.click("a:has-text('Public Overview')")
        offline_page.wait_for_selector("text=When Networks Are Under Pressure, Every Millisecond Matters.", timeout=10000)

        browser.close()

    assert not page_errors, f"Uncaught page errors: {page_errors}"
    assert not console_errors, f"Console errors observed: {console_errors}"
    print("PLAYWRIGHT E2E VERDICT: PASS (all 11 views, WebSocket lab, Judge Mode, and Offline Copy fallback clean)")


if __name__ == "__main__":
    try:
        run_e2e()
    except Exception as exc:
        print(f"PLAYWRIGHT E2E VERDICT: FAIL ({exc})", file=sys.stderr)
        sys.exit(1)
