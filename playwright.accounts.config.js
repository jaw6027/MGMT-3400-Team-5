import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

if (!process.env.CND_ACCOUNT_TEST_DATABASE) {
  const directory = mkdtempSync(join(tmpdir(), 'craftndetail-account-test-'));
  process.env.CND_ACCOUNT_TEST_DATABASE = join(directory, 'studio.sqlite');
  process.once('exit', () => rmSync(directory, { recursive: true, force: true }));
}
process.env.CND_ACCOUNT_TEST_PASSWORD ||= randomBytes(24).toString('base64url');

const port = 5198;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  testMatch: 'accounts.spec.js',
  outputDir: './test-results/accounts',
  use: {
    baseURL,
    headless: true,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    },
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    env: {
      CND_DATABASE: process.env.CND_ACCOUNT_TEST_DATABASE,
      CND_EMPLOYEE_PASSWORD: process.env.CND_ACCOUNT_TEST_PASSWORD,
      CND_ORIGIN: baseURL,
      CND_SECURE_COOKIES: '0',
    },
  },
});
