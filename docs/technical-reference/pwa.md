# Shade PWA hosting and qualification

## Ownership

`src/config/tenantBranding.ts` owns visual identity, host aliases and original artwork references.
The backend remains authoritative for tenant authorization. Marvin owns public host routing.
The build generates icons, manifests, offline pages and tenant HTML from this configuration.
Adding a tenant requires updating the branding configuration and supplying original artwork.
No backend branding endpoint or database change is required.

## Managed hosting requirements for Marvin

The production artifact contains `pwa/<id>/index.html`, `manifest.webmanifest`, `icon-192.png`,
`icon-512.png`, `maskable-512.png`, `apple-touch-icon.png` and `offline.html` for each tenant.
Select the generated HTML for the canonical tenant of the trusted public hostname on all SPA
document navigations, including `/`, deep links and `/epub-reader?invitation=...`. Preserve the
original browser URL. Public `shade.library.spir.es` selects `andy`. Unknown hosts must not
receive another tenant's HTML. Deny direct requests to `/pwa/<id>/index.html`; use an internal
rewrite. The generated `pwa/hosts.nginx.conf` supports the development Nginx container only.
Marvin's inventory remains authoritative for exposed hostnames.

- Serve `/pwa/<id>/manifest.webmanifest` as `application/manifest+json` and PNGs as
  `image/png`. Serve offline HTML as `text/html`. These public resources must not redirect to login.
- Serve `/sw.js` as JavaScript with `Cache-Control: no-cache`. Its default scope is `/`.
- Revalidate `/config.js`, tenant HTML, manifests and unversioned branding files with
  `Cache-Control: no-cache`. Serve content-hashed `/assets/*` with immutable caching.
- Return 404 for missing static resources, including `/assets/*`, `/pwa/*` and `/sw.js`.
  Do not return SPA HTML for these requests.
- Route `/api/*` as today. Route `/epub-reader/*` and exact `/pdf-library/file` to the
  backend with the original path, cookies, range headers and trusted forwarded host preserved.
  The exact `/epub-reader` is a frontend document route. Keep protected responses private and
  no-store. The current Caddy template routes only `/api/*` to the backend in the Shade block,
  while the development Nginx configuration already handles the private routes. The frontend
  calls the root private paths, so the template needs explicit precedence before SPA fallback.
  This is a source-level routing discrepancy. Live behavior has not been verified.
- Retain content-hashed assets from the current and two preceding releases at their original
  URLs across atomic switches and rollback. Use a managed immutable asset store or equivalent
  managed fallback. Keep each release's worker, HTML, config and branding together. Sessions
  older than the retention window may need a voluntary reload. Verify interrupted installs,
  rollback and old-tab lazy imports in the managed workflow before deployment.
- Provision these routes through Marvin's managed configuration and release workflow. No
  manual edits to deployed containers are required. HTTPS is required outside localhost.

## Shell and updates

Only build-listed public JavaScript, CSS, fonts and tenant branding files enter CacheStorage.
The worker fetches them without credentials and rejects failed or redirected downloads. API,
media, invitations, configuration and mutations remain network-only. Offline document navigation
shows a branded retry page. Private reader navigation bypasses the fallback. Browser HTTP caching
and application query caches retain their existing behavior.

The worker waits for existing clients or an explicit update action. Other tabs are never forcibly
reloaded. The update action requires a clean Home page. The active worker keeps its cache and two
previous tenant caches. An interrupted installation discards its incomplete cache. Reconnection
and returning to the tab trigger ordinary browser loading and update checks respectively.

## Local qualification

Run `yarn build`, then `yarn playwright test -c playwright.pwa.config.ts --project=chromium
--project=firefox` on one line. Add `--project=webkit` on a host with Playwright's WebKit
system dependencies. The fixture serves the built files and synthetic authentication responses.
It does not contact a backend. Browser automation cannot establish native installation, OS icon
selection or physical-device standalone behavior.

| Environment | Navigation | Install | Standalone | Icons | Worker | Cache |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium 151, Linux WSL (Playwright) | Automated pass | Unverified | Unverified | Asset and declaration pass | Automated pass | Isolation and offline pass |
| Firefox 153, Linux WSL (Playwright) | Automated pass | Unverified | Unverified | Asset and declaration pass | Automated pass | Isolation and offline pass |
| Firefox Fedora, Windows, macOS | Unverified | Unverified | Unverified | Unverified | Unverified | Unverified |
| Firefox Android and iOS | Unverified | Unverified | Unverified | Unverified | Unverified | Unverified |
| Chromium Android and other desktop OSes | Unverified | Unverified | Unverified | Unverified | Unverified | Unverified |
| Safari iOS and macOS | Unverified | Unverified | Unverified | Unverified | Unverified | Unverified |

Chromium and Firefox also passed simulated update deferral, interrupted installation, rollback
and multi-tab preservation checks. Native installation and OS icon selection remain unverified.
Firefox Windows offers native web apps on supported versions. Firefox iOS exposes a Home Screen
shortcut action. Other Firefox desktop environments may lack native installation. Record the
actual browser and OS versions during platform qualification and classify native limitations
separately from Shade defects. See [Mozilla's Windows guidance](https://support.mozilla.org/en-US/kb/web-apps-firefox-windows)
and [iOS guidance](https://support.mozilla.org/en-US/kb/add-website-shortcut-your-home-screen-ios).

Record browser and OS versions and classify observed failures as Shade defects or native
limitations. Production HTTPS, actual headers, physical installations and managed rollback
require separate authorization.

WebKit launch was blocked by missing system libraries on the WSL qualification host.
No system packages were installed. Chromium and Firefox versions are Playwright builds.
