import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { shadePwaPlugin } from './scripts/pwaAssets'
import { defineConfig } from 'vitest/config'
import type { IncomingMessage } from 'node:http'

export const DEFAULT_LOCAL_LIBRARY_HOST = 'andy.localhost'

export function resolveForwardedLibraryHost(
    host: string | undefined,
): string {
    const browserHost = host
        ?.split(':')[0]
        ?.trim()
        .toLowerCase()

    if (!browserHost || browserHost === 'localhost' || browserHost === '127.0.0.1') {
        return DEFAULT_LOCAL_LIBRARY_HOST
    }

    return browserHost
}

/**
 * API item paths and SPA routes intentionally share names (for example,
 * `/books/:id`). Direct document navigations must reach Vite's history
 * fallback; only fetch/XHR requests belong on the API proxy.
 */
export function bypassApiProxyForHtmlNavigation(
    request: IncomingMessage,
): string | undefined {
    if (request.url?.startsWith('/pdf-library/file')) return undefined
    const accept = request.headers.accept ?? ''

    return accept.includes('text/html')
        ? request.url
        : undefined
}

const repositoryRoot = join(
    dirname(fileURLToPath(import.meta.url)),
)

const packageJson = JSON.parse(
    readFileSync(
        join(repositoryRoot, 'package.json'),
        'utf8',
    ),
) as {
    version?: unknown
}

const appVersion =
    typeof packageJson.version === 'string'
        ? packageJson.version.trim()
        : ''

if (appVersion === '') {
    throw new Error(
        'package.json is missing a valid version.',
    )
}

/**
 * Optional same-origin API proxy for local development.
 *
 * Enable with `SHADE_API_PROXY=1`. Point `public/config.js` `apiBaseUrl` at the
 * Vite origin (for example `http://localhost:5173`) so the browser stays
 * same-origin while Vite forwards API paths to the backend.
 *
 * Default local work does not need the proxy: the backend already allows the
 * Vite origins `http://localhost:5173` and `http://127.0.0.1:5173`.
 */
export function createDevServerProxy() {
    if (process.env.SHADE_API_PROXY !== '1') {
        return undefined
    }

    const target =
        process.env.SHADE_API_PROXY_TARGET ??
        'http://127.0.0.1:8000'

    return {
        '^/(api/)?(health|ready|version|auth|books|albums|artists|authors|people|genres|loans|dashboard|shelves|categories|catalog|library|household-profiles|works|quotes|docs|redoc|openapi\\.json|wishlists|collections|pdf-library|epubs|epub-reader)':
            {
                target,
                changeOrigin: true,
                bypass: bypassApiProxyForHtmlNavigation,
                rewrite: (path: string) => path.replace(/^\/api/u, ''),
                configure: (proxy: {
                    on: (
                        event: 'proxyReq',
                        listener: (
                            proxyRequest: {
                                setHeader: (name: string, value: string) => void
                            },
                            request: IncomingMessage,
                        ) => void,
                    ) => void
                }) => {
                    proxy.on('proxyReq', (proxyRequest, request) => {
                        proxyRequest.setHeader(
                            'X-Forwarded-Host',
                            resolveForwardedLibraryHost(request.headers.host),
                        )
                    })
                },
            },
    }
}

const apiProxy = createDevServerProxy()

export default defineConfig({
    plugins: [react(), shadePwaPlugin()],
    envDir: process.env.SHADE_STEDDING_RELEASE === '1' ? false : undefined,
    define: {
        __APP_VERSION__: JSON.stringify(appVersion),
    },
    server: {
        allowedHosts: ['.localhost', 'dalmo.library.spir.es'],
        ...(apiProxy
            ? {
                  proxy: apiProxy,
              }
            : {}),
    },
    test: {
        environment: 'jsdom',
        setupFiles: './src/test/setup.ts',
        // A full coverage run creates a jsdom instance per worker. Leaving the
        // worker count tied to host CPU capacity can exhaust WSL memory and
        // make otherwise fast tests fail at the timeout boundary.
        maxWorkers: 4,
        include: [
            'src/**/*.{test,spec}.{ts,tsx}',
            'scripts/**/*.{test,spec}.ts',
        ],
        testTimeout: 10_000,
        coverage: {
            provider: 'v8',
            reporter: ['text', 'html', 'json-summary'],
            include: ['src/**/*.{ts,tsx}'],
            exclude: [
                'src/**/*.test.{ts,tsx}',
                'src/api/generated/**',
                'src/vite-env.d.ts',
                'src/main.tsx',
            ],
            thresholds: {
                statements: 20,
                branches: 20,
                functions: 20,
                lines: 20,
            },
        },
    },
})
