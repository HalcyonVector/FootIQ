"""
Unattended weekly data refresh: scrapes the current season for every league,
rebuilds the parquet, runs the data health check, and (if anything actually
changed) commits and pushes so a Render auto-deploy picks up fresh data.

Runs as a single in-process script (imports scrape()/main()/check_league_seasons()
directly rather than shelling out to separate python.exe calls) specifically so
the Windows Scheduled Task that launches this via pythonw.exe never has a
console window to suppress in the first place -- there's nothing to open.

Everything is logged to auto_update.log since pythonw.exe has no console to
print to. Check that file, not stdout, if you want to see what happened.

    python scraping/auto_update.py            # normal run
    python scraping/auto_update.py --no-push   # scrape + rebuild only, skip git

See scraping/setup_scheduled_task.py for the Task Scheduler registration
(weekly, catch-up-if-missed, AC-power-only, hidden window).
"""

import argparse
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(REPO_ROOT))

from core.advanced import config
from scraping.build_advanced_metrics import main as rebuild_parquet
from scraping.build_extras import main as rebuild_extras
from scraping.build_overview_data import main as rebuild_overview
from scraping.check_data_health import check_league_seasons
from scraping.data_release import publish as publish_data
from scraping.scrape_whoscored import scrape

LOG_PATH = Path(__file__).parent / "auto_update.log"
# Computed from today's date every time this script runs (see
# core/advanced/config.py's current_season() docstring) -- this used to be
# a hardcoded "2025-26" literal, which is exactly why the weekly job kept
# scraping last season's already-finished data for weeks after 2026-27
# started: a hardcoded season never advances, and a "successful" scrape of
# the wrong season looks identical to a successful scrape of the right one,
# so nothing ever surfaced it as broken.
CURRENT_SEASON = config.current_season()
WORKERS = 2  # matches the value already validated as safe in this session


def log(msg: str) -> None:
    line = f"[{datetime.now().isoformat(timespec='seconds')}] {msg}"
    with LOG_PATH.open("a", encoding="utf-8") as f:
        f.write(line + "\n")
    try:
        print(line, flush=True)  # no-op under pythonw.exe, harmless
    except Exception:
        pass


def git(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["git", *args],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
    )


def deploy_static_front() -> None:
    """Publish site/ to Vercel with the CLI (logged in on this machine). Non-fatal."""
    import shutil

    exe = shutil.which("vercel")
    if not exe:
        log("Vercel CLI not found; deploy the static front end by hand (cd site && vercel deploy --prod --yes)")
        return
    try:
        r = subprocess.run(
            [exe, "deploy", "--prod", "--yes"],
            cwd=REPO_ROOT / "site",
            capture_output=True,
            text=True,
            timeout=600,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
        )
        log(
            "Static front end deployed to Vercel"
            if r.returncode == 0
            else f"!!! Vercel deploy failed: {(r.stderr or r.stdout).strip()[-300:]}"
        )
    except Exception as e:
        log(f"!!! Vercel deploy failed: {e}")


def chart_check_passes() -> bool:
    """Runs deploy/chart_check.py (headless Chrome on its own copy of the app). Exit 2 means it could
    not run at all (Playwright or Chrome missing): logged, but it does not hold the data back."""
    try:
        r = subprocess.run(
            [sys.executable, "-X", "utf8", str(REPO_ROOT / "deploy" / "chart_check.py")],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=1200,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
        )
    except Exception as e:
        log(f"(chart check could not start: {e}; pushing without it)")
        return True
    lines = [ln for ln in (r.stdout or "").splitlines() if "[ok]" not in ln]
    for ln in lines[-40:]:
        log("  chart check: " + ln)
    if r.returncode == 2:
        log("(chart check skipped: it could not run on this machine)")
        return True
    return r.returncode == 0


def start_taskbar_hider() -> None:
    """Windows: keep the scraper's off-screen Chrome windows out of the taskbar, so their buttons
    do not flash while someone is working. The helper exits by itself when this process does."""
    if sys.platform != "win32":
        return
    try:
        subprocess.Popen(
            [sys.executable, str(Path(__file__).parent / "taskbar_hider.py"), "--parent-pid", str(os.getpid())],
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    except Exception as e:
        log(f"(could not start the taskbar hider: {e})")


def compress_match_cache() -> None:
    """Compress this week's new match files (see compress_cache.py), so the raw cache stays small. Non-fatal."""
    try:
        from scraping.compress_cache import compress

        compress(log=log)
    except Exception as e:
        log(f"!!! could not compress the match cache (non-fatal, it only takes more space): {e}")


def run(push: bool = True) -> None:
    log("=== auto_update starting ===")
    start_taskbar_hider()

    try:
        # scrape()/_scrape_one() construct soccerdata.WhoScored(leagues=...)
        # directly, which validates against ITS OWN key format ("ENG-Premier
        # League", not "Premier League") and raises before anything is
        # fetched otherwise -- config.LEAGUE_DIR_MAP.keys() is FootIQ's own
        # display names (used everywhere else in this app), .values() is the
        # soccerdata keys scrape() actually needs. This was passing .keys()
        # here, which means every single (league, season) task has been
        # crashing at the WhoScored() constructor, before fetching a single
        # match, since this script was written -- confirmed by re-running it
        # and watching all 15 leagues fail identically. scrape()'s own
        # per-task error handling swallowed each crash and let the run
        # "complete" and log "No failures", so nothing ever surfaced this:
        # every prior weekly auto-update commit rebuilt from whatever was
        # ALREADY cached (from manual scrapes earlier in development), not
        # from anything that week's run itself fetched.
        leagues = list(config.LEAGUE_DIR_MAP.values())
        log(f"Scraping {len(leagues)} leagues, season {CURRENT_SEASON}, {WORKERS} workers")
        result = scrape(leagues, [CURRENT_SEASON], headless=False, workers=WORKERS)
        log("Scrape done")
        # Loud, not fatal: the other competitions are still worth publishing, but the
        # log must not make this look like a clean run.
        if result and result["schedule_failed"]:
            log(
                f"!!! {len(result['schedule_failed'])} competition(s) could not be updated this week: "
                f"{result['schedule_failed']}"
            )
    except Exception:
        log("!!! scrape failed, aborting this run (last week's data stays in place)")
        import traceback

        log(traceback.format_exc())
        return

    try:
        log("Rebuilding parquet...")
        t0 = time.time()
        rebuild_parquet()
        log(f"Rebuild done in {time.time() - t0:.1f}s")
    except Exception:
        log("!!! rebuild failed, aborting this run (last week's parquet stays in place)")
        import traceback

        log(traceback.format_exc())
        return

    # Player Overview tables (stat line / form / shot map / xG / heatmaps).
    # Independent of the percentile parquet above, so a failure here must not
    # block shipping the main data -- last week's overview just stays in place.
    try:
        log("Rebuilding overview data...")
        t0 = time.time()
        sys.argv = sys.argv[:1]  # build_overview_data parses argv; run it with its defaults
        rebuild_overview()
        log(f"Overview rebuild done in {time.time() - t0:.1f}s")
    except Exception:
        log("!!! overview rebuild failed (non-fatal, continuing with last week's overview)")
        import traceback

        log(traceback.format_exc())

    # Home-page facts, metric reliability and the coverage table (cheap, a few seconds). The
    # app computes the same on demand when the file is absent, so a failure here is not fatal.
    try:
        rebuild_extras()
    except Exception:
        log("!!! extras build failed (non-fatal; the app computes them on demand)")
        import traceback

        log(traceback.format_exc())

    # A flagged health check should never block this week's data from
    # shipping -- it's a signal to look into later, not a reason to hold
    # back real data (same principle Grid Sentinel's workflow uses: a
    # non-critical step's failure must never block the day's actual data).
    try:
        results = check_league_seasons(threshold=0.05)
        flagged = [r for r in results if r["flagged"]]
        if flagged:
            log(f"Health check: {len(flagged)} league-season(s) flagged above 5% unusable:")
            for r in flagged:
                log(f"  - {r['league']} {r['season']}: {r['bad']}/{r['total']} unusable ({r['rate'] * 100:.1f}%)")
        else:
            log("Health check: all league-seasons within acceptable range")
    except Exception:
        log("!!! health check itself failed (non-fatal, continuing)")
        import traceback

        log(traceback.format_exc())

    if not push:
        log("--no-push passed, skipping git commit/push")
        log("=== auto_update complete ===")
        return

    # The parquet is no longer in git (see scraping/data_release.py for why):
    # it's uploaded as a GitHub Release asset FIRST, then only the tiny
    # data/DATA_VERSION pointer is committed -- so a deploy can never see a
    # pointer to an asset that doesn't exist yet. publish() hashes a
    # deterministic zip, so "no new matches" uploads nothing.
    try:
        changed = publish_data()
    except Exception:
        log("!!! data upload failed, NOT pushing (the live site keeps last week's data)")
        import traceback

        log(traceback.format_exc())
        return
    if not changed:
        log("No data changes this run (no new matches since last week) — nothing to publish")
        log("=== auto_update complete ===")
        return

    # The static front end (site/) embeds the search index and home-page facts, so it has to be
    # rebuilt from the new data and committed with the pointer. A failure here is not fatal: the
    # old front end keeps working and only its search index is a week behind.
    static_ok = False
    try:
        from deploy.build_static import main as build_static_site

        build_static_site()
        static_ok = True
    except Exception:
        log("!!! static front end rebuild failed (non-fatal)")
        import traceback

        log(traceback.format_exc())

    # Draw every chart in a headless browser on the new data before anything goes live. A failure
    # holds the push: the Release asset exists, but the live site keeps last week's pointer until
    # someone looks at the log. The pre-push hook would run the same check, so it is told not to.
    if not chart_check_passes():
        log("!!! chart check failed, NOT pushing (the live site keeps last week's data)")
        log("=== auto_update complete (chart check failed) ===")
        return

    log("Data published, committing the version pointer and pushing...")
    git("add", "data/DATA_VERSION")
    if static_ok:
        git("add", "site")
    commit_msg = f"Weekly auto-update: refresh {CURRENT_SEASON} data ({datetime.now():%Y-%m-%d})"
    commit = git("commit", "-m", commit_msg)
    if commit.returncode != 0:
        log(f"!!! commit failed: {commit.stderr.strip()}")
        log("=== auto_update complete (commit failed) ===")
        return
    os.environ["FOOTIQ_CHARTS_CHECKED"] = "1"  # read by .githooks/pre-push
    push_result = git("push", "origin", "main")
    if push_result.returncode != 0:
        log(f"!!! push failed: {push_result.stderr.strip()}")
    else:
        log("Pushed successfully")
        if static_ok:
            # The Vercel project is linked to the repo with Root Directory = site, so the push itself
            # publishes the static front end; deploy_static_front() stays for a machine without that link.
            log("Static front end publishes from the push (Vercel builds site/ on every push to main)")

    log("=== auto_update complete ===")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-push", action="store_true", help="Scrape + rebuild only, skip git commit/push")
    args = parser.parse_args()
    try:
        run(push=not args.no_push)
    finally:
        compress_match_cache()  # last, and after a failed run too: whatever was scraped stays on disk
