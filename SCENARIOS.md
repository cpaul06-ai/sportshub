# Playoff Scenarios

The NFL product navigation loads `scenarios.js`, `scenarios.css`, and the pure
`scenarios-engine.js`. A disposable worker runs full-league projections; each edit
cancels stale work. A 2,000-season preview precedes the selected 10k–250k run.
Exact enumeration is used with 12 or fewer uncertain games. Final record
distributions are calculated analytically for every team in all modes.

## Data and account integration

Uses the same ESPN scoreboard provider, season and team codes as Pick'em. Fetches
all 18 regular-season weeks and refuses incomplete schedules (272 unique games,
17 per team). Standings are derived from completed scores, avoiding inconsistent
standings/schedule snapshots. Refreshes every five minutes while open. Both ESPN
legacy `homeTeamOdds.moneyLine` and current `moneyline.home.close.odds` payloads
are supported. Two implied probabilities are normalized to sum to one. Missing
moneylines fall back to explicitly labeled neutral 50/50, not invented market odds.

Private per-user/per-season JSON settings live in `public.playoff_scenarios` with
RLS on both reads and writes, using Ledge's existing Supabase client/auth session.
Device storage is keyed by user ID. Guests do not write cloud settings. Scenario
data is separate from the existing whole-document Pick'em/rankings save to avoid
overwriting account data. Post Week 13 is a separate unsaved research sandbox;
its odds are fetched now, not an archived historical sportsbook snapshot.

## Statistical limits

Future games are binary independent win/loss outcomes. Completed ties are retained.
Future ties and score distributions are not modeled. Division/wild-card rules
through SOV/SOS use all 32 final records and opponent multiplicity; multi-team
eliminations restart the appropriate procedure. Division order is frozen for
subsequent wild-card selection. Point rankings, net points and net touchdowns are
implemented when the corresponding complete data is available. If an earlier
scoring criterion is unknown, the engine cannot skip it: it flags the outcome and
provisionally splits the remaining tie randomly. This is a disclosed limitation,
not a claim to implement a complete future-score model. Net touchdowns are not
provided by the scoreboard adapter. A fully exhaustive official clinch proof
covering future ties and scoring criteria remains outside this binary model.

The path explorer conditions on each possible selected-team W/L sequence and
shows target seed odds. It can apply the sequence as locks. Conditional tables
include all games, not only that team's. Unobserved branches are undefined, not
zero. A sampled 0%/100% never certifies impossibility/a clinch. Even enumerated
outcomes only certify a result if no scoring tiebreaker remains unresolved.

## Checks

`node --test scenarios.test.cjs` runs invariant and tiebreaker tests.
`node check-scenarios.cjs` independently imports the live season and applies the
user's DEN/KC/BUF inputs to a post-Week-13 snapshot, without hardcoded projections.
`node scenarios-browser.test.cjs` starts its own server on port 8765 and requires
Playwright plus Chromium (set `CHROMIUM_PATH` to its executable).

December 6, 2026 validation: 272 games; DEN/KC 9–3, BUF 10–2 after Week 13.
100,000 simulations: DEN division 68.965%, No.1 37.762%; KC division 31.034%,
No.1 5.319%; BUF No.1 55.776%. Other games used currently available margin-free
moneylines or neutral fallbacks. Unresolved scoring-tiebreaker outcome mass 0.011%.
These are reproducible model estimates, not historical market probabilities.
