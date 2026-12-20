import {defineConfig, devices} from '@playwright/test';

export default defineConfig({
    testDir: 'tests',
    testMatch: '**/*.spec.js',
    fullyParallel: true,
    reporter: 'list',
    use: {
        ...devices['Desktop Chrome'],
        baseURL: 'http://localhost:5210',
        // Tests rely on daylight saving time transitions, so the time zone is fixed
        timezoneId: 'Europe/Amsterdam',
        locale: 'en-US',
        viewport: {width: 1200, height: 800}
    },
    webServer: {command: 'npx vite --port 5210 --strictPort --bypass-lock', url: 'http://localhost:5210/tests/page.html'}
});
