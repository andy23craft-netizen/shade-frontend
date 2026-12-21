# P1-I1 browser integration evidence

## Scope and baseline

Local browser validation against the existing stateful mock API and intercepted responses. The
P1-C1 baseline is `p1-c1-freeze-2`, semantic revision `backend-c1-1`. The freeze manifest and
43-case semantic fixture file matched their pinned SHA-256 digests. The viewer context test uses
the frozen `context-viewer` identity and response fields. Other browser scenarios model the
relevant frozen semantics with synthetic data.

## Results

- Chromium shelf navigation and durable mutation suites cover rename/name reuse, history,
  invalid/missing/denied context, mismatched identity, sign-in and UUID destination submission.
- Browser interception covers disconnect, malformed JSON and 500 responses. Reload and sign-in
  preserve unknown outcomes without replay. Explicit recovery creates a new submission.
  Partial import preserves the successful sibling and leaves the confirmed failure available.
- Ordinary catalog navigation makes no browser Kinbote requests. Server-side private-call
  behavior requires separate backend evidence.
- All non-live Playwright tests passed (34). Vitest coverage passed (1,451 tests across 163 files).
  Lint, typecheck, build and bundle-size checks passed. Fresh OpenAPI type generation to a
  temporary file matched the checked-in output.
- Checks ran with the available Node 24.19.0 and Yarn 4.18.0 in Ubuntu WSL. The repository
  specifies Node 26.7.0, which was unavailable in the installed Volta versions.

## Boundary and remaining evidence

P1-I1 is locally satisfied for fixture-backed browser behavior. No actual Shade backend or
Kinbote service was connected. No live, deployed, physical tag or phone acceptance is claimed.
No frozen contract or completed implementation ticket was changed.

P1-I2 requires an isolated Shade Backend/Kinbote pairing with synthetic scoped credentials,
explicit tenant binding and qualified private transport. Verify authorized physical shelf reads,
denial and no-call cases, version/metadata validation, outage, restart and credential rotation.
P1-I3 then requires the browser against the real isolated Shade API and paired Kinbote service.
Verify stable links and UUID writes across rename/name reuse, authorization boundaries and
ordinary catalog workflows during Kinbote outage. Marvin deployment qualification (P1-M1) and
actual tag/phone acceptance (P1-A1) remain separate gates.
