# Rebuilding the Idaho trophy tables

The controlled table (`data/id/trophy-v2-tiers.json`) and the general table (`data/id/trophy-v2-general.json`) are built offline from a read-only production snapshot. Rebuild them:

- **every year after IDFG posts controlled-hunt draw results** (summer). The controlled table serves its own draw year and, with a note ("Ranked on the 2026 draw; the 2027 draw is not ranked yet"), the next one; `tests/idaho-trophy-table-age.test.ts` fails in CI from September 1 of the next year until it is rebuilt;
- after any Idaho history or harvest repair (e.g. `scripts/id-history-repair.ts`), so repaired hunts use their own harvest.

## Steps (standing approval: no need to ask)

1. Branch from `origin/main`. Pin Railway `co-data-maintenance-temporary` to the branch commit with start command
   `sh -c "npx tsx scripts/id-trophy-snapshot.ts > /tmp/out.txt 2>&1; grep -E '^SNAPSHOT_|Error' /tmp/out.txt"`
   (read only; one SELECT inside a READ ONLY transaction).
2. Save the deployment's logs to a file (the Railway log tool writes long output to a file) and run
   `node scripts/id-trophy-snapshot-join.mjs <log file> data/id/trophy-shadow-YYYY-MM-DD.json`. It refuses an incomplete log.
3. Check the new snapshot against the previous one: the same hunts except those changed on purpose; unit harvest totals differ only where expected. Point `scripts/build-idaho-noquota-tiers.ts` at the new file.
4. Build: `tsx scripts/build-idaho-noquota-tiers.ts out/review.json data/id/trophy-v2-tiers.json data/id/trophy-v2-general.json`. For a new draw year, set `drawYear` in the controlled table to the new year. Review the summary (tier counts, moves, rut lifts) and the hunts that moved.
5. Run tests, open the PR, merge when CI is green.
6. Scores-only update (`docs/idaho-scoring-rollout.md`): dry run, then apply gated on its digest and counts; re-run the dry run to 0; set the service back to idle.
7. Check a few hunt pages live, and record the run in `docs/idaho-trophy-applicants-rut-2026-11-24.md`.

A new draw year can renumber hunts: a table row only applies when the hunt number **and** units match, so a renumbered hunt gets no table tier until the rebuild.
