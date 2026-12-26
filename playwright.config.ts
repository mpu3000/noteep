import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 20_000,
  // Requests answered by a service worker cannot be watched. `offline.spec.ts` turns it on.
  use: {
    locale: 'en-US',
    actionTimeout: 5_000,
    serviceWorkers: 'block',
    // Animations have their own test, everywhere else they would only be in the way.
    contextOptions: { reducedMotion: 'reduce' },
  },
})
