import { defineConfig } from '@playwright/test';

// The Django backend must be running on :5000 (cd backend && .venv/bin/python manage.py runserver 5000).
// The Vite dev server is started automatically if it is not already running.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174/Speak-AI/',
    channel: 'chrome', // system Chrome: no browser download needed
    // A fake microphone, so the Speaking recorder can be exercised without hardware
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort',
    url: 'http://localhost:5174/Speak-AI/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
