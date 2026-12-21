import { defineConfig, devices } from '@playwright/test'

const port = process.env.P1_WEB_PORT
if (!port || !process.env.P1_PHASE || !process.env.SHADE_API_PROXY_TARGET?.startsWith('http://127.0.0.1:')) {
    throw new Error('Run through scripts/run_p1_i3.py with isolated local services.')
}

export default defineConfig({
    testDir: './e2e/integration',
    testMatch: '**/*.chain.ts',
    workers: 1,
    retries: 0,
    reporter: 'list',
    timeout: 60_000,
    use: { ...devices['Desktop Chrome'], baseURL: `http://andy.localhost:${port}` },
    webServer: {
        command: `yarn dev --host 127.0.0.1 --port ${port} --strictPort`,
        url: `http://127.0.0.1:${port}`,
        reuseExistingServer: false,
        timeout: 30_000,
    },
})
