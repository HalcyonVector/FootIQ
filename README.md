# FootIQ: What Football Event Data Says About a Player

How good is a player at the things that do not show up in a box score? FootIQ answers that from the match events themselves: every pass, carry, duel, tackle and shot in 15 competitions, with pitch coordinates, parsed into 131 metrics per player-season and ranked as percentiles against players in the same position group, with each value adjusted for the minutes behind it so a short spell cannot top a scale. Search a player and read their passing, carrying, shooting, aerial, defending, half-space, tempo and decision-making profiles, see which teammates they link up with, compare up to four players, find a statistical twin, or rank everyone in the dataset on a single metric.

Built with Python, pandas, pyarrow and Flask on parsed WhoScored/Opta match-event data, with client-side SVG charts and no front-end build step.

> **What it's for:** judging a player by what they actually do on the ball and against it, and knowing how much to trust each number, rather than reading a goals-and-assists line.

**Live demo: [footiq-app.vercel.app](https://footiq-app.vercel.app)** (pages, player search and the home page load at once; player statistics come from a data server that sleeps when idle, so the first statistics after a quiet spell can take about 30 seconds)

![Landing page: every goal of the 2026-27 Premier League season so far as a ball on the pitch, lying where it was struck](docs/screenshots/overview.png)

![Player profile: season overview, strengths by percentile and a match-by-match form chart for Bruno Fernandes, 2025-26](docs/screenshots/player-profile.png)

---

## Disclaimer

**FootIQ is a personal, educational project and is not affiliated with WhoScored, Opta or any club or league.** The match events come from WhoScored's public match pages, which carry Opta data, and are used here for analysis only. The raw events are not redistributed in this repository. The expected-goals figures come from a small model fitted on this dataset's own shots, so treat them as informed estimates, not as Opta's xG. See Honest Limitations for what the numbers can and cannot support.

---

## Findings

What the data showed, and the problems found while building it:

- **Volume metrics repeat from year to year; success rates barely do.** Correlating each metric across consecutive finished seasons (2023-24 to 2024-25 and 2024-25 to 2025-26, pooled), for players with at least 900 minutes in both: pass accuracy r = 0.84, open-play xG per 90 r = 0.84, progressive passes per 90 r = 0.81, progressive carries per 90 r = 0.79. Success rates are far less stable: xG per shot r = 0.63, aerial win rate in the box r = 0.47, take-on success r = 0.37 and tackle success r = 0.09. A tackle success percentile is therefore mostly noise on a single season. Of the 127 metrics measured this way, 70 are rated high (r of 0.70 or more), 33 medium and 24 low. That is why rate metrics carry minimum-attempt gates, why the player page flags low-reliability metrics as "noisy", and why it shows an "Early season" chip while a competition is still being played.
- **Most of a pass's release time went unmeasured.** The feed records no reception, and timing a pass from the passer's own previous action timed only 36 to 46% of a regular's passes and mostly measured the gap between two of their actions (median 5.0 s for regulars). Working back to when the passer got the ball (a teammate's pass plus its travel time, or their own recovery) times 99% of open-play passes: the median for regulars is now 1.2 s and 37% of passes are one-touch (10.6% before). Tempo-Setter, filled for 0.1% of regulars, is now filled for 92%, and set-piece aerial win rate, empty for everyone because the set-piece tag sits on the delivery rather than the header, is filled for 76% (median 48.7%).
- **A 46-minute cameo topped four scales before percentiles accounted for minutes.** Shea Lacey (Manchester United, 2025-26, three substitute appearances) ranked 100 on shots, carries, median release time and one-touch tempo, and all four were listed as strengths. With release times measured from when the passer got the ball and percentiles adjusted for minutes, release time falls to 31 and one-touch tempo to 41, and nothing qualifies as a strength because no stat is yet more signal than noise at 46 minutes. For regulars (900+ minutes) reliable stats move by a point or two; stats that barely repeat between seasons move more (one midfielder's tackle success went from 23 to 16).
- **Rare events tie at zero, and the tie rule decides the percentile.** In 2025-26, 49% of the midfielders' cohort (2,244 players, wing-backs included) committed no fouls in their own box. Ranking by "share of players below" and flipping for lower-is-better metrics gave every one of them a percentile of 100, so a wing-back with 256 minutes showed "Fouls in box" as their top strength. Counting ties as half below and half above puts a zero at 76, below the 85 a strength needs.
- **Leagues differ in how midfielders move the ball.** Among midfielders with 900+ minutes across 2023-24 to 2025-26, the median progressive passes per 90 is highest in Ligue 1 (4.74) and lowest in Serie A (4.07), with La Liga at 4.46 and the Bundesliga and Premier League both at 4.22. Progressive carries per 90 tell a different story: the Premier League is highest at 0.40 and the Bundesliga lowest at 0.29. Percentiles are computed within a position group, not within a league, so cross-league comparison stays available but should be read with this in mind.
- **Minimum-sample gates hid a regular starter's profile early in a season.** A fixed "at least 10 aerial duels" gate is sensible over 38 games and wrong after 9. Bruno Fernandes had played over 700 minutes in 2026-27 and still showed dashes for open-play aerial win rate. The gates now scale with the share of the season played (never below 3 attempts), the percentile cohort's minutes floor relaxes from 450 to a minimum of 270, and the open-play aerial win rate now reads 25.0% (16th percentile). Finished seasons keep the full gates and are unchanged.
- **The weekly update ran for weeks without fetching anything.** The scheduler passed display names where the scraper needed the source's own league keys, every task crashed before its first request, and the error handling swallowed each crash and logged "No failures". Every weekly rebuild was quietly re-reading the cache from earlier manual scrapes. Fixed, and the scrape now reports any competition whose schedule could not be fetched instead of looking clean.
- **A health check reported 60 to 79% of current-season matches as unusable.** The cache holds a placeholder for every scheduled fixture, so a season a quarter played looked three quarters broken. Unplayed fixtures are now counted separately, which leaves the real gaps visible: finished seasons such as the Belgian Pro League 2025-26 (about 23% of matches without event data) and Scottish Premiership 2025-26 (about 13%).
- **A half-played Champions League was listed as finished, with nobody ranked.** Season progress was only measured for round-robin leagues, and every cup was treated as 100% done. The 2026-27 Champions League and Europa League were 72 matches into a 189-match edition, so the full 450-minute floor applied and not one player cleared it. Progress for those two cups is now matches played against a full edition (38% at the time), which brings 248 and 222 players into the rankings.
- **A competition with no data at all was found by hand, then made a check.** Europa Conference League returned null event data for all 447 matches, a gap on the source's side, so it is excluded and the health check now looks for the same symptom after every scrape.

---

## Features

### Player Page

- Before a search, the page leads with the data: live counts (competitions, seasons, matches, players, metrics), a Breakout players row (the eight biggest rating rises from last season to this one, two per position, same league in both seasons, 900+ league minutes in each, with the rating category that rose most), the players you opened recently (kept only in your browser), competition tiles that open that competition's current table, example links into each tab, and a short note on how the numbers are built.
- Search across 15 competitions; every metric is a percentile against same-position players in the same season, ranked on minutes-adjusted values (see Data Source). The season pickers open on the newest season that is mostly played (2025-26 at the moment), and seasons still in progress are marked as such. The landing page moves on sooner: once a third of a competition's season is played it shows that season's goals, top scorers and clubs, labelled "so far" with the date of the last match counted.
- 12 Advanced Metrics tabs: Passing, Shooting and Footedness, Carrying, Half-Spaces, Tempo Control, Decision Making, Final Third, Aerial Duels, Defending, Hold-Up Play, Post-Recovery and Link-Up. Goalkeepers get a Goalkeeping tab instead.
- A "Profile at a glance" radar of the player's average percentile in every category, above the tabs.
- A switch for who the percentiles are ranked against: every competition that season (the default), the Top 5 leagues together (Premier League, La Liga, Serie A, Bundesliga, Ligue 1; offered to players in those leagues), or only the player's own competition. The bars, radar, strengths, composite rating and per-tab charts all follow it.
- A season switcher for every competition and season a player appears in, and shareable URLs (`/player?player_id=&league=&season=`, plus `&tab=` to open a tab).
- A position-weighted Composite Rating that combines every category with a power mean, so a player's strongest categories are rewarded rather than diluted by ones that were never their job.
- Final Third scored two ways: Completeness (a geometric-mean floor across four pillars) and Impact (per-touch value from the two strongest pillars).
- Sample warnings: a "Missing matches" chip when more than 5% of a competition-season's matches have no event data at the source, a "Limited sample" badge under 450 minutes and a third of the team's minutes, an "Early season" chip while the competition is in progress, and a "noisy" flag on metrics that repeat only weakly from one season to the next (hover any metric for its season-to-season correlation).

### Season Overview

- Stat line (appearances, goals, assists, xG, xA, average rating, cards), strengths and areas to improve generated from the percentiles, using only stats that are at least half signal at the player's minutes (headed "early" when the sample is limited, and replaced by a short note when nothing qualifies), and a per-match form chart.
- A shot map sized by xG with a goal-placement view, touch and defensive-action heatmaps, and a pass map for chances created, progressive passes, passes into the box and incomplete passes.
- A career table across every season in the dataset.

### Combination Play

- A player's ten most-found teammates, and for a chosen teammate a pitch chart of exactly what happens after they receive a pass.

### Compare

- Two to four players side by side, any competition and season: stat line with the best value highlighted, shot maps, heatmaps, a full per-category table and a headline radar.

### Scout

- A statistical-twin search across every competition, or just the top five leagues, filterable by maximum age. Profiles are compared on minutes-adjusted percentiles, so a match rests on what a player reliably does. Candidates come from the two most recent seasons by default (or one season, or every season back to 2022), so the list shows players as they are now; each player appears once, in their best-matching season inside that window. The same engine lists six similar players from recent seasons on each player page.

### Teams

- The league table: points, goal difference, last-five form and xG for and against for every team, built from the per-match rows.
- How each team plays, ranked within its competition on 51 measures in seven groups: attacking (goals, xG and non-penalty xG, shots and shots on target, conversion, xG per shot, big chances, shot distance, share from inside the box, share of xG from set pieces, headers), chance creation (key passes, xA, passes into the final third and the box, take-ons and their success), possession and passing (possession as a share of the passes, passes, accuracy, touches, progressive passes, directness, pass length, long balls, final-third share, time on the ball before a pass), defending and pressing (passes allowed per defensive action, ball-winning height, ball wins in the final third, recoveries, tackles and their success, interceptions, clearances, blocks, shots, xG and goals conceded), duels and discipline, goalkeeping (save percentage, saves) and overall (points, goal difference and xG difference per match, average rating). Match-level measures add up each side's players per match; positional ones use the event coordinates of each team's players. Precomputed with the data for every competition-season.
- A Style map with 14 team quadrant plots (among them possession against pressing, chances created against conceded, ball-winning height against pressing, winning the ball high against creating chances, set-piece threat against aerial duels won, and performance against results), every team named and the medians splitting four corners. The page opens on How they play; the table is a tab.
- Team pages add the full style profile with league ranks, where the team gets into the final third (left, centre, right, against the league average), a pass network of its 11 most-used players at the average spot of their touches, a shot map of every shot with xG, a home and away split, a goal-difference trend, a sortable squad table and every result with its xG.

### Data Coverage

- `/coverage` lists every competition and season with matches parsed, players found, how many clear the minutes floor for ranking and how much of the season has been played, plus what was left out and why.

### Explore

- Rank every player-season on one chosen metric, filtered by competition (or the Top 5 leagues together), season, position and minutes played. The list is ordered by the minutes-adjusted value, so a short spell only rises if its rate is extreme. The same filter drives the scatter and quadrant plots.
- Or open one of 71 curated quadrant plots that turn a football question into four player types. They are grouped by theme: attacking (chances against goals, shot volume against quality, shot location, final-third output, half-space threat), creation and passing (progressing by passing against carrying, ball security against ambition, quick release, crossing, through balls), carrying and dribbling, midfield and tempo (ball winning against carrying, destroyers against creators, what happens after a recovery, press resistance, tempo), defending, aerial play, hold-up play, goalkeepers, and role profiles for full-backs, wingers, centre-backs and strikers. Each axis is a 0 to 100 index, the average percentile of a few related per-90 metrics (flipped where lower is better, such as fouls or goals conceded), so one noisy number cannot decide where a player lands; the quadrant lines sit at the median and the furthest players in each corner are named. A search box lights up any player on the chart, dot size shows minutes played so thin samples are easy to spot, and a note under each plot lists exactly which metrics feed each axis.
- Or switch to a scatter plot of any two metrics against each other for the whole cohort: dashed medians, the standouts named, lower-is-better metrics flipped so up and right always mean better, and every dot links to that player's profile.

---

## Data Source

| Source | Type | What It Provides |
|--------|------|-------------------|
| [WhoScored](https://www.whoscored.com/) match centre (Opta event data) | Match-event JSON, scraped | Every pass, carry, duel, tackle and shot with pitch coordinates and Opta qualifiers, plus line-ups, substitutions and ratings |
| [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/) | JSON | Player photos, cached locally |
| [API-Football](https://www.api-football.com/) media | Images | League logos |

Coverage is Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Championship, Eredivisie, Primeira Liga, Belgian Pro League, Super Lig, Scottish Premiership, Champions League and Europa League for 2023-24 onwards (2026-27 in progress), plus the 2022 World Cup and Euro 2024 as one-off entries. That is 13,723 matches and 37,572 player-season rows. Europa Conference League was scraped in full and excluded because the source returned no usable events for any of its 447 matches.

**Cleaning and joining.** Raw match JSON is parsed into per-player events. Minutes are derived from line-ups and substitutions (stoppage-time aware), carries are reconstructed from gaps between a player's own touches, and open-play, set-piece, assist and cross events are separated using Opta qualifier codes. Events are aggregated per player-season into per-90 and percentage metrics, then percentile-ranked within position-group cohorts (attacker, midfielder, defender, goalkeeper) that must clear a minutes floor. Tied values count half below and half above, so a value shared by many players lands in the middle of the tie rather than at one end. Before ranking, every value is pulled toward the group's median in proportion to how little evidence stands behind it (empirical-Bayes shrinkage): adjusted = median + w × (value − median), with w = minutes / (minutes + K). K, the minutes at which a metric is half signal and half noise, comes from that metric's season-to-season correlation r (K = 2000 × (1 − r) / r): about 250 minutes for shots per 90 (r = 0.89), several seasons for tackle success (r = 0.09). Displayed values stay the real numbers; the adjusted ones drive every ranking: the player page and Compare percentiles, the rating, Explore's top-player lists, the quadrant-plot indexes and Scout's similarity search. With a 90-minute cut-off, Explore's 2025-26 shots-per-90 list used to be led by five cameos of 92 to 139 minutes (6.49 per 90 in 111 minutes at the top); it is now led by Kylian Mbappé (4.41 per 90 over 2,756 minutes). Progressive passes and carries use the published three-tier yard rule; xG comes from a logistic model fitted on the dataset's own shots.

---

## Tech Stack

| Layer | Tech |
|---|---|
| Analysis | Python, pandas, numpy, pyarrow (Hive-partitioned parquet) |
| Scraping | soccerdata, SeleniumBase (undetected Chrome) |
| Backend | Flask, Flask-CORS, Flask-Compress, gunicorn |
| Charts | Client-side SVG (`static/js/charts/`) drawn from JSON specs built in `visuals/` |
| Frontend | HTML, CSS and vanilla JS, no build step |
| Testing | pytest, Playwright (headless Chrome chart check) |

---

## Prerequisites

- **Python 3.11+**
- **Google Chrome**, only if you want to scrape new matches yourself
- **GitHub CLI (`gh`)**, only if you want to publish a rebuilt dataset

---

## Quick Start

```bash
pip install -r requirements.txt
python scraping/data_release.py fetch     # downloads and verifies the dataset (not stored in git)
python app.py
```

Open **http://127.0.0.1:5000**

To check a running deployment (health, memory, search, advanced stats and the link-up list):

```bash
py -3 deploy/live_check.py                # or pass another base URL as the first argument
```

### Refreshing the Data

The raw match-event JSON lives outside the repo (`WHOSCORED_CACHE_DIR` in `core/advanced/config.py`, override with the `FOOTIQ_WHOSCORED_DIR` environment variable).

```bash
python scraping/scrape_whoscored.py            # resumable, safe to re-run or interrupt
python scraping/build_advanced_metrics.py      # raw cache to data/advanced/*.parquet
python scraping/build_overview_data.py         # Season Overview tables and the xG model (about 15 minutes)
python scraping/build_extras.py                # home-page facts, Breakout players, metric reliability, coverage table (about 15 min)
python scraping/check_data_health.py           # reports matches with no usable events
python scraping/data_release.py publish        # uploads the dataset and rewrites data/DATA_VERSION
```

On Windows, `py -3 scraping/run_hidden.py -- py -3 scraping/auto_update.py` runs the whole update on a separate invisible desktop, so the scraper's Chrome never shows a window or a flashing taskbar button.

`scraping/auto_update.py` does all of this weekly, and a daily GitHub workflow checks that the published dataset is recent and still downloads.

The raw match cache is about 1.3 MB of JSON per match. On Windows the weekly update also compresses the new files in place (`scraping/compress_cache.py`), which takes about a tenth of the space and changes nothing for the scripts that read them.

---

## Project Structure

```
FootIQ/
├── app.py                       Entry point
├── server.py                    Flask app, warm-up and in-memory chart cache
├── routes/                      The pages and API, one module per area
├── core/
│   ├── position.py               Position-group classification
│   ├── media.py                  Player photos, team colours
│   └── advanced/                 The event-metrics engine
│       ├── raw_loader.py          Parses raw WhoScored match JSON
│       ├── minutes.py             Per-player minutes (substitution and stoppage-time aware)
│       ├── geometry.py            Progressive-pass and carry tests, zones, angle bias
│       ├── qualifiers.py          Opta qualifier lookups (assists, crosses, set pieces)
│       ├── carries.py             Carries derived from gaps between touches
│       ├── possession_chains.py   Forward event tracing
│       ├── linkup.py              Combination Play pass and reception pipeline
│       ├── aggregator.py          Match parsing to a per-player-season rollup
│       ├── gates.py               Minimum-sample gates that scale with season progress
│       ├── categories/            One module per metric category
│       ├── percentiles.py         Cohort-based percentile ranking
│       ├── composite.py           Position-weighted Composite Rating
│       ├── scout.py, explore.py   Similarity search and single-metric ranking
│       ├── overview.py, xg.py     Season Overview tables and the xG model
│       ├── tables.py              League tables and team pages
│       ├── store.py               Lazy-loaded parquet access and memory trimming
│       ├── extras.py              Precomputed home-page facts, Breakout players, metric reliability and coverage (extras.json)
│       └── lookup.py              Player search index
├── visuals/                     JSON chart specs for every tab, Combination Play and Compare
├── scraping/                    Scraper, parquet builders, data release, weekly update, health check
├── templates/, static/          Pages, stylesheet and vanilla JS
├── deploy/                      Hosting notes, the static front end builder, the live check and the chart check
├── site/                        The built static front end (pages, JS, search index) served by the CDN
├── tests/                       Pytest suite
└── data/
    ├── DATA_VERSION               Pointer to the checksummed dataset (a GitHub Release asset)
    └── advanced/                  Precomputed parquet, the only data the app reads (not in git)
```

---

## Architecture

```
  WhoScored match JSON (scraped weekly, resumable)
              │
              ▼
  parse events ─► per-player-season metrics ─► percentile cohorts
              │                                       │
              ▼                                       ▼
  partitioned parquet (events, shots, heatmaps)   player_season_advanced.parquet
              │                                       │
              └──────────────► Flask app ◄────────────┘
                               │   JSON chart specs
                               ▼
                        vanilla JS + SVG charts
```

- **Per-request slices, not full tables.** Only the player-season table (about 50 MB) and a compact link-up table are held in memory. Event, shot and heatmap data are Hive-partitioned by league and season, and each request reads only its own player, league and season slice.
- **Memory.** The server runs one worker with two threads and returns freed memory to the operating system after loads and every twentieth data request. `/api/health` reports resident memory, which sits around 230 to 320 MB.
- **Static front end.** `deploy/build_static.py` renders the pages and writes the search index, home-page facts and coverage table into `site/`, which a CDN serves. Search runs in the browser with the same ranking as the server, and every other `/api/` call is forwarded to the data server (a `vercel.json` rewrite), which starts waking the moment someone lands on a page.
- **Start-up.** The server imports only Flask at first, so pages are served immediately; pandas, pyarrow and the data load in a background thread (started in the worker after the fork, never in the importing process). Data calls wait for it, and the client retries quietly and shows a short note while the server is waking. The home page's numbers and each metric's reliability are precomputed into `extras.json` with the data.
- **Data release.** The dataset is a content-hashed zip attached to a GitHub Release, pinned by `data/DATA_VERSION`. A deploy downloads and checksum-verifies it, so a bad release fails the build and the previous version keeps serving.
- **Charts.** The server builds JSON specs and the browser draws them as SVG, so every chart shares one theme-aware look with clickable legends and hover tooltips.

### API

| Endpoint | Method | Returns |
|---|---|---|
| `/api/search` | GET | Matching players |
| `/api/player` | GET | One player-season plus every season they appear in |
| `/api/advanced-stats` | POST | 12 metric categories, percentile-ranked |
| `/api/player-overview` | POST | Stat line, form, career, shots with xG, heatmaps |
| `/api/pass-map` | POST | Passes and chances created |
| `/api/category-chart` | POST | One category's chart grid |
| `/api/linkup-teammates`, `/api/linkup-detail` | POST | Combination Play |
| `/api/compare-stats` | POST | Side-by-side table and radar |
| `/api/scout-similar` | POST | Ranked statistical twins |
| `/api/explore` | POST | Ranked player-seasons for one metric |
| `/api/explore-scatter`, `/api/explore-quadrant` | POST | Two metrics, or a curated pair of indexes, for the whole cohort |
| `/api/coverage`, `/api/hub` | GET | The coverage table and the home page's facts |
| `/api/league-table`, `/api/team` | GET | Standings, results and squad |
| `/api/team-styles` | GET | How every team in a competition-season plays, with league ranks |
| `/api/team-network`, `/api/team-shots` | GET | A team's pass network and every shot it took |
| `/api/health` | GET | Warm-up state and memory use |

---

## Testing

```bash
pip install pytest
python -m pytest tests/
```

215 tests cover the metric math and the data handling around it: progressive-action geometry, position-group classification, the Composite Rating's power mean, the xG model and shot data, league tables, chart specs, the player search ranking, the link-up lookup, the season-progress gates (including the European cups and that every category module that uses them imports them), the quadrant indexes, the percentile tie rule, which way each metric ranks, the minutes adjustment and which stats can count as strengths, release times worked back to when the passer got the ball, set-piece headers being read from the delivery before them, answers staying valid JSON when a value is missing, bad requests being answered 400, the Top 5 and percentile-scope filters, Scout's season window, the default season, the team style measures and their ranks, that every page renders, partition-preserving writes and the dataset release logic. The scraper's schedule retries and the health check's treatment of unplayed fixtures are tested against simulated failures. Two tests of Windows file compression are skipped on other systems, and the five schedule tests need `soccerdata`, the scraper's library. Many of the others need the dataset from the Quick Start.

### Chart check in a headless browser

```bash
pip install playwright
py -3 -X utf8 deploy/chart_check.py        # or pass a running site's URL
```

The tests above cover the server, but every chart is drawn in the browser. This script starts its own copy of the app, opens it in headless Chrome and goes through a winger, a playmaker and a goalkeeper (the season overview and every metric tab), a comparison, the scatter view, all 71 player-type plots, the Teams tabs with all 14 team plots, and a team page. It fails if any chart shows "This chart could not be drawn", any request ends in an error card, or the page throws a JavaScript error. It then repeats a sample at phone size (390 pixels wide, tabs switched through the phone's dropdown) and also fails if a page scrolls sideways or a chart's text renders smaller than 8 pixels. In both passes it also scrolls the long pages (player, compare, team, coverage) half a screen at a time and fails if a card stays invisible on screen, which once left a tall team page blank on phones. It also switches a player's season in place and checks that the pass map shows the new season's pass count, which once kept the previous player's map (4 passes on a player with 1,037), and holds back the first answer for six seconds while the season (or the Teams competition) changes, failing if the slow answer draws over the newer choice. Both passes take about five minutes. Put back the renderer bug that once broke every pass map and it reports 23 failing tabs.

It runs before every push to `main` that touches the pages, scripts or server (`.githooks/pre-push`; turn it on once per clone with `git config core.hooksPath .githooks`). The weekly update runs it on the new data and holds the push if a chart fails.

---

## Honest Limitations

- **The data is not mine to redistribute.** Events are scraped from a public site and kept out of the repository, so the project is for analysis and learning, and a copy of it needs its own scrape or a copy of the dataset release.
- **Strengths and areas to improve only use stats that are mostly signal at the player's minutes.** Success rates rarely qualify in a single season, so in a sample of 120 regulars from 2025-26, 68 have no area to improve listed (27 before the rule) while strengths are almost unchanged (3.7 per player against 3.8).
- **Single-season percentiles on rate metrics are noisy.** Tackle success is almost unrelated from one season to the next (r = 0.09). Gates and the early-season chip reduce the problem, they do not remove it.
- **In-progress seasons are approximate.** Season progress is estimated from matches played and teams in the competition (for the Champions League and Europa League, against a full 189-match edition), the gates are relaxed in proportion, and the cohort is smaller, so percentiles move more week to week.
- **Four position groups only.** A wing-back and a centre-back share a cohort, and a false nine and a target man share another.
- **Release times are estimated, to about a second.** The feed has no "ball received" event, so a pass's release time runs from the moment the passer got the ball, worked back from the events before it: a teammate's completed pass plus the ball's travel time at 13 m/s, the passer's own recovery, interception or won duel, or an opponent's clearance. That times 99% of open-play passes, but the feed's clock counts whole seconds, so a single pass can be a second out and about one in seven comes out at zero. Season medians and shares are sound; one pass's value is not.
- **Events, not tracking.** There is no off-ball movement, pressing intensity from positions or player speed, only what the event feed records.
- **xG is a home-grown model**, fitted on the dataset's own shots with no goalkeeper position or defender pressure, so it will not match Opta's or other providers' figures.
- **Coverage has gaps.** Europa Conference League is excluded entirely, and some finished seasons have matches with no event data (the Belgian Pro League 2025-26 is the largest).
- **The data is only as fresh as the last weekly update**, which runs from a laptop and publishes a new dataset when it succeeds. A competition whose schedule cannot be fetched is skipped that week.
- **The server sleeps when idle**, so the first visit after a quiet spell is slow.

---

## Suggested Future Features

- **A metric glossary** with what each number measures, how it is computed and its minimum sample, shown from the stat itself.
- **Form over the last 5 and 10 matches** for the key metrics, so a player's trend within a season shows, not only the season average.
- **Team style pages:** pressing intensity (passes allowed per defensive action), directness, where each team progresses the ball, and a pass network.
- **Age curves:** the typical value of a metric at each age by position, with a player's own seasons drawn on top.
- **A methodology page** in the app with the validation against WhoScored (for example shots per 90 correlate at 0.98, the composite rating at about 0.7 for attackers) and how the xG model was fitted.
- **A watchlist** kept in the browser, filled from Scout and Explore and opened straight into Compare.

---

## Author

**Sagnik**

GitHub: [@HalcyonVector](https://github.com/HalcyonVector)

---

## License

The code is released under the [MIT License](LICENSE). It covers the code only: the match data is not part of this repository and is not mine to redistribute.
