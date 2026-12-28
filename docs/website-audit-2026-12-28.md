# DrawOdds site audit · December 28, 2026

## Production coverage

Ran fresh Edge browser sessions at 390 and 1280 pixels. Checked 53 routes per size across home, guide, search, accounts, comparisons through a separate journey, common information pages, Idaho Unit 54, Idaho deer 1042, Colorado DM040O2R and the first deer and elk result for each of ten states. Also visited each state's guide, planner and map at both widths. All 166 page checks returned HTTP 200 without page-wide horizontal overflow. These were simulated viewports, not field tests. A successful response alone missed a Montana rendering problem.

The initial 53-route runs took a median of 944 ms at 390 pixels and 953 ms at 1280 pixels, including a fixed 650 ms observation pause. The 95th percentiles were 1,476 and 1,847 ms. These are single-run navigation checks, not field performance or tile completion times. Cross-checked 794 distinct hunt links against export destinations. Three absent from the export set responded directly. All 125 sampled direct checks of supplemental hunt links, units and other internal destinations returned 200. No exhaustive external link check was performed.

## Findings and corrections

- High priority. Montana elk and deer results, two Montana details and the ten-state elk search produced React hydration error 418 on both widths. The browser closed a paragraph around the expandable Block Management definition before React hydrated it. Changed the wrappers to divs, corrected the analogous Idaho tag explanation and added a regression check for disclosures inside paragraphs.
- Medium priority. Editing one of two applications due on the same date moved it below the other entry, making the next Submitted click error-prone. Preserve the original slot when updating a row. Sorting still follows changed dates.
- Verification detail. A scan for invalid numeric output matched the middle of Bonanza in Utah. Confirmed the displayed name and excluded this false positive.
- Guest accounts rejected unsigned saved-map API access. With isolated test account responses, created two named views, edited on the statewide map and restored on a second unit. No production account credentials were used. Live authenticated cross-device persistence therefore remains unverified in this pass.

## Hunter journeys

**Washington beginner.** Starting in the Washington guide and planner, checked fee and residency guidance, then searched deer across WA, ID and CO. Saved a hunt and a combined preset, compared two options, returned to filtering and started a personal application from the saved hunt. The mobile filter opener worked. Application costs and dates remain hunter-entered, so users need agency confirmation, particularly where shared licenses and refundable payments affect totals. A future improvement would be verified year-specific fee suggestions with separate license charges.

**Experienced out-of-state hunter.** Checked Montana, Colorado and Idaho details, ten-state elk results, access overlays, score and odds labels, CSV availability, the per-state guide, map and planner routes, and shareable terrain controls. Units in all ten states displayed road-connection acreage on mobile. Desktop checks included ID 49, WA 340 and MT A620. The map's access screen is a starting point for investigating gaps. No claim of legal entry follows from a connected patch. The biggest evidence gaps by row count are in Colorado for odds and Oregon for Quality relative to its size. Reconcile by draw pool and harvest population before attempting to fill those fields. These are evaluation perspectives, not interviews.

## Export checks

Requested all 35 supported state and species combinations with youth and private-land-only hunts included, using guest settings and all antler classes. Counts are populated fields, including explicit zero. There were 8,781 unique hunt links. Checked numeric bounds, state identity, populated odds basis, harvest reporting years, missing inputs and the relationship between Quality and Opportunity allowing for exported odds rounding. All 6,683 populated Opportunity scores passed this check. This verifies internal consistency. It does not independently reconstruct source draw results or validate agency records one by one.

| State | Hunts | Odds | Success | Quality | Opportunity | Trophy |
|---|---:|---:|---:|---:|---:|---:|
| AZ | 394 | 377 | 385 | 359 | 350 | 298 |
| CO | 2712 | 1794 | 2445 | 2434 | 1753 | 1255 |
| ID | 904 | 904 | 899 | 899 | 899 | 595 |
| MT | 656 | 642 | 564 | 564 | 550 | 382 |
| NM | 531 | 505 | 525 | 434 | 428 | 529 |
| NV | 350 | 243 | 347 | 229 | 191 | 288 |
| OR | 654 | 591 | 474 | 319 | 297 | 440 |
| UT | 617 | 370 | 613 | 420 | 369 | 403 |
| WA | 1443 | 1420 | 1359 | 1359 | 1358 | 1014 |
| WY | 520 | 520 | 491 | 488 | 488 | 454 |
| Total | 8781 | 7366 | 8102 | 7505 | 6683 | 5658 |

Some licenses have no comparable or applicable score, especially non-trophy hunts. No missing observations were replaced with zeros. No sync, score writes or database changes were made.

## Follow-up checks

After deployment, all 106 search and detail checks completed again. The Montana and combined-search hydration failures cleared. One Washington mobile navigation and one Utah desktop navigation reported a React hydration warning. Neither warning repeated in 24 focused mobile and desktop loads across Washington, Utah and Montana. Those checks did expose a consistent MapLibre warning. The white border around state outlines nested a zoom expression in a multiplication. Moving the scale factor to the interpolation stops preserves the intended opacity while allowing MapLibre to render the border.

The combined search matched the individual exports field for field for all 4,030 deer and 3,515 elk rows. Filtering for at least 20% public land, 15% harvest success, 5% draw odds and 40 Quality returned 790 deer and 743 elk rows. All met the requested thresholds. The mobile and desktop account tests covered editing two entries on one date, marking one submitted and checking that only the pending application remained in the calendar file.

The border expression warning cleared on 24 live map loads. A subsequent browser run showed one further intermittent hydration warning on Montana deer. Another 36 loads with diagnostic logging produced no such warnings. The exact cause of the sporadic messages remains unconfirmed. An unrelated 404 for the browser tab icon was traced to a missing favicon. The new icon uses the existing DrawOdds mark in four sizes.
