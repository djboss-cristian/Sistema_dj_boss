import { defineConfig, devices } from '@playwright/test';

/**
 * E2E do DJ Boss Sistema.
 * - Só fluxos públicos (sem login): o fluxo logado depende de senha/2FA do dono.
 * - Base: http://localhost:3001 (dev do web). Use DJBOSS_E2E_BASE_URL para testar outra porta/ambiente.
 * - Reaproveita servidor já em execução; sem servidor, sobe `npm run dev` na 3001.
 * See https://playwright.dev/docs/test-configuration.
 */
const baseURL = process.env.DJBOSS_E2E_BASE_URL ?? 'http://localhost:3001';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: process.env.DJBOSS_E2E_BASE_URL
    ? undefined
    : {
        command: 'npm run dev -w @djboss/web -- -p 3001',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
