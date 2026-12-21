import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
    testDir: './qualification',
    workers: 1,
    reporter: 'list',
    use: { baseURL: 'http://127.0.0.1:4178' },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    ],
    webServer: {
        command: 'node scripts/pwaFixture.mjs',
        url: 'http://127.0.0.1:4178',
        reuseExistingServer: false,
    },
})
