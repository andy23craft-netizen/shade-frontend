# P1-F1 - Stable shelf navigation

## Qualification boundary

Local Phase 1 implementation is complete. The frozen contract remains unchanged. P1-I1/I2/I3 provide local integration evidence; Marvin P1-M1 requires deployed runtime, isolation, transport, credential and recovery qualification. P1-A1 separately requires an actual NFC tag and reference phone. Do not treat local checks as deployed acceptance.

**Remaining qualification:** Verify deployed stable shelf navigation, rename behavior and unauthorized outcomes. Actual tag and reference-phone acceptance belongs to P1-A1.

**Status:** Implemented and validated locally; deployment qualification pending  

**Owner:** Shade Frontend

**Parent:** PLAN-02, Phase 1

**Dependency:** P1-B1 stable shelf context and UUID filtering. P1-B2 is required only for private integration evidence.

## Goal

Open the authorized shelf identified by a stable Shade link on a phone, including after a rename or reuse of
the old name. Ordinary browsing remains available independently of Kinbote.

## Source and scope

- Approved extraction from `stedding:planning/shade/Feat-06-mobile-shelf-route-and-nfc-context.md` for navigation
  and safe recovery.
- Phase 1 identity/context client types and fixtures only from
  `stedding:planning/shade/Feat-04-physical-contract-client-foundation.md`.
- Contract baseline `p1-c1-freeze-2`, semantic revision `backend-c1-1`. See
  `shade-backend:docs/technical-reference/kinbote/p1-c1-freeze-2.md` and its manifest.
- Parent `stedding:planning/shade/implementation-plan.md` (PLAN-02). The original tickets retain later-phase work.

## Previous behavior

`bookBrowseUrl.ts` and `BooksPage` resolve `/books/shelf/:shelfToken` by name. Shelf showcase links use
`common_name`. Shelf list records contain IDs, but `shelvesApi` lacks the single-shelf context GET.
Existing authentication, query handling and mobile catalog layouts can be extended.

## Implementation scope

- Add an unambiguous ID-addressed browser route and generate stable links from shelf IDs. Preserve legacy
  name browsing independently. Never resolve a failed UUID through a name or cached label.
- Consume `GET /shelves/{shelf_id}` with the four frozen context fields. Add typed client/query support and
  request book/album contents by `shelf_id` using the agreed filters. Preserve pagination and other filters.
- Handle malformed IDs, unknown/deleted/wrong-tenant shelves, authorization failures and tenant resolution
  errors with safe recovery. Preserve the intended link through sign-in where needed. Keep viewer browsing
  and independently authorized administrative actions distinct.
- Treat tag/QR URLs as navigation only. Do not consume credentials, endpoints or commands from them.
  Ordinary context reads must not trigger a Kinbote probe.
- Develop against frozen fixtures immediately. Adopt implemented OpenAPI and regenerate types when B1
  publishes the contract through the established workflow.

## Local implementation

The stable browser route is `/books/shelf-id/:shelfId`. Shelf links use the ID, and the route reads
`GET /shelves/{shelf_id}` before requesting books or albums with `shelf_id`. The Albums link selects
`media=albums` on the same route. Existing `/books/shelf/:shelfToken` name links remain independent.
An invalid or unavailable ID never falls back to a name. Recovery links retain the current library
and the sign-in dialog leaves the intended URL in place.

The client uses the implemented OpenAPI 1.15.3 snapshot and generated types. Shelf classification
describes a declaration only. Catalog placement does not establish physical presence. No Kinbote
request or mutation is part of resolving a shelf link.

## Local validation

- Lint, TypeScript, deterministic client generation, build and bundle-size checks passed.
- Vitest coverage passed 1,441 tests. Playwright passed 25 tests with 5 live tests skipped.
- The focused shelf navigation suite passed 4 tests, including 320px keyboard navigation,
  rename and name reuse, history, denial and sign-in recovery.
- The standard `make check` stops at `api:check` because generated types differ from the Git index.
  Repeated generation produced the same SHA-256. Remaining checks ran independently.
- Private integration, deployment and actual tag/phone acceptance remain separate gates.

## Acceptance criteria

- A direct link, reload and browser history retain the same shelf ID through rename and old-name reuse.
- Empty, ordinary, undeclared and system shelves render correctly. Placement is never presented as proof
  of physical presence.
- Invalid, unknown, deleted, wrong-tenant and unauthorized links offer safe recovery without disclosure,
  mutation or name fallback. Invalid supplied credentials follow the documented authorization behavior.
- UUID and name filters combine with AND when both are supplied. Existing filters and pagination remain usable.
- Viewer links work at 320px with keyboard access and visible focus. URL contents cannot grant authority
  or trigger writes. Catalog navigation works with Kinbote disabled or unavailable.
- Route and API tests cover the frozen context, rename, denial and filter fixtures. Actual tag/phone proof
  remains P1-A1; private mediation and full-chain evidence remain separate integration gates.

## Out of scope

Contextual mutation pickers and durable recovery belong to P1-F2. Map freshness, physical controls,
display sessions, mapping, photos and multi-shelf health remain later-phase work.
