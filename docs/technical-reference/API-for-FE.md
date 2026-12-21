# API for Frontend (supplementary)

Backend **1.2.8** is the current contract (`ci/VERSION` / OpenAPI `info.version`). Shipped surfaces include album
catalog CRUD with permanent deletion, people/genre catalogs (shared `people` for book contributors and album credits),
circulation (checkout / check-in / mark-played), Discogs/MusicBrainz lookup, private artwork get/upload/delete/refetch,
album bulk lookup/import, album collection membership, hostname-scoped multi-tenant routing (`X-Forwarded-Host`, with
`shade` remapped to tenant `andy`), `/library` setup and settings, `/quotes` tenant Home quote library, `/works`
identity corrections, `/catalog` resolve and recent-additions, book bulk and single-item availability, mark-unread,
dashboard book analytics, loan borrower PATCH, and returned-loan feedback. Existing book, wishlist, and loan response
shapes remain stable aside from additive fields noted below (`work_id`, `borrower_rating`, `feedback_present`,
`isbn_not_applicable`, dashboard analytics keys, and album dashboard/loan fields) and the people/contributor reshape
(`/people`, per-role book contributor lists, album `person_ids`). Full schemas and authenticated paths live in the
regenerated `openapi.json`.

Tenant viewer and administrator access (shipped)

- A shared tenant URL opens in viewer mode. With `X-Forwarded-Host` set to that tenant, viewers may use the public
  catalog reads: book and album lists/details, cover/artwork retrieval, recent additions, Top Five Categories
  (`GET /catalog/top-categories`), shelves, categories, people, genres, collections, and wishlists.
  Do not send a global
  secret for viewer browsing. All other tenant routes, including every mutation and management/private read, return
  **403** without administrator access.
- Bootstrap an administrator password once with `POST /auth/bootstrap` and the legacy global Bearer secret. This is
  deliberately a transition-only operator action; it is rejected after a password exists. Use
  `POST /auth/sign-in` with `{ "password": "..." }` and the tenant host to obtain a tenant-bound persistent
  Bearer session. Persist the returned token and `expires_at` in browser storage suitable for a private household
  device; the default bounded lifetime is 30 days. Never persist the password.
- `POST /auth/sign-out` requires the current Bearer session and revokes all issued administrator sessions for that
  tenant. On its 204 response, the frontend must also delete its stored token and expiry. A missing, expired, or
  previously revoked session returns 403.
- `POST /auth/change-password` requires the current tenant admin token plus `current_password` and `new_password`.
  It invalidates every outstanding admin token for that tenant. Credentials are tenant-bound and cannot authorize a
  request using another tenant host. Failed sign-ins are rate-limited; show the generic failure without logging values.

Catalog image search (shipped)

- `POST /catalog/search-image` accepts one JPEG, PNG, or WebP multipart field named `image` (maximum 5 MB). It does
  not retain the image or query history. The result supplies normalized OCR `recognized_text` and ordered typed
  catalog `candidates` (`media_type`, `item_id`, `title`, `matched_fields`, and `score`). Treat candidates as
  suggestions rather than an automatic physical-copy match. Empty OCR and no-match results are successful responses
  with an empty list. Invalid images return 422; OCR provider failures and timeouts return 502 and 504 respectively.

Book checkout email notifications (shipped)

- `POST /books/{book_id}/checkout` accepts an additive, optional `borrower_email` field. Omit it or send JSON `null`
  to preserve the existing checkout behavior. A supplied address is trimmed, its domain is lowercased, and blank or
  invalid values return **422** before a book or loan is changed.
- When a valid address is supplied and SMTP is configured, the backend sends a best-effort checkout confirmation for
  that book. The request still returns the usual **200 BookRead** response even if email delivery is disabled or fails
  after checkout commits; the frontend must not show a checkout failure or retry the checkout in that case.
- The email address is not stored or returned in `LoanRead`. Do not treat it as a reusable borrower profile field.
- This notification applies only to book checkout. Album checkout, due-date reminders, returns, and resend controls are
  not part of this API contract.

Home quotes and discovery (shipped)

- Authenticated `/quotes` is the tenant-owned Home quote library. `GET /quotes` returns the full ordered list as
  `{items, total}` (no pagination). Each row has per-quote `enabled` (default true on create; PATCH may flip it, but
  JSON null `enabled` is **422**). Empty lists and all-disabled lists still return **200**; the frontend should treat
  those successful empty/disabled outcomes as "use checked-in built-in Home quotes," and treat transport or non-2xx
  failures as the same safe fallback. There is no `library_settings` flag to disable the Home quote area.
- Quote fields are `text`, `author`, nullable `context`, and `enabled` (presentation casing after trim on text fields).
  Markup-looking content is inert plain text. Duplicate `lower(trim(text))` within a tenant is **409**
  `"Quote text already exists"`. Blank or whitespace-only `context` when supplied is **422** (do not coerce blank to
  null). Create always appends; reorder only via `PUT /quotes/order` with every current ID exactly once (duplicates or
  incomplete ID sets are **422**). `POST /quotes/restore-defaults` replaces the library with the seed rows from
  `sql/<tenant>/0197-quotes.sql` (same content ported from the former frontend `HOME_QUOTES` pool). Missing/invalid/
  empty tenant seed files surface as **500** operator failures, not client validation errors.
- After create/update/delete/reorder/restore, invalidate any client cache of the quote list for that host. Quote IDs
  are stable until restore replaces the set.
- Home discovery modules use ordinary catalog queries, not quote feed tables:
  - New Additions: `GET /books?sortBy=creationDate&sortOrder=desc` (do not use `GET /catalog/recent-additions` here)
  - New Releases: `GET /books?sortBy=publicationDate&sortOrder=desc`
  - Current Reading: `GET /books?status=reading`
  - Staff Picks: the dedicated Collection named `Staff Picks` (seeded for every allowlisted tenant), via existing
    collection membership routes

Album circulation (shipped)

- Album create/read/update include `status` (`available`, `on_loan`, `display_only`), `is_played`,
  `completion_date`, and `review`. New albums default to available, not played, with null completion/review.
  PATCH omission preserves these values; null status/is_played is 422. Null completion_date/review clears them.
  Albums have no `reading`, `reserved`, or TBR automation. Played state is independent of circulation status.
- POST `/albums/{album_id}/checkout` uses the existing required `CheckoutRequest`: borrower is required (1-255
  characters); checked_out_at, due_at, notes are optional. Omitted/null checked_out_at defaults to now.
  Returns 200 AlbumRead, creates a loan with album_id set and book_id null, and sets status to on_loan.
  Display-only albums return 412 `Album is display only`; an active loan or on_loan status returns
  409 `Album is already checked out`. Use circulation endpoints to open/close loans; editing status alone
  does not create or complete loan history.
- POST `/albums/{album_id}/checkin` requires `CheckinRequest` with `rating` from 1 through 5; `returned_at` remains
  optional and defaults to now. It closes the active album loan, records feedback, and returns 200 AlbumRead with
  status available. No active loan returns 409 `Album is not checked out`.
- POST `/albums/{album_id}/mark-played` requires a body (`{}` is valid), sets is_played=true and returns
  200 AlbumRead. Optional fields are completion_date, rating (1-5 or null), review. Omitted fields preserve
  their values, except a missing completion_date defaults to today (UTC) if none exists. Explicit null clears
  each optional field. This action never changes status or loan history. PATCH is_played=false marks unplayed.
- All three routes use existing Bearer auth (403 if unauthorized); malformed album IDs return 400 and missing
  albums return 404 `Album not found`. Deleting an album also removes its loan history, so circulation operations
  subsequently return 404.
- GET `/loans?album_id=...` or `?media_type=album` supplies album history. The unfiltered list also includes it;
  book_id filters exclude album rows. Album times_borrowed counts all its loans, last_borrowed_at is the latest
  checkout, and average_loan_days uses returned loans only (null when none are returned). Book/dashboard
  borrowing counts remain book-only; album loans are reported by the additive `album_borrowing` object. Shelf
  placement and played state are unaffected by checkout/check-in.
- Frontend album forms and actions need these fields/endpoints when album screens are enabled. Existing book forms
  need no circulation-schema changes beyond additive `work_id` / borrower-feedback display. Schema additions that
  require a fresh disposable dev database are not upgraded automatically by `make run` on an existing file.

Album behavior and frontend integration

- Viewer-accessible album reads are GET `/albums`, GET `/albums/{album_id}`, lookup, and artwork retrieval. POST,
  PATCH, DELETE, and artwork writes require an administrator. Create returns 201; delete returns 204; read/update
  return `AlbumRead` (includes required
  boolean `artwork_present`, plus `work_id` and
  `borrower_rating`).
- Create requires `title` and nonempty ordered `person_ids`. Resolve/create people and genre catalog records
  first. `genre_ids` and `tracks` default to empty arrays; `media_format` defaults to `unknown`
  (other values: `vinyl`, `cd`, `cassette`, `other`). Identifiers are optional; barcode has no checksum validation.
- Omit or send null `shelf_name` on create for an unshelved album. List inner-joins shelf membership and omits
  unshelved albums. Detail represents their shelf as `unknown`; that string alone cannot distinguish an
  unshelved album from actual membership on the system `unknown` shelf. Book placement fields are unchanged.
- PATCH omission preserves fields and child lists. Sending `person_ids` replaces album credits and requires
  at least one ID. Sending `genre_ids` or `tracks` replaces the whole list; `[]` clears it. Null child lists,
  null title/media_format, and null shelf_name are 422. Optional scalar fields can be cleared with null.
  Duplicate or unresolved person/genre IDs are 422, with field-linked details.
- Tracks require `track_number` and `title`; `disc_number` defaults to 1. Numbers must be positive and each
  disc/track pair unique. Optional `person_ids` defaults to `[]`; duration is a string of at most 31 characters.
  Submit the entire edited track list. Replacement creates new `album_track_id` values, so clients must use
  the returned IDs. Responses order tracks by disc/track number and artists/genres by persisted position.
  Album and track credit reads keep the product field name `artists` but each credit uses `person_id`.
- GET `/albums` returns `{items, total}`. `artist`, `title`, `barcode` are substring filters; blank values
  return 400. `search` is a case-insensitive title-or-artist substring filter: it matches album titles, album
  credits, and track credits. It composes with every supplied precise filter using AND; its own title/artist matches
  use OR. Repeat `genre_id` to require every supplied genre (intersection semantics); malformed IDs return 400 and
  unknown IDs return 404. `media_format` matches the enum exactly. Artist search matches first name/surname on either
  album or track credits, without duplicate albums; album-level matches always precede track-only matches.
  Sorts are `artist` (default, first album credit surname then first name), `title`, `releaseDate`,
  `creationDate`; `sortOrder=asc|desc` defaults to asc, with stable ascending album_id ties. Null sort values
  sort last. No shelf sort. Supply both `skip` and `take`, or neither; skip >= 0, take >= 1.
- DELETE permanently removes the album, local artwork, album-specific credits/genres/tracks, shelf and
  wishlist/collection memberships, and loans (including loan feedback through its cascade). Collection ordering is
  compacted. Shared people, genres, and works remain. Subsequent album-specific operations, including repeat DELETE,
  return 404.
- Shelf and collection membership is exclusive by media type, including system shelves.
- Existing book forms must exclude `removed` from every shelf picker (including bulk import, move, and Stash
  apply). Manual book/album placement there returns 400. GET `/shelves` remains the same array shape, with
  `removed` included. Shelf deletion returns 409 if either books or albums remain. System shelves cannot be
  created, renamed, or deleted by clients. Handle 412 by showing the server detail and preserving form input:
  `A book cannot be placed on an album shelf`, `An album cannot be placed on a book shelf`, or
  `Books cannot be added to an album collection`, or `Albums cannot be added to a book collection`. Empty shelves
  accept either type; there is no media_type field on the shared shelf catalog.
- An album on a wishlist cannot be assigned a shelf (412: `The album must be removed from the wishlist before
  it can be placed on a shelf`). Album wishlist membership uses POST `/wishlists/{wishlist_id}/albums`, DELETE
  `/wishlists/{wishlist_id}/albums/{wishlist_item_id}`, and the mixed GET `/wishlists/{wishlist_id}/items`.
  Collection membership HTTP supports media-specific book and album routes; deleting a collection clears either
  type of membership. Empty collections are untyped; mixed membership returns 412.
- Album reads include `times_borrowed`, `last_borrowed_at`, `average_loan_days` from album loans only, plus
  `artwork_present` and `work_id` / `borrower_rating`. Album dashboard summary/breakdown fields and album wishlist
  membership routes are shipped. Albums never appear in GET `/books`. Album UI is needed to use the album
  resource; the existing book UI needs the shelf/error handling adjustments above plus additive `work_id` /
  borrower-feedback fields when those screens are shown. Regenerating client types alone does not implement those
  behaviors. Clients generated from this 1.2.8 contract remain compatible with the existing book UI if they ignore
  album routes and album-only fields until album UI is enabled. There is no separate handoff document.

People/genre catalog behavior

- `/people`: GET returns unpaginated `{items, total}`, ordered by surname, first name, then `person_id` (name
  ordering is case-insensitive). POST creates with 201; GET/PATCH/DELETE `/people/{person_id}` read, update, or
  delete. `in_use=true` restricts the list to people referenced by any book contributor role or by album/track
  credits. Person records have `person_id`, `first_name`, `surname`, nullable unique `open_library_key`,
  `created_date`, and `updated_date`.
- People create requires surname, optional first_name, and optional `open_library_key`. Names trim and allow at most
  255 characters; blank first_name becomes null. PATCH preserves omitted fields and permits clearing first_name or
  `open_library_key` with null. Null/blank surname is 422. Duplicate display names are allowed: identify rows by
  UUID, not their display name. Non-null `open_library_key` values are unique.
- `/genres`: GET returns a plain unpaginated array ordered by name, then genre_id. POST creates with 201;
  GET/PATCH/DELETE `/genres/{genre_id}` read, update, or delete. `in_use=true` lists only assigned genres.
  Records have `genre_id`, `name`, `slug`, `created_date`, and `updated_date`. POST requires name and slug;
  PATCH preserves omitted fields. Null/blank values are 422. Names trim/collapse whitespace; slugs trim/lowercase;
  both allow at most 255 characters. Slugs must be supplied; the backend does not generate them from names.
- Genre duplicate name/slug returns 409 (`Genre name already exists` / `Genre slug already exists`). Referenced
  deletion returns 409 (`Person is referenced by one or more books or albums` / `Genre is assigned to one or more
  albums`). Remove memberships before deleting a referenced catalog row. Successful deletion is 204.
- Unresolved `/people/{person_id}` returns 404. Genre malformed GUIDs return 400; unknown GUIDs return 404,
  matching categories. These catalogs use the existing Bearer authentication and database scope.
- There is no separate `/authors` or `/artists` catalog. Book forms resolve/create people and send ordered
  `author_ids` / `illustrator_ids` / `editor_ids` / `translator_ids`. Album forms resolve/create the same people
  rows and send ordered `person_ids` / `genre_ids` to album create/update.

Regenerate clients from `openapi.json`. Album and work/feedback contract additions do not require activating every
corresponding UI surface at once; runtime changes are needed only for the screens that consume those fields.
Coordinate deployment with the matching frontend. Schema or seed changes follow `docs/technical-reference/DB-updates.md`
(host backup, stage SQL into `sql/`, recreate databases); there is no application migration runner.

## Household reader analytics (shipped)

- `GET /dashboard` returns `reader_analytics`, ordered owner first and then by household-profile creation order. The
  endpoint does not take an active-reader or `profile_id` selector. Each module is personal to its `profile` and has
  its own `reading`, `listening`, and `pages_turned` metrics.
- Each `reader_analytics` item also provides `books_read_by_year`, `pages_read_by_year`, and
  `books_read_by_category`, using the typed `{key, count}` `DashboardCountBucket` shape. Arrays are always present
  and are `[]` when the reader has no matching history. Completion timelines omit a read record with no completion
  date; page totals also omit completed books whose page count is unknown. Category totals count a completed book once
  for each assigned category and omit uncategorized books.

Paths, methods, status codes, request/response schemas, and enums live in `openapi.json`. Live `/openapi.json` and
`/docs` match the running app; a drift test keeps the checked-in file equal to what the app generates.

This document covers behavior and frontend guidance that OpenAPI does not fully express. Do not duplicate schema
or route tables here. Prefer this document (and live router/detail strings) when OpenAPI is incomplete for a
shared status code, or when a schema shows null as allowed but validators reject it at runtime.

## Identifier and loan contract (shipped)

Book responses and the exact-ID query use `book_id` (not `id`); book route path parameters use `{book_id}`.
Wishlist membership reads and PATCH/DELETE paths use `wishlist_item_id` (not `wishlist_book_id`). Read models
include both nullable `book_id` and `album_id`; book-specific wishlist routes only return book rows, while the mixed
items route returns both kinds. Update frontend property access and regenerated clients together; no old-name aliases
are provided.

Loans expose exactly one non-null `book_id` / `album_id`. The loan's own identifier remains `id`. `PATCH /loans/{id}`
accepts `{ "borrower": "Corrected Name" }` and returns the updated loan. The borrower is required, trimmed, nonblank,
and at most 255 characters; both active and returned loan history may be corrected. `GET /loans` accepts
`book_id`, `album_id`, and `media_type=book|album`, combined with AND semantics. Valid conflicting filters return an
empty list; unknown catalog IDs return **404**, malformed GUIDs and invalid `media_type` return **400**. Filtered
`total` uses the same predicates as `items`. Book stats and the dashboard's existing `borrowing` object exclude album
loans; album loans are reported separately by `album_borrowing`.
Wishlist membership supports both typed catalog kinds. Duplicate book or album add returns **409**; refresh membership
instead of retrying as a new add. Different wishlists may contain the same catalog item.

Fresh disposable development databases use shared DDL plus optional staged tenant seeds under `sql/`, or
`make add-tenant` for empty schema-only DBs. Schema-bearing releases follow `docs/technical-reference/DB-updates.md`:
host timestamped backups, manually stage SQL into `sql/`, then delete and recreate databases on deploy. There is no
application restore API, and bootstrap does not upgrade an existing database file in place.

Default local base: `http://127.0.0.1:8000` (server root; no `/api` prefix)

## Auth

Viewer mode is the default for a shared tenant URL. No Bearer credential is needed for `GET /books`,
`GET /albums`, their lookup/detail/image reads, `GET /catalog/recent-additions`, `GET /catalog/top-categories`,
`GET /shelves`, `GET /categories` (and a category detail), `GET /people` (and a person detail), `GET /genres`
(and a genre detail), and all read-only collection and wishlist routes. Those viewer requests still require
`X-Forwarded-Host` for a valid tenant.

Every other business route requires a tenant-bound administrator Bearer credential and returns **403**
`{"detail": "Administrator access is required"}` when it is missing, invalid, expired, or issued for another tenant.
Obtain a credential through `POST /auth/sign-in` with `{ "password": "..." }`; it returns `access_token`,
`token_type: "bearer"`, and `expires_at`. Send it as `Authorization: Bearer <access_token>` and persist it with its
expiry on a private household browser; do not persist the password. Sessions are bounded to 30 days by default.
`POST /auth/sign-out` requires that Bearer session, revokes all administrator sessions for the tenant, and returns
204. Delete the locally stored token and expiry after that response or after any 403.

`POST /auth/change-password` requires the current admin token and `current_password` / `new_password`; it invalidates
all current tokens for that tenant. `POST /auth/bootstrap` is a one-time compatibility-only operator endpoint: it
requires `Authorization: Bearer <API_SECRET_KEY>` and refuses a tenant that already has an admin password. Do not use
the shared API secret for ordinary frontend requests.

Public infrastructure routes remain `GET /health`, `GET /ready`, `GET /version`, and FastAPI's generated docs/OpenAPI
routes (`/docs`, `/redoc`, `/openapi.json`, `/docs/oauth2-redirect`). `GET /ready` is hostname-scoped; the others do
not require tenant context.

There is no dedicated token-verification endpoint. Use `GET /health` for startup reachability only (unauthenticated;
does not touch the database). Use `GET /ready` when the UI needs to know the database connection is usable; failure
returns **503** with `Retry-After: 1`. Missing/unknown/empty tenant host context returns **400** (same strings as
protected routes). OpenAPI currently under-documents those `/ready` failure codes; prefer this section and the
error table. Use `GET /version` when the UI needs the running API release string (same value
as `ci/VERSION` and OpenAPI `info.version`); do not treat it as a health probe. Learn whether credentials are accepted
from the first administrator-only request you need (e.g., `GET /dashboard`); a **403** means administrator access is
missing or invalid.

## CORS

Default allowed origins are the local Vite origins http://localhost:5173 and http://127.0.0.1:5173, plus
http://andy.localhost:5173, http://dalmo.localhost:5173, http://jamie.localhost:5173,
https://shade.library.spir.es, https://dalmo.library.spir.es, and https://jamie.library.spir.es. For a deployed
frontend, set CORS_ORIGINS to a JSON array of exact origins (scheme, hostname, and port; no path or trailing slash),
for example:

CORS_ORIGINS=["https://shade.library.spir.es","https://dalmo.library.spir.es","https://jamie.library.spir.es"]

CORS does not replace authentication. The middleware handles browser preflight; frontend code should not send
OPTIONS manually. Allowed request headers are Authorization and Content-Type.
Content-Disposition is exposed so image download filenames from cover/artwork FileResponses are readable from
JavaScript. Credentialed CORS (cookies) is disabled. A disallowed origin can still reach the server, but browser
JS cannot read the response.

The trusted reverse proxy must set `X-Forwarded-Host` to the public library hostname. The backend lowercases its
leftmost label, remaps `shade` to tenant `andy` (`HOSTNAME_TENANT_ALIASES`), and accepts the result only when
allowlisted in `data/tenants.cfg`. Browser code must not set this proxy-owned header. Missing or unknown host
context returns **400** `Invalid or unknown library host`; an explicitly empty header returns **400**
`X-Forwarded-Host must be a non-empty string`. Authentication failures take precedence on protected routes.
`Library-Username` is not allowed by CORS and is not used for routing.

## Error and validation semantics

| Status | Meaning beyond the OpenAPI label |
| --- | --- |
| **400** | Malformed or empty GUID on book path `{book_id}` (GET / PATCH / DELETE / checkout / check-in / mark-read / mark-unread / availability / cover get/upload/delete / borrower-reviews); malformed or empty GUID on album path `{album_id}` (catalog / artwork / circulation / borrower-reviews); malformed or empty GUID on quote path `{quote_id}` (GET / PATCH / DELETE `/quotes/{quote_id}`); malformed or empty GUID on loan reads (`GET /loans/{id}` path, feedback PUT/DELETE, or `book_id` / `album_id` query); invalid `media_type`; blank album list filters (`search`, `artist`, `title`, `barcode`); invalid `sortBy` or `sortOrder` on `GET /books` or `GET /albums`; remaining path and query validation follows OpenAPI. |
| **403** | Missing or invalid Bearer token |
| **404** | Missing or deleted album on GET / PATCH / DELETE / artwork / circulation / borrower-reviews (`"Album not found"`); no local album artwork on `GET /albums/{album_id}/artwork` (`"Album artwork not found"`); unknown Shade item on `POST /catalog/resolve-code` (`"Physical item not found"`); remaining missing-resource behavior follows OpenAPI. |
| **409** | Checkout when already on loan (book or album); check-in with no active loan (book or album); loan feedback PUT when the loan is still active (`"Feedback requires a returned loan"`); artwork refetch conflict when owner upload would be replaced without `replace_owner_upload`, or when the album's MusicBrainz Release ID changes during refetch; duplicate catalog/membership cases follow OpenAPI. |
| **412** | Checkout when loans are disabled or an item is display-only; shelf/wishlist placement guards; and media-type conflicts. Exact response details follow OpenAPI. |
| **422** | Body/query validation; invalid ISBN; invalid rating/pages; omitted mark-read or mark-played body; book `completion_date` date-only values or read-state sync conflicts (`is_read` / `completion_date`); unsupported wishlist membership status; blank `shelf_name` on book create; JSON null `shelf_name` or `category_ids` on book update (omit those fields instead); null or blank shelf `common_name` on shelf create/update; empty or duplicate `book_ids`, or null / blank / overlong `shelf_name`, on bulk shelf move; blank collection name on create/update; non-positive `order_num` on collection add/reorder; invalid/blank category/genre name or slug; invalid/blank person surname or overlong name fields; empty/duplicate `author_ids` on book create/update, or null `author_ids` on update; null or duplicate optional role ID lists (`illustrator_ids` / `editor_ids` / `translator_ids`); empty/duplicate `person_ids` on album create/update when supplied; empty items, duplicate `client_item_id`, or more than 50 items on bulk lookup/import; album bulk lookup item without exactly one of `barcode`, `discogs_release_id`, or `manual`; per-item book payload supplying `author_ids`, `illustrator_ids`, `editor_ids`, `translator_ids`, `shelf_name`, or `acquisition_source` on bulk import (use request-level `shelf_name` / `acquisition_source` and per-item role arrays such as `authors` instead); per-item album payload supplying `shelf_name` on bulk import; unknown person IDs on book create/update role lists (422 object detail with message such as `One or more people do not exist` and the role field listing missing GUIDs); cover or album-artwork upload rejected (unsupported type, empty file, over 10 MB, or bytes/type mismatch); album lookup without exactly one of `barcode` / `discogs_release_id`; album artwork refetch when the album has no usable MusicBrainz Release ID; wishlist membership PATCH with omitted `notes` or `{}` (send `notes` explicitly); blank supplied quote `context`; null quote `enabled` on PATCH; `PUT /quotes/order` with duplicate or incomplete `quote_ids` |
| **500** | Edge-case unhandled parse of bad stored loan timestamps when borrow statistics run; `POST /quotes/restore-defaults` when the tenant seed file is missing, invalid, or empty (`"Default quote seed is unavailable"` / `"invalid"` / `"empty"`) |
| **502** | Metadata provider transport/5xx failure on `GET /books/lookup`; final provider failure on `GET /albums/lookup` after Discogs barcode failover is exhausted or when an explicit Discogs release ID / MusicBrainz path fails (bulk book and album lookup use per-item `provider_failure` with HTTP 200 instead); album artwork refetch provider or storage failure |
| **503** | `GET /ready` or SQLAlchemy connection-pool exhaustion (`{"detail": "Database is temporarily unavailable"}` with `Retry-After: 1`) |
| **504** | Metadata provider timeout on `GET /books/lookup`; final provider timeout on `GET /albums/lookup` under the same Discogs/MusicBrainz rules as **502** (bulk book and album lookup use per-item `provider_timeout` with HTTP 200 instead); album artwork refetch timeout |

`POST /catalog/resolve-code` accepts a trimmed `value` and optional `active_media_type` (`book` or `album`). A
well-formed Shade label that is unknown or belongs to another tenant returns
**404** `{"detail": "Physical item not found"}`. Malformed/unsupported Shade codes and unsupported commercial
identifiers return **422**. Supported commercial identifiers return **200** with zero or more typed candidates;
`active_media_type` restricts commercial matching and does not override the media type encoded in a Shade label.
Candidate `checkout_eligible` accounts for active loans, item lifecycle, availability override requirements, and the
tenant's loan setting.

`GET /catalog/recent-additions` returns the same typed summaries newest-first across owned books (shelved or stashed)
and shelved albums. It defaults to 10 results and accepts `take` from 1 through 50. Unshelved/wishlist-only catalog rows
are excluded. Equal creation timestamps order by media type and then item UUID,
both ascending.

Explicit API errors use string `detail`. FastAPI framework validation uses the usual detail array. Invalid ISBN
lookup is a special case: 422 with string detail because the route raises that error explicitly.

Request models ignore unknown JSON properties. Date and timestamp fields are plain strings -- the API does not
validate format, timezone, ordering, or calendar correctness. Clients should still send dates as YYYY-MM-DD and
UTC timestamps as ISO 8601 (e.g., 2026-08-08T10:00:00.000Z), because borrowing statistics parse them as datetimes.
Malformed stored loan timestamps can later cause an unhandled 500 when those statistics run.

There are no WebSocket, SSE, subscription, or push endpoints. Non-JSON binary responses today are
GET /books/{book_id}/cover (image bytes) and GET /albums/{album_id}/artwork (image bytes). Cover
and artwork resolution, including Open Library ISBN fallback and Cover Art Archive refetch, happens server-side
behind the authenticated endpoints.

List endpoints (GET /books, GET /albums, GET /loans, GET /wishlists, GET /wishlists/{wishlist_id}/books,
GET /wishlists/{wishlist_id}/items, GET /collections, GET /collections/{collection_id}/books,
GET /collections/{collection_id}/albums, GET /books/{book_id}/borrower-reviews,
GET /albums/{album_id}/borrower-reviews, and GET /dashboard/incomplete-metadata/books) support
optional offset/limit pagination. Send both skip and take
together, or omit both for the full filtered result set. When paginated, total is still the count of all rows
matching filters (not the page size). GET /books defaults to `placement_state=shelved`, so stashed and unshelved
(wishlist-only) books are omitted unless their exact placement state is requested; item and count queries use the
same placement predicate. Partial params (skip only or take only), negative
skip, or non-positive take return 400.

GET /people and GET /quotes also return an `{ "items", "total" }` envelope but do not accept `skip` or `take`.
`GET /people` returns the full catalog ordered by surname, first name, then `person_id`. Optional `in_use=true`
limits the list to people referenced by any book contributor role or by album/track credits. `GET /quotes` returns
the full ordered quote library (position ascending); see Home quotes above.

GET /shelves, GET /categories, and GET /genres are not paginated list envelopes: each returns a plain JSON array.
Book lifecycle (behavioral)

Loan status and reading status are independent of delete:

available --checkout--> on_loan --check-in--> available
unread --mark-read--> read
read --mark-unread--> unread
active --DELETE--> gone (hard delete; no restore)

DELETE /books/{book_id} is permanent. It removes the book row, dependent wishlist/collection memberships, category
links, shelf membership, book_contributors rows, loan rows, and any on-disk cover file. A second delete or any
read/write route for that id returns **404** `"Book not found"`. After delete, the same catalog fields may be used to
create a new book (new `book_id`).

Delete is allowed while the book is checked out; associated loan rows are removed with the book.

Prefer dedicated endpoints over reproducing their effects with PATCH:

    checkout / check-in / mark-read / mark-unread / availability / lookup / bulk lookup / bulk import /
    bulk shelf move / bulk stash or apply / cover upload or delete

PATCH bumps updated_date via a SQLite trigger when the handler does not set it explicitly (the column still
changes on successful update). Do not send null for DB-required fields such as title, is_read, or
status. Books no longer store free-form author/illustrator/editor text: create/update use per-role person ID lists
(`author_ids`, `illustrator_ids`, `editor_ids`, `translator_ids`), while reads return structured
`authors` / `illustrators` / `editors` / `translators`. Do not set covers through create/update JSON --
cover_image_path is read-only on BookRead; use PUT / DELETE /books/{book_id}/cover. Category membership is replaced
only when category_ids is present: omit category_ids to preserve existing memberships, send [] to clear all
memberships, or send a list of category GUIDs to replace them. JSON null category_ids on update is 422 (OpenAPI may
still show null as a schema option). shelf_name must not be JSON null on update (422); omit the field to leave
membership unchanged.
Assigning shelf_name on create or update returns 412
{"detail": "The book must be removed from the wishlist before it can be placed on a shelf"} when the book is on
any wishlist; remove the membership with DELETE /wishlists/{wishlist_id}/books/{wishlist_item_id} first (then
assign via PATCH or bulk shelf move). Stashed books return 409 from ordinary PATCH or bulk shelf move; use
POST /books/bulk/apply-stash instead.

Books expose `placement_state` (`shelved`, `stashed`, or `unshelved`). `shelf_name` maps to
`shelves.common_name` and is populated only for `shelved`, including the real system shelf `unknown`;
it is JSON null for `stashed` and `unshelved`. `previous_shelf_name` is populated only for a stashed book while
its source shelf still exists. Create may omit shelf_name to leave the book with no books_shelves membership (required for wishlist
add). Incoming names are trimmed then lowercased (max length 32 after trim). Unknown names return 400 on
create/update / bulk shelf move. JSON null shelf_name on create is treated as omitted. shelf_name must not be JSON null on update
(422); omit the field to leave membership unchanged. See Shelves for list and catalog CRUD behavior.

Book and album reads also expose an additive nullable `shelf` object with `shelf_id` (the stable UUID) and
`common_name` (the current display label). Stashed book reads expose the source as `previous_shelf` with the same
shape. Retain `shelf_name` and `previous_shelf_name` during the frontend transition. Use `shelf_id` for selected
values, React keys, and durable navigation; display `common_name`. The current write and filter contract remains
name-based, so continue submitting `shelf_name` until a later additive ID-write contract is published.

Books default to author ascending (sortBy=author, sortOrder=asc when omitted). Allowed sortBy values:
author, title, creationDate, publicationDate, shelf. Shelf sorting is lexical on shelves.common_name. The
`publicationDate` sort uses the normalized partial publication date as its primary value and honors `sortOrder`;
this supports a bounded owned-book New Releases query through the ordinary `skip`/`take` contract. Allowed
sortOrder values are asc and desc. Invalid values return 400. Every other primary sort uses publication_date
ascending as its secondary key, regardless of the primary direction. Partial ISO dates are interpreted at their
earliest date
(`YYYY` as January 1 and `YYYY-MM` as the first of that month); null, blank, and unparseable values sort after
valid dates. Book book_id ascending is the final stable tie-breaker, keeping paginated pages consistent. The previous
implicit title sort is no longer the default; pass sortBy=title when title order is required.

People are normalized catalog rows shared by book contributors and album/track credits. Each person has stable
`person_id`, nullable `first_name`, required `surname`, nullable unique `open_library_key`, `created_date`, and
`updated_date`. Book contributor membership is stored in `book_contributors` with role Author / Illustrator /
Editor / Translator and preserves order within each role. BookRead exposes four structured arrays of person
objects: `authors`, `illustrators`, `editors`, and `translators`.

Load/reuse people through the authenticated people catalog:

    GET /people -- list all people as `{ "items": [...], "total": <int> }` (no `skip`/`take`); ordered by

    surname, first name, then `person_id`. Optional `in_use=true` returns only people referenced by any book

    contributor role or by album/track credits.

    POST /people -- create a person; returns 201.

    GET /people/{person_id} -- read one person.

    PATCH /people/{person_id} -- partially update name and/or `open_library_key`.

    DELETE /people/{person_id} -- delete an unreferenced person (204); referenced people are rejected with

    409 {"detail": "Person is referenced by one or more books or albums"} rather than removing memberships.

Book create requires `author_ids` with at least one `person_id`, plus optional `illustrator_ids` / `editor_ids` /
`translator_ids` (default `[]`). Book update replaces a role only when that role's `*_ids` list is present; omit a
list to preserve that role. Role ID lists may not be null or contain duplicates; `author_ids` may not be empty;
optional roles clear with `[]`. Order in each submitted ID list is preserved in membership and returned book data.
The same person may occupy multiple different roles on one book, but not twice in the same role.

The author filter on GET /books remains a text search for frontend convenience, but it searches normalized Author-role
names (case-insensitive substring over first_name + surname via `book_contributors`). Author sorting uses the
first-listed Author-role person's surname and then first name.

ISBN metadata lookup remains deliberately non-mutating. GET /books/lookup returns person-shaped draft lists per role
(`authors`, `illustrators`, `editors`, `translators`) and does not create `people` rows. Before POST /books, the
frontend must resolve/reuse matching people or create them with POST /people, then submit their GUIDs as the role
`*_ids` lists.

Path {book_id} must be a GUID: 400 when empty or malformed (including legacy spreadsheet codes
like SL-0001); 404 when the GUID is well-formed but the book is missing or has been hard-deleted.
Deleted books return 404 on checkout, check-in, mark-read, mark-unread, availability, PATCH, bulk shelf move,
borrower-reviews, and cover get/upload/delete as well as on GET /books/{book_id} and a second DELETE.

Optional filters on GET /books form one composable catalog-query surface. Different filter types use AND
semantics: a book must satisfy every supplied predicate. Filters compose with all supported
sorting modes, and skip / take pagination. No matches return an empty BookList
(items: [], total: 0), not 404. When paginated, `total` remains the full number of matching rows for the active
placement filter before pagination (item and count queries share the same placement predicate).

Text filters:

    isbn retains literal substring matching against stored isbn13 and is not normalized like create/lookup.

    author, title, publisher, and acquisition_source use case-insensitive substring matching.

    Blank or whitespace-only text filters return 400.

Exact/state filters:

    book_id matches one exact Book GUID. A malformed GUID is 400; a well-formed GUID with no matching book returns
    an empty BookList, not 404.

    shelf_name matches normalized shelf membership through books_shelves / shelves.common_name; input is trimmed
    and lowercased. An unknown but valid shelf name simply returns no matches. Requires `placement_state=shelved`
    (the default); combining `shelf_name` with `stashed` or `unshelved` returns 400.

    placement_state selects shelved (default), stashed, or unshelved books. Omit it for the default shelved catalog.

    is_read is an exact boolean filter.

    status is an exact Status enum filter; allowed values are defined by OpenAPI.

Numeric ranges are inclusive and either bound may be supplied alone:

    pages_min / pages_max

    rating_min / rating_max

    purchase_price_min / purchase_price_max

Supplying both bounds with the minimum greater than the maximum returns 400.

Publication filtering uses publication_year_min / publication_year_max. Bounds are inclusive and may be used
independently. This operates on the stored publication_date text using its leading year representation.

Date filters accept YYYY-MM-DD values and may use either bound independently:

    purchase_date_min / purchase_date_max

    completion_date_min / completion_date_max

    creation_date_min / creation_date_max

    updated_date_min / updated_date_max

Ranges are inclusive by calendar date. Invalid date syntax is FastAPI 422; an inverted range is 400.
creation_date and updated_date are stored timestamps, so their date bounds cover the requested whole calendar
day.

The following Book data is intentionally not exposed as normal GET /books filters in V1:

    notes and review are free-form prose rather than useful catalog dimensions.

    tags are currently serialized JSON in a SQLite text column; proper tag-membership filtering is not implemented
    as a JSON substring query.

    times_borrowed, last_borrowed_at, and average_loan_days are derived loan statistics rather than persisted
    Book fields.

The filters compose with each other, repeated category_id, pagination, and sorting. When
different filter types are supplied, all predicates must match. No matches return an empty BookList
(items: [], total: 0), not 404. When paginated, `total` remains the count of all matching rows for the active
placement filter before pagination.

Categories are normalized resources rather than a fixed enum. Load the available category vocabulary from
`GET /categories` (viewer-accessible, unpaginated JSON array ordered by `name` then `category_id`; fields in
OpenAPI). Optional `in_use=true` returns only categories assigned to at least one book. Do not hard-code category
names or slugs in the frontend.

Category catalog CRUD uses the same Bearer authentication:

    POST /categories -- create a category; name and slug are required and returns 201 CategoryRead.
    Names are whitespace-normalized; slugs are trimmed and lowercased. Duplicate names or slugs return 409.

    GET /categories/{category_id} -- read one category. Malformed GUID 400; missing category 404.

    PATCH /categories/{category_id} -- partially update name and/or slug; returns 200 CategoryRead.
    Duplicate resulting name or slug returns 409.

    DELETE /categories/{category_id} -- delete an unused category (204). A category still assigned to any book
    returns 409; the API does not silently remove those memberships.

Refresh `GET /categories` after create/update/delete so category pickers and filters remain current. Books expose
their memberships through `categories`, and create/update requests assign memberships with `category_ids`.

GET /books accepts repeated category_id query parameters. One category_id requires membership in that category.
Multiple values use AND/intersection semantics: a book must belong to every requested category to match. For
example, ?category_id=<history-id>&category_id=<fiction-id> returns books assigned to both categories, not books
assigned to either category. Duplicate category IDs return 400
{"detail": "Duplicate category filter"} rather than silently deduplicating. Malformed category GUIDs return
400 ("Invalid category id"). A well-formed but unknown category ID is not an error: it simply yields no
matches (items: [], total: 0).

Category filtering composes with isbn, author, title, pagination, and sorting. When
paginated, total uses the same shelf join and category intersection predicates and remains the count of all
matching rows before pagination.

For alternate-copy lookup, use the existing isbn filter to find copies sharing an ISBN. To look for another
edition of the same work, prefer the item's `work_id` and `GET /works/{work_id}` (or author + title search when
work identity has not been confirmed). Manual merge/split/reassignment lives under `/works`. The frontend should
exclude the current book and prefer status=available when presenting a checkout substitute.
Book covers

multipart upload body; this section covers FE semantics OpenAPI does not fully express.
`GET /books/{book_id}/cover` is viewer-accessible; PUT and DELETE require an administrator. OpenAPI documents the
multipart upload body; this section covers FE semantics OpenAPI does not fully express.
multipart upload body; this section covers FE semantics OpenAPI does not fully express.

BookRead.cover_image_path is an optional filename (for example {book_id}.webp), not a URL and not a
browser-ready path. It is set only by successful PUT /books/{book_id}/cover and cleared by DELETE. Create/update
JSON cannot set it. A non-null cover_image_path means a local file exists for that book; null does not mean "no
cover available" -- GET /books/{book_id}/cover may still return an ISBN-derived cover fetched server-side.

PUT /books/{book_id}/cover:

    multipart form field name is file (required)

    accepted types: JPEG, PNG, WebP only (image/jpeg, image/png, image/webp); max 10 MB; empty bodies and
    bytes that do not match the declared content type are rejected with 422 (string detail)

    success returns 200 BookRead with updated cover_image_path

    replacing a cover deletes any prior on-disk file for that book (including a different extension)

    missing or deleted book → 404 "Book not found"

DELETE /books/{book_id}/cover removes on-disk files and clears cover_image_path (204). Missing or deleted
book → 404.

GET /books/{book_id}/cover response behavior:

    Local uploaded file → 200 with image bytes and matching Content-Type (image/jpeg / image/png /
    image/webp).

    No local file, but the book has isbn13 and Open Library returns a usable cover → the backend fetches the
    image server-side and returns 200 with the image bytes and matching image Content-Type.

    No usable local or ISBN-derived cover → 404 "Book cover not found".

    Missing or deleted book → 404 "Book not found".

Uploaded local covers always take priority over ISBN-derived artwork. Open Library timeout, network failure,
missing artwork, non-200 response, empty response, or non-image response is treated as an unavailable cover and
resolves to the normal 404 cover state. `GET /books/{book_id}/cover` releases its database session after reading
immutable book metadata, before file/provider work. External fetches use a shared asynchronous client,
`COVER_TIMEOUT_SECONDS` (default 3), and `COVER_MAX_CONCURRENCY` (default 5); application shutdown closes the client.

Browser display can use `GET /books/{book_id}/cover` directly in viewer mode. An authenticated fetch is only needed
when the application has a separate image-handling reason:

    200 → response.blob() and an object URL for <img>

    404 → show a placeholder

Do not invent cover URLs from cover_image_path alone. The frontend must not call Open Library directly.

Recommended cover upload: FE picks an image file → PUT /books/{book_id}/cover with FormData field file and Bearer
auth → refresh book state from the returned BookRead (or re-fetch GET /books/{book_id}). On 422, surface the
string detail (type/size/mismatch). After hard delete, cover routes return 404.
Shelves

Shelves are a separate catalog resource. Book placement is membership (books_shelves), exposed to clients as
shelf_name on book create/update/read -- not as a free-form book column.

`shelf_id` is permanent across a rename. The API does not derive or regenerate it from `common_name`, and clients
must not use the visible name as an external or durable identifier.

GET /shelves:

    is viewer-accessible with a valid X-Forwarded-Host; shelf writes require Bearer authentication

    returns an unpaginated JSON array of ShelfRead objects (fields in OpenAPI), not { "items", "total" }

    includes system shelves unknown and removed (exclude removed from every placement picker)

    orders by common_name ascending, then shelf_id ascending

Write routes (same Bearer auth):

    POST /shelves -- create with required common_name (trimmed/lowercased, max 32) and optional
    location / description; returns 201 ShelfRead. Reserved names unknown and removed are 400;
    duplicate common_name is 409.

    PATCH /shelves/{shelf_id} -- update provided fields; returns 200 ShelfRead. Malformed id 400;
    missing 404. System shelves cannot be renamed (400), but location / description may change.
    Rename to a reserved name is 400; rename conflict is 409.

    DELETE /shelves/{shelf_id} -- remove an empty non-system shelf (204). System shelves 400; any
    remaining book or album membership 409 (catalog items are unchanged).

Refresh GET /shelves after create/update/delete so pickers stay current. New common_name values are
immediately assignable on book create/update via shelf_name.

For book forms: load GET /shelves, exclude removed, present common_name values, and submit the chosen name as shelf_name.
Omit shelf_name on POST /books when creating a wishlist-only catalog row (no membership). Omit shelf_name
on PATCH when membership should not change. Assigning shelf_name while the book is on any wishlist returns
412.

GET /books defaults to shelved books. Pass `placement_state=stashed` for Stash or `placement_state=unshelved` for
wishlist-style catalog rows; every existing book filter, sort, and pagination rule composes with this filter.
Combining `shelf_name` with a non-shelved placement state returns 400. GET /books/{book_id} always returns the explicit
placement fields; it no longer synthesizes `shelf_name: "unknown"` for a missing membership.

Dashboard incomplete-shelf / missing_shelf means membership on unknown. Stash is intentional placement and never
counts as missing shelf (see Dashboard below).
Bulk book movement

Use the bulk shelf-move operation documented in OpenAPI when moving an explicit frontend selection of books to one
destination shelf. Do not implement bulk movement by looping over individual PATCH /books/{book_id} requests.

Bulk movement is atomic: the API validates the destination and every selected book before changing any shelf
membership. If any selected book is missing or still belongs to a wishlist, the entire operation fails
and every selected book remains on its original shelf.

The destination uses the same shelf_name rules as ordinary book assignment: surrounding whitespace is trimmed,
letters are lowercased, the normalized value is limited to 32 characters, and unknown shelves are rejected.
The system shelf unknown remains a valid destination.

The request contains explicit book GUIDs only. Duplicate IDs are rejected rather than silently deduplicated. A
malformed GUID uses the normal Books API 400 behavior; a well-formed but missing or deleted book causes the
operation to fail with 404.

A selected book that is already on the destination shelf is valid and is still counted as successfully processed.
The successful response preserves the supplied book order, identifies the normalized destination shelf, and reports
the number of processed books.

If any selected book is on a wishlist, the operation returns 412:

{"detail": "The book must be removed from the wishlist before it can be placed on a shelf"}

The API does not remove wishlist membership automatically. The frontend should surface the failure, allow the
wishlist conflict to be resolved, and retry the bulk move when appropriate.

Stash and apply

Stash is a first-class placement state, not a shelf and not circulation status. A book may be stashed or applied in
any circulation state, including `on_loan`; the operation preserves `status` and active loan rows. Checkout and
check-in also preserve stash placement. Collections remain independent and are unchanged.

`POST /books/bulk/stash` accepts `{ "book_ids": [...] }` with 1--100 unique book GUIDs. Every selected book must
currently be shelved and not wishlisted. The atomic **200** response preserves request order and returns
`stashed_count`, `book_ids`, and `items` containing each `book_id` plus `previous_shelf_name`. A missing book is 404;
an already-stashed or otherwise unshelved book is 409; a wishlist conflict is 412. No selected book changes on error.

`GET /books?placement_state=stashed` is the Stash list. Default author sorting, other book sorts, composable filters,
and paired pagination work normally. Each item has `shelf_name: null` and its provenance in
`previous_shelf_name` (null only if the former shelf was later deleted).

`POST /books/bulk/apply-stash` accepts `{ "book_ids": [...], "shelf_name": "..." }`, also with 1--100 explicit
unique IDs. Every selected book must still be stashed. The destination must be a user shelf: the system `unknown`
shelf returns 412, and a missing shelf returns 400. Any subset may be applied without changing unselected stash rows.
The atomic **200** response preserves `book_ids` and returns `applied_count`, normalized `destination_shelf`,
`destination_preexisting_count`, and `destination_was_occupied`. Occupancy is measured before placement under the
same serialized write transaction; use the response directly for reconciliation rather than issuing a second count.

Adding a stashed book to a wishlist returns 412 `"Stashed books cannot be added to a wishlist"`. Assigning a shelf
to a stashed book through ordinary PATCH or bulk move returns 409
`"Book is stashed; use the stash apply operation"`.
Build Mode (bulk lookup and import)

Build Mode is a shelf-first high-throughput catalog workflow for onboarding a physical shelf at a time. Scan
queues, review UI, session persistence, and which rows are Ready to submit remain frontend responsibilities. The API
provides batch ISBN metadata lookup with catalog classification and per-item import onto one destination shelf.

Do not loop GET /books/lookup or POST /books when POST /books/bulk/lookup and POST /books/bulk/import cover the
same workflow. OpenAPI defines request/response schemas; this section covers FE semantics.

For contextual book and album intake and book bulk move, send the destination `shelf_id` alone. The API also
accepts legacy name-only callers. Never send both selectors. The response includes the resolved `shelf_id`.
Shade records the exact request before dispatch and retains unknown outcomes after interrupted delivery.
Recovery checks current catalog and wishlist state and requires explicit confirmation for a new submission.
Current placement cannot establish whether the original request committed.

Choose the destination shelf before import. The legacy bulk import request carries one shelf_name (trimmed/lowercased,
max 32) that applies to every approved item. Optional acquisition_source at the request level is applied to each
successful create or acquire_wishlist item.

POST /books/bulk/lookup:

    accepts 1--50 items, each { client_item_id, isbn }; duplicate client_item_id, empty items, or >50 items → 422

    always returns 200 with one BulkBookLookupItemResult per request item, in request order (provider failures are

    per-item, not whole-request 502/504 like GET /books/lookup)

    per-item status: found, not_found, invalid_isbn, provider_timeout, provider_failure

    found includes draft (same fields as GET /books/lookup), missing_fields among title / authors / publisher /

    publication_date / pages, normalized isbn13, catalog_state, and catalog_book_ids

    catalog_state: new (no catalog row), owned (shelved), wishlist (unshelved + on a wishlist), unshelved (catalog

    row with no shelf membership and not wishlisted), ambiguous (multiple catalog rows share the ISBN), or null when

    isbn13 could not be determined

    catalog classification runs from the local database even when metadata lookup fails (for example provider_timeout

    can still report catalog_state owned when the ISBN already exists)

POST /books/bulk/import:

    accepts shelf_name, optional acquisition_source, and 1--50 items; duplicate client_item_id, empty items, or >50

    items → 422; unknown shelf_name → 400 before any item is processed

    always returns 200 BulkBookImportResponse with submitted_count, succeeded_count, failed_count, created_count,

    wishlist_acquired_count, and one BulkBookImportItemResult per request item

    items are processed in request order with per-item savepoints: one failure does not roll back siblings

    request-level shelf_name and acquisition_source control placement and shared acquisition metadata; per-item book

    must not supply author_ids, illustrator_ids, editor_ids, translator_ids, shelf_name, or acquisition_source
    (validation_failed)

    each item: client_item_id, action create or acquire_wishlist, optional existing_book_id, allow_duplicate
    (default false), partial book object

    create: book uses an authors array (each entry may use person_id and/or first_name + surname, plus optional
    open_library_key; missing people are created), optional illustrators / editors / translators arrays with the
    same person shape, optional category_ids, and other BookCreate-compatible fields except the reserved ones above;

    rejects ISBN collisions with status already_exists and conflicting_book_ids unless create explicitly sends
    allow_duplicate=true; an allowed duplicate creates an independent physical copy and returns its new book_id

    allow_duplicate=true is valid only for create; acquire_wishlist returns per-item validation_failed with
    error_code unexpected_allow_duplicate

    acquire_wishlist: existing_book_id required; book carries optional BookUpdate-compatible fields; omitted authors /

    illustrators / editors / translators and category_ids preserve existing memberships; removes wishlist membership
    and assigns the request shelf;

    stale_reference when the book is missing, already shelved, or no longer on a wishlist

    per-item status values: created, wishlist_acquired, already_exists, validation_failed, stale_reference,

    persistence_failed; inspect error_code and detail for UI messaging

    duplicate ISBN within one import request: the first unflagged create may succeed; later unflagged creates return
    already_exists and include the earlier row where applicable; every explicitly allowed create succeeds with a
    distinct book_id. Successful allowed creates return an empty conflicting_book_ids array

Recommended Build Mode flow: FE selects destination shelf (and optional acquisition source) → user scans ISBNs into
a local session queue → POST /books/bulk/lookup with stable client_item_id per scan → present drafts, missing_fields,
and catalog_state (owned / wishlist / ambiguous need explicit user decisions) → user edits drafts and resolves
people via GET /people / POST /people or inline person objects on import → submit only approved rows via
POST /books/bulk/import with action create for new titles or acquire_wishlist plus existing_book_id for wishlist
acquisition → refresh affected book/list/shelf queries from per-item results; leave unresolved scans in the session
for later manual work or a later import batch.

Album Bulk Add uses the same queue/review/savepoint model through `POST /albums/bulk/lookup` and
`POST /albums/bulk/import`, without book-only ISBN, author, category, or acquisition-source fields.

`POST /albums/bulk/lookup` accepts 1--50 ordered items with unique stable `client_item_id` values. Each item supplies
exactly one capture source: `barcode`, `discogs_release_id`, or `manual`. A manual value is an editable
`AlbumLookupDraft` with a required title and at least one `{first_name?, surname}` artist. Identifier items isolate
provider failures and return `found`, `not_found`, `invalid_identifier`, `provider_timeout`, or `provider_failure` in
the overall **200** response. Results include the normalized provider draft when found, universal `missing_fields`
(`title` and `artists`), and local catalog classification whenever a commercial identity is available.

Album `catalog_state` is `new`, `owned`, `wishlist`, `unshelved`, `ambiguous`, or `soft_deleted`, with all matches in
`catalog_album_ids`. Deleted rows remain visible for conflict resolution but are never restored or reused by Bulk
Add. Manual drafts without a commercial identifier classify as `new`.

`POST /albums/bulk/import` accepts one normalized request-level `shelf_name` and 1--50 ordered items. Each item has
`action`, an editable `album` object, and its stable `client_item_id`. The `album` object uses `AlbumCreate` fields
for `create` and `AlbumUpdate` fields for `acquire_wishlist`, except that `shelf_name` is request-owned. Resolve draft
people and genre names through `/people` and `/genres`, then submit canonical `person_ids` and `genre_ids`.

`create` rejects a matching barcode, Discogs Release ID, or MusicBrainz Release ID as `already_exists` and returns
`conflicting_album_ids`. To deliberately catalog another physical copy, resubmit that item with
`allow_duplicate: true`; this creates a distinct `album_id` and does not reuse or restore any existing row.
`acquire_wishlist` requires `existing_album_id`, optional update fields in `album`, an unshelved active album, and a
current wishlist membership. It removes all wishlist memberships for that album and assigns the request shelf.

`GET /albums` defaults to `placement_state=shelved`. Send `placement_state=unshelved` to retrieve active albums with no
`albums_shelves` membership, including catalog rows created before wishlist assignment. The placement filter composes
with all existing album filters, sorting, pagination, and `total`. Albums do not support `stashed`.

The import response contains `submitted_count`, `succeeded_count`, `failed_count`, `created_count`,
`wishlist_acquired_count`, and one ordered result per item. Result states are `created`, `wishlist_acquired`,
`already_exists`, `validation_failed`, `stale_reference`, and `persistence_failed`. Each item runs in an independent
savepoint, so retain only failed/unsubmitted queue rows after reconciling the response.

ISBN lookup and normalization

GET /books/lookup does not create or modify a book. Unknown ISBNs return 200 with found: false and
draft: null (not an error) so the UI can fall through to manual entry. The draft is editable and not persisted.

Accepted forms include ISBN-10, ISBN-13, and values with spaces or hyphens. Values are normalized to ISBN-13 when
possible. The same normalization applies to create/update isbn13. Blank ISBN on create/update is stored as null;
a blank lookup query is 422.

Current limitations:

    ISBN-13 check digits are validated; ISBN-10 check digits are not. A 10-character value with nine numeric leading
    characters is converted from those nine digits even if the ISBN-10 check digit is wrong.

    Lookup uses `METADATA_PROVIDER` (default `open_library`) with `METADATA_TIMEOUT_SECONDS` (default `10`) and
    optional `METADATA_API_KEY`. Transient timeouts, connection failures, HTTP 429, and HTTP 5xx are retried up to
    three total attempts with short backoff.

    Unexpected non-404 provider 4xx responses and malformed provider JSON are not normalized to 502 and can
    surface as unhandled 500.

Recommended add-book flow: FE captures ISBN → GET /books/lookup → editable draft → resolve the draft's person-shaped
contributor lists against GET /people (create missing people with POST /people) → user confirms → POST /books with
ordered author_ids (required) and optional illustrator_ids / editor_ids / translator_ids. Include shelf_name when
placing the book in the collection. Omit shelf_name (or send JSON null) when creating a wishlist-only catalog row,
then POST /wishlists/{wishlist_id}/books. Lookup is optional; manual create without lookup is fine, but book creation
still requires normalized author_ids. Flat illustrator / editor text fields are removed.

Album metadata and artwork lookup

`GET /albums/lookup` is a viewer-accessible, non-mutating lookup. Send exactly one of `barcode` (spaces and hyphens
are ignored) or `discogs_release_id`. Discogs is preferred with or without `DISCOGS_TOKEN` (the token raises the
rate limit; public Discogs reads still work without it). For barcode lookups, an ordinary Discogs miss falls
through to MusicBrainz; Discogs provider failures/timeouts on a barcode also fall through. Explicit Discogs
release IDs have no MusicBrainz substitute: Discogs failures/timeouts return **502** / **504**. Unknown releases
return `200 {"found": false, "draft": null}`. Final MusicBrainz failures/timeouts (after any Discogs barcode
failover) also return **502** / **504**.

On a Discogs hit, a best-effort MusicBrainz barcode search may enrich only the exact Release ID using
format/date/label evidence; Discogs metadata remains authoritative. MusicBrainz metadata fallback fetches the
selected concrete release to obtain tracks and labels. Each outbound call uses `METADATA_TIMEOUT_SECONDS`
(default 10), not a whole-request budget. MusicBrainz requests are paced at most one per second per process, so a
lookup that needs MusicBrainz search plus release fetch can take longer than a single timeout window.

The add-album flow is: scan barcode → lookup → resolve each textual draft artist and genre through `/people` and
`/genres` → let the user edit the draft/tracks → submit normalized `person_ids` and `genre_ids` to `POST /albums`.
Lookup never assigns a shelf and never persists the draft.

Album reads expose `artwork_present`. `GET /albums/{album_id}/artwork` is viewer-accessible; `PUT` and `DELETE`
require an administrator. Missing artwork returns 404 `Album artwork not found`.
`POST /albums/{album_id}/artwork/refetch` uses only the album's exact MusicBrainz Release ID and Cover Art Archive
front images (never Discogs artwork). It prefers an approved CAA front image, otherwise the first front image, and
falls back to the release-group CAA listing when the release has no front. Albums without a usable MusicBrainz
Release ID return 422. Refetch preserves owner-uploaded artwork unless the JSON body explicitly sends
`{"replace_owner_upload": true}`; otherwise it returns 409 `Owner artwork replacement was not authorized`.
Failed artwork writes leave the previous file in place. Deleting artwork does not clear catalog provider
identifiers, so a later explicit refetch remains possible. Uploads accept JPEG, PNG, and WebP only (10 MB
maximum, with bytes/type validation). Artwork files are runtime data under
`data/covers-for-albums/<username>/<album_id>/` (relative to `DB_DIR`). Book covers use
`data/covers-for-books/<username>/`. Tenant username comes from hostname routing (`X-Forwarded-Host`, with `shade`
remapped to `andy`). No provider request occurs during artwork GET or DELETE. Refetch releases its database
session before waiting on Cover Art Archive / MusicBrainz.

For shelf-at-a-time onboarding, prefer POST /books/bulk/lookup followed by POST /books/bulk/import (see Build Mode
above) instead of looping single-book lookup/create.
Checkout, check-in, loans, mark-read

Checkout: only borrower is required (1-255 chars; whitespace-only is not rejected). Omitted checked_out_at
defaults to current UTC. Formats for checked_out_at / due_at / notes are not validated. Success sets book
status=on_loan and creates a Loan with returned_at=null. Borrower and checkout timestamps live only on the
loan row. `due_at` is optional legacy compatibility data: the frontend does not need to calculate or send it.
A book with status=display_only is rejected with 412
{"detail": "Book is display only"}; no loan is created and its status is unchanged. Checkout also returns 412
{"detail": "Loans are disabled for this library"} when `enable_loans` is false, and 412 when checking out a
`reserved` or `reading` book without `availability_override=true`. (OpenAPI may label those 412 responses only as
"Precondition failed"; use the detail string.) The frontend may use the
isbn and/or author + title list filters, or the book's `work_id`, to offer another copy or edition. Conflict when book
status is on_loan or an active loan already exists: {"detail": "Book is already checked out"}.

Check-in: body and rating from 1 through 5 are required. Omitted or explicit-null returned_at uses current UTC.
Completes the active loan, records its initial feedback, and sets book status=available. Conflict is based on active
loan existence, not only book status: {"detail": "Book is not checked out"}. Missing or deleted book → 404.

Loans: `GET /loans` returns all loans (active and returned) unless `skip`/`take` paginate the result.
Default order is stored `checked_out_at` text descending, then loan `id` descending (chronological only when clients
use one consistent timestamp format). Optional filters:

    `book_id` -- limits to that book's loans; **404** when the book does not exist.

    `album_id` -- limits to that album's loans; **404** when the album does not exist.

    `media_type=book|album` -- limits to rows with a non-null `book_id` or `album_id` respectively; invalid values
    return **400**.

Filters combine with AND. Conflicting but valid combinations (for example `media_type=album` with a specific
`book_id`) can return an empty list rather than **400**. `GET /loans/{id}` returns a single loan.

For the path `{id}` and `book_id` / `album_id` query params: **400** when the value is empty or not a valid GUID;
**404** when the GUID is well-formed but unknown (book for `book_id`, album for `album_id`, loan for `{id}`). No
Loans are created by book or album checkout and completed by the matching check-in. `PATCH /loans/{id}` corrects
the borrower name; feedback PUT/DELETE is described below. Active loan ⇒ `returned_at: null`. `LoanRead` includes
nullable `book_id` and `album_id` plus `feedback_present`.

Prefer loan reads over catalog fields for borrower and checkout timing:

    GET /loans?book_id={book_id} for a book's loans

    GET /loans?album_id={album_id} for an album's loans

    GET /loans/{id} when a specific loan id is known

Mark-read / mark-unread: prefer these dedicated routes for finished-state toggles. Mark-read body is required but
all fields optional -- send at least `{}` (omitted body → 422). Sets `is_read=true` and sets `completion_date` to the
supplied full UTC timestamp when present, otherwise now UTC at the same millisecond `...Z` precision as
`creation_date` / `updated_date`. Date-only `completion_date` values (e.g. `2026-01-15`) are **422**. Explicit null
`completion_date` on mark-read is **422** (omit the field to use now). Optional `rating` / `review` apply when
supplied; explicit null clears those fields only. Mark-unread accepts an empty body (`{}` or omitted) and sets
`is_read=false` with `completion_date=null`; it never clears `rating` or `review`. Missing or deleted book → 404.

Book `is_read` and `completion_date` must always stay in sync: `is_read == (completion_date IS NOT NULL)`. Create,
PATCH, mark-read, and mark-unread enforce that invariant. A supplied non-null `completion_date` with `is_read`
false, null, or omitted is **422**. Other conflicting pairs (e.g. `is_read: true` with explicit null
`completion_date`) are **422**. Supplying only `is_read: true` defaults `completion_date` to now UTC. Supplying only
`is_read: false` (or mark-unread) clears `completion_date`. Album mark-played stays date-oriented as shipped and is
unchanged by this book contract.

`publication_date` remains date-only (or existing partial ISO) with no time component. Book analytics timestamps use
full UTC datetimes. `GET /books` `completion_date_min` / `completion_date_max` remain date-only query params and
compare against stored datetimes (min includes from `00:00:00.000Z` that UTC day; max includes through end of that
UTC day).

Open Library ISBN lookup already maps edition `number_of_pages` into draft `pages` when present; many editions omit
it, so `pages` may stay null until manual create/update or cleanup.

Album mark-played mirrors the album finished-state pattern for `is_played` (see Album circulation above).

BookRead borrow stats: times_borrowed counts loan rows; last_borrowed_at is the lexically greatest stored
checked_out_at (chronologically latest only with consistent formatting); average_loan_days uses returned loans
only (null when none).

Dashboard: GET /dashboard remains the high-level summary used for collection, borrowing, reading, listening, and
book analytics widgets. Existing fields stay book-only: `total_books`, `stash_count`, `checked_out`, `read`,
`unread`, `recently_added`, `borrowing`, and `reading`. Shelved plus stashed books are owned books and contribute to
those book counts; unshelved wishlist-style rows remain excluded. `reading.books_read` / `books_unread` match
top-level `read` / `unread` and use synced `is_read`.

Extended book analytics on the same `GET /dashboard` response (no dedicated analytics routes; all request-time from
the live tenant DB; no stored historicity):

- `pages_owned` -- sum of known `pages` among owned books (`pages IS NOT NULL`); null pages contribute 0 to the sum.
- `pages_turned` -- same sum restricted to currently read owned books (`is_read` true). A missing
  `completion_date` does not exclude a book. Editing `pages` after mark-read changes the next response; rereads are
  not stored.
- `null_pages` -- count of owned books with null `pages` (same predicate as incomplete-metadata `missing_pages`).
- `books_acquired_this_year` -- current calendar year via `purchase_date`; books without a usable purchase date are
  omitted because their acquisition year is unknown.
- `books_read_this_year` -- current UTC calendar year via `completion_date`.
- `books_read_by_year` / `pages_read_by_year` -- all-time UTC calendar-year buckets (four-digit year keys); omit empty
  years. Frontend displays chart labels as years only.
- `books_read_by_shelf` / `books_read_by_category` -- currently read owned books (`is_read` true) attributed by
  **current** membership; `completion_date` is not required, multi-category books count once per category, and Stash
  is omitted from shelf buckets (same style as breakdowns).

Additive album fields are `total_albums`, `albums_checked_out`, `albums_recently_added`, `album_borrowing`, and
`listening`. `album_borrowing` has the same shape as book-only `borrowing`; `listening` contains `albums_played`,
`albums_unplayed`, and `average_rating`. Album counts include shelved albums only; unshelved albums are excluded.
There is no album Stash. `recently_added` remains book-only while
`albums_recently_added` is album-only; both use `recent_window_days`, currently 30. Averages are null when there is
insufficient data. Album analytics are not merged into the new book keys.

GET /dashboard/breakdowns keeps `total_books`, `on_loan`, `by_category`, `by_shelf`, and `by_creation_year` book-only.
`on_loan` uses owned books whose stored status is on_loan, matching the summary's `checked_out` definition. Category
buckets are built from normalized category memberships and use category display names as keys.
A book with multiple categories contributes once to each applicable category bucket. Shelf buckets use
shelves.common_name via membership and therefore exclude Stash; `by_shelf` need not sum to `total_books` while
Stash is non-empty. Creation-year buckets are derived from creation_date. Zero-count buckets are
omitted because the response is built from existing grouped rows.

The additive album breakdown fields are `total_albums`, `albums_on_loan`, `albums_by_media_format`,
`albums_by_shelf`, and `albums_by_creation_year`. They use the same active shelved-album definition as the summary and
omit zero-count buckets. Album and book shelf/year buckets are deliberately separate and must not be combined by key.

GET /dashboard/incomplete-metadata reports cleanup counts for missing category, shelf, pages, publisher,
publication year, and ISBN among owned (shelved or stashed) books. Category is missing when a book has no category memberships.
Shelf is missing when membership is on common_name = unknown. Publisher, publication_date, and
isbn13 are missing when null or blank; pages are missing when null.
missing_year refers to publication_date, while the breakdown's creation-year chart uses creation_date.
Stashed books can count as incomplete for fields other than shelf, but never count as `missing_shelf`.
total_incomplete counts distinct owned books missing at least one tracked field and is not the sum of the
individual field counts.
Both incomplete-metadata routes remain strictly book-only. Missing album tracks are not incomplete metadata and must
not link to the book cleanup drill-down.

GET /dashboard/incomplete-metadata/books returns the full BookList / BookRead representation for owned books
missing at least one tracked field, including calculated borrow statistics. Wishlist-style unshelved books are
excluded. Optional field values are category, shelf, pages, publisher, year, and isbn. Invalid or blank
values return 400. There is no section metadata field or query value. Default order is creation_date
descending, then book id ascending. Optional skip / take pagination follows the normal paired-parameter rules,
and total remains the unpaginated matching count.
Wishlists

Wishlist reads are viewer-accessible; every wishlist write requires an administrator. There is no soft-delete for
wishlists. GET /wishlists returns wishlists newest
first by created_date, then wishlist_id, both descending. One wishlist can contain both books and albums.

GET /wishlists/{wishlist_id}/items is the mixed membership list. It returns `{ items, total }`; every row contains
`wishlist_item_id`, `wishlist_id`, `created_date`, nullable `book_id` and `album_id` (exactly one non-null), plus shared
`priority`, `status`, `notes`, and `url`. It returns IDs rather than embedded catalog display data. Resolve the non-null
typed ID through its catalog endpoint when mixed UI ships. Optional `skip` / `take` and ordering match the book-only
list: priority ascending with nulls last, then creation date and membership ID ascending.

GET /wishlists/{wishlist_id}/books returns membership rows enriched with `book_title`, `authors`, and
`book_status`, not full `BookRead` objects. Memberships reference existing catalog books by `book_id`. The default
order is priority ascending with null priorities last, then `created_date` ascending and `wishlist_item_id` ascending.

POST /wishlists creates a wishlist. PATCH /wishlists/{wishlist_id} is partial and preserves omitted fields;
last_updated_date is bumped by a SQLite trigger when the handler does not set it. DELETE /wishlists/{wishlist_id}
permanently deletes its membership rows before deleting the wishlist itself; catalog books are not deleted.

POST /wishlists/{wishlist_id}/books adds a catalog book that has no books_shelves membership. `status`
defaults to `wanted`; allowed values are `wanted`, `ordered`, `owned`, and `dropped` (see `WishlistBookStatus` in
OpenAPI). Duplicate `(wishlist_id, book_id)` returns **409** `{"detail": "Book is already in this wishlist"}`. A book
that is already on any shelf (including system shelf `unknown`) is rejected with **412**
`{"detail": "Existing books cannot be added to a wishlist"}`. Create the catalog row with omitted
`shelf_name`, then add it to the wishlist.
PATCH /wishlists/{wishlist_id}/books/{wishlist_item_id} updates membership notes. Send a string to replace notes
or JSON null to clear them; omitting notes or sending an empty object is 422.
DELETE /wishlists/{wishlist_id}/books/{wishlist_item_id} removes one membership (204); the catalog book is
not deleted. To place a wishlisted book on a shelf, remove its membership (or delete the whole wishlist), then
assign shelf_name via PATCH /books/{book_id} or POST /books/bulk/move-to-shelf.

POST /wishlists/{wishlist_id}/albums accepts `album_id` and the same optional priority/status/notes/url fields. The
album must exist and be unshelved. Shelved albums (including `unknown`) return 412
`Existing albums cannot be added to a wishlist`. A duplicate in that wishlist returns 409
`Album is already in this wishlist`. DELETE /wishlists/{wishlist_id}/albums/{wishlist_item_id} removes only an album
membership and never deletes the catalog album. PATCH /wishlists/{wishlist_id}/albums/{wishlist_item_id} updates only
album membership notes; a string replaces notes, JSON null clears them, and an omitted notes field is 422.
POST /wishlists/{wishlist_id}/albums/{wishlist_item_id}/move-to-shelf accepts `{ "shelf_name": string }`. It validates
the typed membership, active unshelved album, and album-compatible destination under one write lock, then creates the
album shelf membership and removes the wishlist membership in one commit. Any failure leaves all wishlist metadata
unchanged. The response includes the removed IDs, normalized shelf name, and refreshed `AlbumRead` as `album`.

For path wishlist_id, membership wishlist_item_id, and membership book_id/album_id on add: 400 when empty or not a
valid GUID; 404 when the GUID is well-formed but unknown. Wrong-media and cross-wishlist membership paths return 404.
Deleting a catalog book removes all of its wishlist memberships.
Collections

Collection reads are viewer-accessible; every collection write requires an administrator. There is no soft-delete for
collections. GET /collections returns collections
newest first by created_date, then collection_id, both descending. `CollectionRead.media_type` is null for an empty
collection, `book` after its first book membership, or `album` after its first album membership. It is derived rather
than stored. A collection cannot mix media: adding the opposite type returns 412.

GET /collections/{collection_id}/books returns membership rows enriched with shelf_name and on_wishlist, not
full BookRead objects. Memberships reference existing catalog books by book_id. The default order is order_num
ascending, then collection_book_id ascending. For unshelved catalog books, collection membership shelf_name is
JSON null (there is no books_shelves row). GET /books/{book_id} likewise returns JSON null plus an explicit
`placement_state` for stashed or unshelved books. on_wishlist is true when the book has any wishlist
membership.

Collections coexist with shelves and wishlists. Adding a shelved or wishlisted book to a collection succeeds; collection
routes do not return 412 for shelf or wishlist overlap. Wishlist/shelf mutual exclusion elsewhere is unchanged.

POST /collections creates a collection (201 CollectionRead). PATCH /collections/{collection_id} is partial and
preserves omitted fields; explicit JSON null clears description. last_updated_date is bumped by a SQLite trigger
when the handler does not set it. DELETE /collections/{collection_id} permanently deletes its membership rows before
deleting the collection itself (204); catalog books are not deleted.

POST /collections/{collection_id}/books adds a catalog book. Omit order_num to append at the end
(max(order_num) + 1, or 1 when empty). Duplicate (collection_id, book_id) returns 409
{"detail": "Book is already in this collection"}. Duplicate (collection_id, order_num) returns 409
{"detail": "Order number is already used in this collection"}.

PATCH /collections/{collection_id}/books/{collection_book_id} partially updates a membership (200
CollectionBookRead). `order_num` moves the membership and renumbers all memberships to contiguous positions;
values above the membership count are clamped to the last position. `notes` replaces membership notes, and JSON
null explicitly clears them. Omitted fields are preserved. At least one field is required, and order_num cannot
be null.

DELETE /collections/{collection_id}/books/{collection_book_id} removes one membership and renumbers remaining rows
(204).

Join membership book_id to GET /books/{book_id} for title and authors. Pagination matches wishlists (skip/take
together, { items, total } wrapper).

For path collection_id, membership collection_book_id, and membership book_id: 400 when empty or not a valid
GUID; 404 when the GUID is well-formed but unknown ("Collection not found", "Book not found", or
"Collection book not found" as appropriate). Hard-deleting a catalog book removes all of its collection
memberships and renumbers remaining rows in each affected collection.

Album collection routes parallel the book routes at `/collections/{collection_id}/albums`. GET returns
`{ items, total }` ordered by `order_num`, then `collection_album_id`; each `CollectionAlbumRead` includes the distinct
membership ID, album ID/title/artists/status, order, creation date, nullable notes and shelf, and `on_wishlist`.
POST accepts `album_id`, optional positive `order_num`, and optional notes. It rejects a deleted/missing album with
404, a duplicate album or order with 409, and an existing book membership with 412. PATCH by
`collection_album_id` updates order and/or notes, supports JSON null note clearing, and atomically compacts ordering.
DELETE removes the membership and compacts the remaining album order. None of these operations changes album shelf,
wishlist, deletion, played, or circulation state.
There is no browser backup endpoint. Manual backup is host CLI (`make backup`). Schema updates and content backups
follow `docs/technical-reference/DB-updates.md` only.

## Site-wide read-only mode

During schema cutover, the Shade (`andy`) admin can freeze all tenants:

* `GET /library/site-read-only` → `{ "enabled": true|false }` (authenticated)
* `PUT /library/site-read-only` with `{ "enabled": true|false }` -- **Shade admin only** (tenant `andy` /
  hostname `shade`); other tenants receive **403**

While enabled, any request that would change tenant database files or book/album cover trees fails with **HTTP 530**
`{"detail": "Site is in read-only mode"}`. Non-mutating GETs remain allowed. Treat **530** as "site is read-only",
not a generic server error. The flag survives process restart (`DB_DIR/site-read-only`).

Frontend vs API ownership
Responsibility	Owner
Barcode/camera/manual ISBN capture, editable drafts, forms, presentation	Frontend
Display of API release/version from GET /version; database readiness from GET /ready	Frontend
Shelf picker UI from GET /shelves; submit chosen common_name as shelf_name	Frontend
Category picker/filter UI from GET /categories (optional in_use=true); submit category GUIDs as category_ids	Frontend
People picker/resolution UI from /people (optional in_use=true); submit ordered person GUIDs as role *_ids	Frontend
Category catalog management UI (create / rename / edit slug / delete unused categories)	Frontend
People catalog management UI (create / edit / delete unreferenced people)	Frontend
Shelf catalog management UI (create / rename / edit metadata / delete empty shelves)	Frontend
Bulk selection and Move to Shelf interaction; send explicit selected book IDs in one bulk request	Frontend
Build Mode scan queue, review UI, Ready/Problem row state, and session persistence	Frontend
Cover display via public GET /books/{book_id}/cover	Frontend
Cover upload/delete UI (PUT/DELETE multipart file; do not PATCH cover_image_path)	Frontend
Album artwork display via public GET /albums/{album_id}/artwork	Frontend
Album artwork upload/delete/refetch UI	Frontend
People/genre picker and resolution UI for album forms	Frontend
Wishlist list/create/add UI; create unshelved catalog rows before add-to-wishlist; mixed items via
GET .../items; album move-to-shelf when placing from a wishlist	Frontend
Home quote list/edit/reorder/restore UI from /quotes; fall back to built-in quotes on
empty/all-disabled/error	Frontend
Collection list/create/add/reorder UI (book and album membership routes)	Frontend
Auth, ISBN normalize/validate (ISBN-13), metadata lookup, persistence	API
Canonical project version (ci/VERSION via GET /version)	API
Hard delete (books and albums), loan records, checkout/check-in, reading/played state	API
Shelf catalog CRUD (/shelves) and membership via shelf_name	API
Atomic bulk shelf movement, including validation of every selected book and destination	API
Build Mode bulk ISBN lookup/classification and per-item import onto a destination shelf	API
Category catalog CRUD (/categories), normalized book memberships, and category intersection filtering	API
People catalog CRUD (/people), ordered book_contributors roles, and author filtering/sorting	API
People/genre catalog CRUD (/people, /genres) and ordered album memberships via person_ids	API
Album metadata lookup (Discogs/MusicBrainz) and Cover Art Archive artwork refetch	API
Cover storage under data/covers-for-books/<username>/, cover_image_path, and Open Library ISBN cover fallback	API
Album artwork under data/covers-for-albums/<username>/<album_id>/ and artwork_present on AlbumRead	API
Hostname tenant routing via X-Forwarded-Host (shade→andy alias)	API
Wishlist/shelf mutual exclusion (412 when both would apply)	API
Collections CRUD and ordered book/album membership (/collections)	API
Library setup/settings, works identity corrections, catalog resolve/recent-additions	API
Home quote library CRUD, order, and restore-defaults (/quotes)	API
Book availability (single and bulk), loan feedback, borrower-review lists	API
Borrowing and dashboard statistics (explicit book and album fields, including book analytics)	API

Recommended borrowing/returning: FE collects borrower (or selects loan/catalog item) → POST .../checkout or
POST .../checkin on the book or album route → refresh loan state via GET /loans?book_id=... or
GET /loans?album_id=... (or GET /loans/{id}) and display returned catalog status. Do not drive loan state through
generic PATCH.

Recommended shelf assignment: FE loads GET /shelves → user picks a common_name → send as shelf_name on
POST /books or PATCH /books/{book_id}. Omit shelf_name on create for a wishlist-only row. If assign returns 412
"The book must be removed from the wishlist before it can be placed on a shelf", the book still has wishlist
membership; remove that membership (or delete the wishlist), then retry. Manage the catalog with POST / PATCH /
DELETE /shelves, then refresh GET /shelves.

Recommended category management: FE loads GET /categories for the canonical vocabulary; create with
POST /categories, edit with PATCH /categories/{category_id}, and delete with
DELETE /categories/{category_id}. Refresh the category list after writes. A delete 409 means the category is
still assigned to at least one book and should remain available until those memberships are changed.

Recommended people handling: FE loads/searches GET /people and reuses existing person IDs whenever possible.
Create a missing person with POST /people, then submit ordered author_ids (and optional illustrator_ids /
editor_ids / translator_ids) on book create/update, or person_ids on album create/update. Edit identity with
PATCH /people/{person_id} so the normalized name change is reflected everywhere that person is referenced. A
delete 409 means the person is still referenced by a book contributor role or album/track credit; do not silently
detach memberships. Unknown person IDs on writes return 422 with an object detail (message plus the role/field
name); surface that to the user and refresh GET /people before retrying.

Recommended bulk shelf assignment: FE maintains the explicit selected book IDs → user chooses a destination from
GET /shelves → send the entire selection in one bulk shelf-move request as defined by OpenAPI → on success,
refresh the affected book/list/shelf queries. Do not issue one PATCH /books/{book_id} per selected book.

Treat the operation as all-or-nothing. A 404 means at least one selected book is missing or deleted; a
412 with "The book must be removed from the wishlist before it can be placed on a shelf" means at least one
selected book still has wishlist membership. In either case, assume none of the selected books moved. Destination
validation follows ordinary shelf assignment: unknown is allowed, while an unknown shelf name returns 400.

Recommended Build Mode: FE selects destination shelf (and optional acquisition source) → maintain a local scan queue
with stable client_item_id values → POST /books/bulk/lookup → review drafts, missing_fields, and catalog_state →
resolve people (GET/POST /people or inline person objects on import) → POST /books/bulk/import with only approved
items (action create or acquire_wishlist with existing_book_id) → refresh book/list/shelf state from the response;
leave unresolved scans in the session. Do not loop GET /books/lookup or POST /books for the same batch.

Recommended wishlist add: POST /books without shelf_name → POST /wishlists/{wishlist_id}/books with
{ "book_id" }. Adding a book that already has shelf membership returns 412
"Existing books cannot be added to a wishlist". Join membership book_id to GET /books/{book_id} for title/authors
(unshelved books are omitted from GET /books items and total). Remove one membership with
DELETE /wishlists/{wishlist_id}/books/{wishlist_item_id}; delete the whole wishlist to clear all memberships at once.
Album add is the same pattern with POST /albums (omit shelf_name) then POST /wishlists/{wishlist_id}/albums
{ "album_id" }, and DELETE .../albums/{wishlist_item_id}. To place a wishlisted album on a shelf in one step, use
POST .../albums/{wishlist_item_id}/move-to-shelf with `{ "shelf_name": "..." }` rather than DELETE-then-PATCH.
Mixed lists use GET .../items.

Recommended collection add: POST /collections/{collection_id}/books with { "book_id" } (optional order_num and
notes). Shelved and wishlisted books may be added without 412. List memberships for shelf_name and
on_wishlist (shelf_name is null when the book is unshelved; do not expect BookRead's synthesized
"unknown" here); join book_id to GET /books/{book_id} for title/authors. Reorder with
PATCH /collections/{collection_id}/books/{collection_book_id} and { "order_num" }; remove with membership
DELETE.

Library setup and settings
--------------------------

`GET /library/setup` distinguishes `required`, `in_progress`, `complete`, and `failed` durable tenant state. A
completed tenant remains complete even when its catalog is empty. `POST /library/setup/complete` validates supplied
shelf UUIDs and the `unknown` / `removed` system shelves, then completes setup idempotently. Wizard drafts remain
frontend-owned.

`GET /library/settings` and `PATCH /library/settings` expose `enable_loans`, ordered `book_tbr_shelf_ids`, and the
nullable `reserved_shelf_id`. TBR and Reserved settings accept user book-compatible shelf UUIDs only. Validation is
atomic. When `enable_loans=false`, new book and album checkouts return **412**; history and check-in remain available.

Book availability and ISBN applicability
----------------------------------------

`BookRead.is_flagged` drives the Dashboard "Needs Reshelving" queue. Set or clear it idempotently with
`POST /books/{book_id}/flag` and `{ "is_flagged": true | false }`. Fetch the queue from
`GET /dashboard/flagged-books`, optionally with paired `skip`/`take`; it includes flagged books in every placement
state. Shelf, Stash, wishlist, availability, and circulation operations do not clear the flag. Do not use a
`GET /books` filter for this queue.

Use `POST /books/{book_id}/availability` for manual availability changes. `on_loan` cannot be selected, and an active
loan blocks the operation. `missing` moves the book to `unknown` atomically. A manual `reserved` request requires
`reservation.pickup_name`, accepts an optional note, and moves the book to the configured Reserved shelf. Checkout
of `reserved` or `reading` requires `availability_override=true`; `display_only` is never overridable.

Use `POST /books/bulk/availability` for the same manual transition across 1--100 unique book IDs. The request uses
one shared status and optional shared reservation payload. The operation preserves request order in its returned
`items`, rejects an active loan or missing book before mutation, and commits all shelf, status, and reservation
changes together. A failed request leaves every selected book unchanged; retrying an already-applied request is
idempotent.

Moving a book onto a configured TBR shelf sets `reserved`, while `reading` takes precedence. Moving any Reserved book
away from TBR or its configured Reserved shelf returns it to `available` and clears reservation data. This applies
to create, update, Bulk Add, bulk shelf move, and Stash apply. Albums do not inherit this automation.

`isbn_not_applicable` defaults to false on book writes and reads. It is mutually exclusive with a non-empty
`isbn13`; an ISBN-bearing book must clear `isbn13` in the same PATCH that enables it. Confirmed not-applicable books
are excluded from missing-ISBN dashboard counts and drill-downs. ISBN search, lookup, and cover fallback continue to
use real ISBN values only.

Work identity and borrower feedback
-----------------------------------

Every `BookRead` and `AlbumRead` includes a stable application `work_id`. It identifies the conceptual work behind
one or more physical copies and is media-specific. `GET /works/{work_id}` returns its item IDs, provider evidence,
and manual-confirmation state. Owner correction uses merge, split, and item-assignment routes under `/works`; clients
must refresh affected item and review reads after a correction.

Book and album check-in now requires `{ "rating": 1..5 }`. A successful check-in closes the active loan and creates
its one feedback record atomically. `PUT /loans/{id}/feedback` idempotently creates or replaces the returned
loan's rating and optional review; `DELETE /loans/{id}/feedback` removes it. Active loans cannot receive
feedback. `LoanRead.feedback_present` tells the client whether feedback exists.

Book and album reads expose `borrower_rating: {count, average}` for their work. Average is null when count is zero
and otherwise rounded to one decimal. Paginated `GET /books/{book_id}/borrower-reviews` and
`GET /albums/{album_id}/borrower-reviews` return individual loan feedback. These borrower fields are separate from
the owner's catalog `rating` and `review`; never combine or overwrite them in the UI.

Recommended cover display: authenticated fetch to GET /books/{book_id}/cover → on 200 use the returned image
blob as an object URL; on 404 show a placeholder. The backend owns local-versus-ISBN cover resolution, so the
frontend does not need to distinguish the source or call Open Library directly. Treat non-null
cover_image_path as "local file exists," not as a browser path. Upload with PUT multipart file; clear with
DELETE.

PDF library
-----------

The private PDF browser is available only to an authenticated administrator. Use `GET /pdf-library` for the root or
`GET /pdf-library?path=<opaque-relative-directory-id>` for a contained directory. Its `items` list always puts
directories before files and never contains server filesystem paths. Open a file with
`GET /pdf-library/file?identifier=<opaque-relative-file-id>`; add `download=true` to request an attachment rather
than inline viewing when using a bearer credential. PDF responses are streamed with `Accept-Ranges: bytes`; a valid
`Range` request receives 206 with `Content-Range`, and both modes set `Cache-Control: private, no-store` and
`Referrer-Policy: no-referrer`. Treat 503 as a temporarily unavailable media provider and retry later. These routes
are not available in viewer mode and require an administrator bearer credential, except for the scoped native-viewer
handoff cookie described below. That cookie path is the only approved exception to bearer authentication for PDF file
retrieval; it is not a general PDF-library session and cannot list files or open an arbitrary identifier.

To hand a PDF to a browser-native viewer without exposing the administrator bearer credential, first send the
administrator-authenticated `POST /pdf-library/viewer-handoff?identifier=<opaque-relative-file-id>`. Include
`download=true` to create an attachment handoff; omit it for inline viewing. It sets the `pdf_viewer` cookie with
`Path=/pdf-library/file`, `HttpOnly`, `Secure` (except explicit local development), and `SameSite=Strict`, and returns
the same-origin non-secret URL `/pdf-library/file` with no PDF identifier, bearer token, or mode in its query string.
The signed cookie is bound to exactly one identifier and one inline/download mode, may be reused only until its
configured five-minute expiry, and is invalidated by administrator session-version revocation. A newer handoff replaces
the browser's previous handoff cookie. Do not open the URL in an external application that does not share the browser
cookie jar.

The direct bearer and cookie handoff paths return 403 for missing, invalid, expired, revoked, or mismatched access;
the direct path returns 404 for an invalid/missing/non-PDF identifier; provider failure is 503. The handoff mutation
returns 530 while site-wide read-only mode is enabled.

EPUB reader
-----------

All `/epubs` routes require an administrator bearer credential and are excluded from viewer mode. EPUB delivery is
independent of physical circulation: it never changes a book's shelf, status, or physical active loan.

Catalog discovery uses `GET /books?format=all` for shelved physical books plus unshelved EPUB-only books, or
`GET /books?format=epub` for books with an EPUB asset. `format=physical` keeps physical-owned results. Without
`format`, the legacy shelved-only default remains. Explicit `placement_state` composes with the format filter;
`total`, pagination, sorting, and all other book filters apply to the same integrated result. An EPUB-only book
must remain unshelved: an ordinary shelf would make it count as physical inventory. Use a virtual EPUB filter/shelf
in the UI. `BookRead.available_formats` contains `physical` for shelved or stashed physical inventory and `epub`
when an asset association exists. `epub` is registration metadata, not a live NAS health probe; media requests may
return 503 while storage is unavailable. No provider path or storage identifier appears in this field.
`GET /books/{book_id}/related-editions` is viewer-safe and returns other cataloged books with the same `work_id`,
including EPUB siblings of checked-out or display-only physical copies. It excludes the current book and unrelated
works. The response gives each sibling's `book_id`, title, available formats, placement, and status. Link the CTA
to `/books/{epub_book_id}`; this endpoint does not issue an invitation or grant EPUB reading access. Dashboard
physical book, reading, borrowing, category, and breakdown counts exclude unshelved EPUB-only books and EPUB loans;
a physical book with an EPUB asset counts once as physical inventory.

The selected hosted reader library is `epub.js`, integrated from the frontend bundle rather than a CDN. Fetch protected
EPUB bytes with the appropriate same-origin credential and pass the in-memory `ArrayBuffer` to `ePub(...)`; do not give
the library a storage URL, persist EPUB bytes, use a service-worker cache, or load reader assets/analytics from a third
party. Persist only the API-returned CFI and revision. Use EPUB CFI for resume, and on a 409 progress conflict refetch
the server state before merging or prompting instead of overwriting it. Use the responsive continuous or paginated
rendering mode appropriate to the phone/tablet viewport, while keeping the locked profile visible in the reader UI.

Asset management and borrower loans:

- `PUT /epubs/books/{book_id}/asset` accepts `{ "storage_identifier": "relative-file.epub" }` and returns the
  asset. The identifier is an administrator/provider value, never a client filesystem path.
- `GET /epubs/books/{book_id}/asset` returns asset metadata plus `available`; an unavailable provider remains a
  controlled 503 where applicable.
- `POST /epubs/books/{book_id}/loans` accepts `{ "borrower", "borrower_email", "notes" }`, returns 201, and
  returns `{ "loan_id", "reader_url", "qr_payload" }`. `reader_url` and `qr_payload` are the same opaque secret.
  Render `qr_payload` locally; do not send it to a third-party QR service or retain it in analytics/history.
  The borrower email contains both the private reader link and an inline QR image for the same link.
- `GET /epubs/loans/{loan_id}` returns borrower email, state (`active`, `returned`, `completed`, or `revoked`), and
  the latest shared progress summary. It intentionally does not return invitation or browser credentials.
- `POST /epubs/loans/{loan_id}/reissue` invalidates all prior invitation/browser credentials and returns fresh access
  material. `POST /epubs/loans/{loan_id}/state` accepts `{ "state": "returned" | "completed" | "revoked" }`.
  Inactive loans reject borrower redemption, content, and progress requests immediately.

Borrower reader flow (no administrator credential):

1. Redeem the URL-derived invitation using `POST /epub-reader/redeem` with `{ "invitation": "..." }`. The response
   sets the HTTP-only `epub_reader` cookie. Never copy this cookie or invitation into local storage, a query string,
   telemetry, logs, or referrers.
2. Load `GET /epub-reader/content` and `GET /epub-reader/progress` with credentials included. Content is a protected
   EPUB stream, not a durable NAS or external-provider URL. Inactive, revoked, malformed, or reset access returns 403.
3. Save `{ "base_revision", "cfi", "chapter", "chapter_progress", "progress_percent", "completed" }` to
   `PUT /epub-reader/progress`. Use the returned revision for the next write. On 409, refetch progress and merge or
   present the newer server position rather than overwriting it.

Authenticated administrator reader flow:

1. Require an explicit household `profile_id` before opening a reader tab. Call
   `GET /epubs/books/{book_id}/reader?profile_id=...`; it returns the asset ID, profile ID, profile-specific progress,
   and the protected admin `content_url`. Do not permit profile changes in an already open reader tab.
2. Fetch the returned content URL with the normal administrator credential. Save profile-specific progress with
   `PUT /epubs/books/{book_id}/reader/progress?profile_id=...` using the same revision protocol as borrower progress.
3. At the natural end, call `POST /epubs/books/{book_id}/reader/complete` with the normal `MarkReadRequest` body,
   including the locked `profile_id` and the selected rating/review. This uses the canonical book reading-state flow.
4. Profile progress is independent for every household profile and is never shared with an anonymous borrower loan.
   A completed profile opens from the beginning; it is not a reread event.

Treat 503 as a temporarily unavailable media provider and retry later. All protected-reader requests should use
`Referrer-Policy: no-referrer` at the application/page level and must avoid third-party analytics or asset loaders.
`content_url` is always a same-origin Shade endpoint and requires the ordinary administrator Bearer credential; it is
never a provider/NAS URL. EPUB byte responses are `application/epub+zip`; they are private, no-store streams and honor
byte-range requests (206 plus `Content-Range`). EPUB mutations return 530 in site-wide read-only mode. Progress writes
return 409 with the current typed progress payload on a revision conflict; the reader must refetch before retrying.

Local frontend verification uses the repository fixture at `tests/fixtures/epubs/shade-development-fixture.epub`.
For a disposable frontend fixture that never uses existing tenant databases or credentials, run this from the backend
root. It creates a fresh local database directory and uses the explicit fixture-only API secret shown below:

```bash
mkdir -p .tmp/feat14-fixture-db
cp data/tenants.cfg .tmp/feat14-fixture-db/tenants.cfg
DB_DIR="$PWD/.tmp/feat14-fixture-db" API_SECRET_KEY=dev-epub-secret \
EPUB_STORAGE_ROOT="$PWD/tests/fixtures/epubs" \
PDF_LIBRARY_ROOT="$PWD/tests/fixtures/pdf-library" \
SHADE_PUBLIC_ORIGIN=http://localhost:5173 EPUB_COOKIE_SECURE=false PDF_VIEWER_COOKIE_SECURE=false \
.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000
```

Bootstrap its disposable Shade administrator with this request:

```bash
curl -X POST http://127.0.0.1:8000/auth/bootstrap \
  -H 'X-Forwarded-Host: shade.library.spir.es' \
  -H 'Authorization: Bearer dev-epub-secret' \
  -H 'Content-Type: application/json' \
  --data '{"password":"local-reader-password"}'
```

`SHADE_PUBLIC_ORIGIN` must be the frontend origin that serves `/epub-reader`, not the API port. For local frontend
testing, enable the frontend's same-origin API proxy (`SHADE_API_PROXY=1`) so `/epub-reader/*` and
`/pdf-library/file` reach this backend with their path-scoped cookies. If the frontend uses another origin, set this
variable to that exact origin before creating an invitation; restarting after checkout does not rewrite old links.

Use the returned `access_token` as the Bearer credential for administrator routes. A missing/unreadable root
deliberately returns 503, so test that behavior by restarting with an invalid storage-root path. The fixture is only
development data; it is not a deployed NAS substitute.
