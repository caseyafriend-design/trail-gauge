# Verified catalog cleanup

The header now reads **PLAN • PREPARE • HIKE**. Tracking, My hikes, hike-history navigation, location-based discovery, and USGS segment discovery are retired. Their old hashes resolve to Explore. Explore filters and saved lists display verified catalog hikes only. The all-hikes map uses the same verified route/pin implementation as regional and detail maps; it does not load the nationwide discovery layer.

Profiles, local groups, comparison, planning, packing, weather, photos, and reviews remain. Review wording replaces completed-hike logging. Historical review anchors (including `/new`) open the current saved review, not a history entry or a new log. Existing stored history still supports established review/calibration behavior internally; no migration or deletion is added. Stored GPS recordings, old segment favorites/skips, legacy storage, and unrelated personal preferences remain inert and untouched. Saving a review continues to update its corresponding internal calibration record, rather than exposing a journal.

## Coverage mapping

- `tests/catalog-only.test.mjs`: retired hash resolution and review anchors; reachable static module graph excludes GPS/USGS discovery; verified-only saved-list rendering; unchanged persisted personal data; review UI excludes history/new-log links. These regressions fail on the prior implementation.
- `scripts/browser-catalog-only.mjs`: clean exact-tip Chrome, isolated loopback server/profile, pre-import geolocation instrumentation (`getCurrentPosition` and `watchPosition`), persistent fetch observations plus CDP network capture; direct fresh legacy URL entries, catalog/map/detail/profile/group/compare/packing/review flows; review edits and inert data across reload; desktop/mobile screenshots, overflow and runtime exceptions. Weather is explicitly deterministic fixture data in this scoped check, not live-weather proof.
- `scripts/browser-check.mjs`: existing keyboard, route, planning, packing, review persistence, catalog, live weather and deterministic forecast regression flow retained; only the old visible history assertion now expects Explore fallback.
- `scripts/browser-explore-photos.mjs`: all eight catalog photo assets and links, navigation, filtering, saved lists, desktop/mobile presentation.
- `node --test tests/*.test.mjs`: full existing Node coverage, including dormant GPS/USGS modules and all state migration, catalog, weather, packing, profile, review, map and photo tests.
- `git diff --check`: whitespace integrity.

Canonical checkout and rendered preview verification are separate post-review gates. A passing isolated worktree is not a delivery claim.

## Review follow-up

The obsolete GPS browser harness was retired rather than restoring removed tracking UI. README instructions now describe verified-only discovery/maps and the replacement retirement check. A repository regression requires the replacement check to remain advertised and the obsolete harness to stay absent; dormant GPS unit coverage and personal recordings are unchanged.
