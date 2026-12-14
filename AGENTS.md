# shade-frontend agent instructions

Inherit the approved Stedding contract in the Codex home AGENTS.md. This file adds repository-specific rules;
it does not change the operating mode, host identity, Git or secrets policy. If the shared policy is absent,
continue safe local work only; no live operation until the operator restores the approved contract.

## Project and source of truth

Shade is the room-based Reading/Listening browser application for LibraryV2. Own UI, tests, frontend producer
and typed contract use; do not operate remote Ansible/systemd/TLS/backup from this repo. Use current ticket,
README, routes, source/tests, checked-in `docs/technical-reference/openapi.json` and supplementary
`docs/technical-reference/API-for-FE.md`. For historical domain constraints, feature ownership, design, APIs and
test inventory search the relevant section of `docs/reference/agent-context-baseline.md`; don't inject it
all into every task. Do not assume frozen versions/route inventory or old GitHub workflow text is current.

## Development commands and tools

Use Yarn, not npm; never hand-edit yarn.lock or generated API types. Node version from .nvmrc; setup
`nvm use`, existing approved Corepack/Yarn, `make install` (immutable). No global install or dependency change
to compensate for wrong environment. Browser tests may need Chromium; do not install system dependencies
without approval.
- `make run` (Vite), `yarn preview`, `make lint`, `make typecheck`, `make test`, `yarn test:watch`
- `yarn test:e2e`, `yarn test:coverage`, `make build`, `make bundle-check`
- `make check`: lint, types, API drift, Vitest/coverage, Playwright, build, bundle-size gate; preserve coverage
  and accessibility. Use focused component/contract tests while iterating; no parallel fake API stack.
- `yarn api:generate` and `yarn api:check` from backend snapshot. No hand-edits.
- `make ci` = local Podman dev image; `make publish` / `yarn release:pack` = local versioned static archive.
  Neither is production publication authority. Use current isolated Stedding producer/assessment/store workflow.
  Preserve deterministic packing, exclusion of secrets, SHA-256 + manifest, generated artifact tests and
  distinct dev image/production static Caddy serving paths. Do not add Compose or container Vite in this repo.
- Version comes from package.json; not the backend OpenAPI version. Change only for authorized release.
- Local API defaults to http://127.0.0.1:8000; optional `SHADE_API_PROXY=1 make run`; use existing runtime
  config/tenant-aware proxy and current contract. Never contact production to validate local API types without
  authorized live scope.

## Security, API and product invariants

- Viewer-readable catalog/collection/wishlist and image routes; tenant-bound short-lived admin Bearer auth via
  AuthProvider/AuthControl/RequireAdmin. Verify current session storage behavior against code; prefer memory
  if an approved change. Do not revive shared build-time API secret / VITE_API_SECRET_KEY auth, log Authorization
  headers, place tokens in URLs, or send tokens/data to telemetry. No SQL backup UI or inspection of dumps.
- Proxy owns X-Forwarded-Host/tenant identity. Browser must not set it or Library-Username. CORS, config,
  and public infra endpoints follow current backend contract. Unknown host or config errors are explicit screens.
- OpenAPI governs schema, API-for-FE behavioral details; inspect current routers/tests on drift. API doc header
  versions may be stale. Do not invent endpoints or substitute generic PATCH for domain lifecycle operations.
  Use atomic bulk shelf-move, no individual PATCH loops. Covers/artwork via dedicated GET/PUT/DELETE/refetch,
  not JSON paths or direct browser metadata providers.
- Normalize people/categories via server IDs, shelf common_name and existing API-fed selection. Preserve mixed
  media constraints, wishlist/stash/reserved/TBR and availability semantics, 412 details, and existing form input.
  Block deletion of on-loan books; check-in requires rating; validate ISBN-10; use normalized date/timestamps;
  omit unset nonnullable fields. Show server stats, not client recomputation; unknown averages are not zero;
  do not merge reading/listening metrics. Treat 530 as read-only, not ordinary generic server failure.
- Retain the explicit product decision gate: Home New Additions used /catalog/recent-additions while API-for-FE
  recommended /books creationDate; verify current state before changing and do not silently switch.
- Do not add product surfaces solely because endpoints exist. Preserve approved Reading/Listening/hallway,
  scanner, catalog, loan, shelf, wishlist/collection, settings and library flows; use the active ticket.

## Implementation and design

React, strict TypeScript, Vite, existing React Router/TanStack Query, Vitest/Testing Library, Playwright, CSS
tokens and component patterns. Reuse shared API transport, query keys, invalidation, redaction and diagnostic
reporter; no new state store, component/CSS/form framework or telemetry path without product need.
Keep feature ownership in src/features/*/routes, auth in src/features/auth, navigation in AppShell/DrawerNavMenu,
shared components via src/components/index.ts; keep CSS import order and BEM-like class conventions.
Use extensionless imports, single quotes/no semicolons/trailing commas per existing style. Semantic HTML,
visible focus, route focus, error labels, dialog restoration, no color-only status, 320px layout, 44px controls,
reduced motion. Preserve diagnostics redaction, runtime config and SPA fallback/caching. Do not render raw HTML.
Colocate tests; follow real stateful mockApi and existing axe tests. Use source/route metadata instead of old
inventory as authority. Review generated output and final diff for secrets. Update docs relevant to actual
changed feature and contract; no need to update a giant ever-growing inventory on every implementation.
If Cursor is used, reconcile .cursor/rules with the approved global policy, not duplicated conflicting rules.
