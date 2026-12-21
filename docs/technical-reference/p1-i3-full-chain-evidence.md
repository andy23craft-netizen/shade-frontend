# P1-I3 full-chain integration evidence

## Result

P1-I3 is locally satisfied in an isolated environment. Chromium used the real Vite proxy,
Shade FastAPI application and Kinbote HTTP process. Both databases were disposable SQLite files.
The harness used synthetic administrator and machine credentials and loopback listeners only.

The frozen baseline is `p1-c1-freeze-2`, semantic revision `backend-c1-1`. The manifest and
fixture hashes matched the freeze record. P1-I1 remains fixture-backed evidence and P1-I2
remains the separate private-service join.

## Reproduction

From the Shade Frontend checkout in Ubuntu WSL, with the prepared backend virtual environment,
Kinbote source, Yarn dependencies and Playwright Chromium installed

```bash
python3 scripts/run_p1_i3.py --backend ../shade-backend --kinbote ../kinbote
yarn lint
yarn typecheck
yarn test src/features/mutationRecovery/submissions.test.ts src/features/books/bookBrowseUrl.test.ts
yarn build
yarn bundle:check
```

The run used Ubuntu 26.04 LTS on WSL2 (kernel 6.18.33.2-microsoft-standard-WSL2),
Python 3.14.4 for orchestration, Python 3.13.5 from the backend virtual environment for
both services, Node 24.19.0, Yarn 4.18.0 and Playwright 1.62.1 with Chromium.
The frontend specifies Node 26.7.0. The Kinbote deployment
runtime and release artifact were not qualified by this source-based test.

The runner copies backend source into a temporary directory to avoid loading checkout
configuration. It initializes tenant databases from the backend's test SQL fixtures, generates
temporary credentials, migrates the Kinbote database and starts both services on loopback.
It stops and restarts Kinbote between browser phases. Temporary data is removed on exit.

The test-only HTTP adapter invokes the existing `probe_shelf` after real Shade administrator
authorization. It is absent from the production app. Phase 1 has no public browser probe
endpoint, so ordinary navigation does not trigger a private read. The adapter and private-call
counter are confined to the isolated harness. A dropped-response scenario forwards the actual
mutation over HTTP and then aborts its browser response.

## Observations

- Connected, outage and reconnected phases each passed one Chromium test. Phase-specific
  tests were skipped in the other phases.
- Stable UUID navigation survived rename and name reuse. The browser used contextual book
  intake and move selection and linked album intake. UUID album import also succeeded.
- The scoped probe returned unmapped for the declared physical shelf. Unauthorized, foreign,
  malformed, system and undeclared requests were rejected or ineligible without private calls.
  Ordinary navigation and mutations generated no private calls.
- A partial import retained the successful sibling. A failed atomic move left placement
  unchanged. After a committed response was dropped, reload and reconciliation sent no replay.
  Explicit confirmation created a separate submission and retained the original uncertainty.
- With Kinbote stopped, the probe became unavailable and catalog intake and browsing succeeded.
  Restart restored the scoped unmapped result.
- Browser response/header and console checks found no private credential or private endpoint
  details. Service log checks found none of the synthetic credentials.
- An earlier failed harness run printed a disposable browser administrator token in a
  Playwright request error. The harness now forwards via loopback without that error logger.
  The isolated signing secret was discarded with the temporary environment.
- Lint, typecheck, build, bundle-size check and 13 focused unit tests passed. No contract
  discrepancy was found in the exercised paths.

## Remaining gates

P1-M1 belongs to Marvin. Qualify the approved Kinbote artifact and pinned runtime, managed
service identity and supervision, protected credential delivery and rotation/revocation,
unique Shade tenant binding, private listener and network isolation (or verified TLS),
durable storage, migration, backup and restore, health checks and safe release replacement.
The isolated loopback test does not qualify host isolation or deployed transport.

P1-A1 requires an actual provisioned NFC tag and reference phone. Encode the canonical
stable Shelf URL without credentials or commands, tap it through the intended Shade origin,
verify authorized context and identity after rename, repeat across service restart, and
check safe invalid/unauthorized behavior and ordinary browsing during an outage.
Browser automation and direct links do not establish physical tag or phone acceptance.
