# Shade frontend Stedding release producer

Provision the Node version in `.nvmrc`, enable Corepack, and run from the reviewed component checkout.

```sh
./ci/stedding-release check
./ci/stedding-release package --output /absolute/empty/output
```

The commands use the pinned Yarn version and an immutable install. The quality gate checks generated OpenAPI
types, runs the existing tests with live-fixture credentials cleared, builds the app, and verifies the bundle
budget. Packaging builds the normal static
site with the legacy CI placeholder token and disables Vite dotenv input. It writes one
`shade-frontend-<package.json version>.tar.gz` archive using the existing deterministic packager.

The archive retains root-level `index.html`, `config.js`, and static assets. It also carries
`stedding-frontend.json` with the build version and the frontend OpenAPI snapshot. The backend-owned pair assessor
compares this snapshot with the actual packaged backend and exercises the archive in Chromium. The existing host
installer continues to replace `config.js`. Hosted publication is retired. The operator-controlled executor
preserves the reviewed artifact bytes and publishes only after exact-set approval.

PWA hosting, tenant routing and asset retention requirements are documented in [pwa.md](pwa.md).
