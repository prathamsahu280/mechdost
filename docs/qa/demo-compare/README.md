# Demo spec comparison, main vs admin-b-ship (2026-12-15, paused)

- `main-6269cbbf2-results.tsv`: complete run of the demo spec set (desktop, retries 1, timeout 90 s) on a fresh demo build of origin/main 6269cbbf2: 750 tests, 590 passed, 84 failed, 5 flaky, 71 skipped. Status is the Playwright final status (expected, unexpected, flaky, skipped).
- `branch-partial-failures.txt`: failures seen so far in the same run on admin-b-ship (head 2a78af363 plus later commits); the run was stopped at about test 335 of 750 (compare-ui), so it is partial. `branch-partial-passed-count.txt` is its pass count.
- `compare.mjs`: `node compare.mjs <main.json> <branch.json>` prints the totals and the lists (both fail, only branch, only main, missing). The branch JSON reporter only writes at the end of a run.
