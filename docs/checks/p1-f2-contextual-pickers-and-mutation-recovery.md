# P1-F2 - Contextual pickers and interrupted-mutation recovery

## Qualification boundary

Local Phase 1 implementation is complete. The frozen contract remains unchanged. P1-I1/I2/I3 provide local integration evidence; Marvin P1-M1 requires deployed runtime, isolation, transport, credential and recovery qualification. P1-A1 separately requires an actual NFC tag and reference phone. Do not treat local checks as deployed acceptance.

**Remaining qualification:** Verify deployed contextual pickers and interrupted-mutation recovery with approved qualification data. Preserve explicit submission and no automatic replay.

**Status:** Implemented and validated locally; deployment qualification pending  

**Owner:** Shade Frontend

**Parent:** PLAN-02, Phase 1

**Dependencies:** P1-F1 stable navigation and P1-B1 UUID-safe book import, album import and atomic bulk move.

## Goal

Carry an authorized shelf context into supported intake and move workflows, and preserve truthful submission
evidence when a mutation response is interrupted.

## Source and scope

- Approved extraction from `stedding:planning/shade/Feat-06-mobile-shelf-route-and-nfc-context.md` for contextual
  pickers.
- Phase 1 client and recovery requirements from
  `stedding:planning/shade/Feat-04-physical-contract-client-foundation.md`, refined by the approved review.
- Contract baseline `p1-c1-freeze-2`, semantic revision `backend-c1-1`. See
  `shade-backend:docs/technical-reference/kinbote/p1-c1-freeze-2.md` and the browser proposal in the same directory.
- Parent `stedding:planning/shade/implementation-plan.md` (PLAN-02). Later-phase requirements remain in Stedding.

## Implementation

Contextual intake and bulk move submit shelf IDs. The client records each request and its item outcomes
before dispatch in tenant-scoped browser storage. Drafts and displaced drafts remain available after
navigation and sign-in. The recovery page checks current state and offers an explicitly confirmed new
submission with a destination selector. It preserves the original evidence and never replays automatically.

Browser storage is local to the current browser profile. Clearing site data removes this evidence.
Generated-ID creations can remain unresolved. Live integration and deployment acceptance remain open.

## Previous behavior

Bulk move selects an ID but submits a name. Book and album intake submit names. Existing intake drafts and
item results provide a starting point, but do not preserve a durable pre-dispatch submission record or
unknown outcomes. The shared API client reports transport and JSON failures without proving rollback.

## Implemented scope

- Pass shelf IDs through supported contextual book/album intake and book bulk move. Retain ordinary pickers
  and valid legacy name-only callers. Update API serialization and request-field selection to send exactly
  one selector. Never convert the selected UUID back to a name for a contextual write.
- Preserve the selected destination across navigation and authentication. When a saved draft and tapped
  destination differ, offer an explicit resume/start choice without silently replacing either.
- Persist the original tenant, destination UUID, submission and item identities, exact payload/draft and
  outcome record before dispatch. Block dispatch if persistence fails. Restore evidence after refresh,
  navigation, expiry, sign-in and admin-gate unmount. Never store credentials.
- Validate response shape and item correlation. Persist successful siblings, returned catalog IDs and
  confirmed item failures independently, including across batches. A valid move response confirms its
  reported IDs; its count includes already-at-destination items.
- Classify documented rejections and verified item rollbacks as confirmed failures. Preserve unknown
  outcomes after dispatch timeout, disconnect, cancellation, malformed/truncated response or unclassified
  server failure. Never automatically replay an unknown submission.
- Revalidate original tenant, authorization and destination UUID, then use authoritative book/album detail
  and applicable wishlist reads to report current state. Do not infer submission causation from matching
  placement, absent membership, a current 404 or title/ISBN/barcode matches. Lost generated-ID imports
  may remain unresolved. `client_item_id` is correlation only.
- Retain the original evidence when reconciliation is inconclusive. Require explicit confirmation for a
  new submission, warn about duplicate/repeated effects, and recheck destination and placement guards.
  Destination changes require deliberate selection.

## Acceptance criteria

- UUID submissions survive rename/name reuse and reject deleted or wrong-tenant destinations without name
  fallback. Existing media, membership, wishlist, Stash, reservation and read-only guards remain effective.
  Bulk move remains atomic and imports retain ordered per-item results.
- A failed storage write sends no mutation. Reload, navigation and sign-in restore unknown submissions and
  successful siblings without sending another mutation.
- Tests cover partial imports, lost responses, later-batch failure, malformed results, trusted rejection,
  unknown 5xx, authentication expiry, conflicting draft destinations and explicit new submissions for
  book and album intake and book bulk move as applicable.
- Reconciliation distinguishes current state from historical causation and leaves inconclusive outcomes
  unresolved. No automatic replay or new backend mutation-status/idempotency infrastructure is introduced.

## Out of scope

Other contextual writers are not UUID-enabled by this contract. Keep their existing workflows independent.
Physical session retry, map freshness, publication and hardware recovery remain later-phase work.
