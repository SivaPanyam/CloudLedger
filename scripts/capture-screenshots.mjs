import { chromium } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs/promises';

const BASE_URL = process.env.SCREENSHOT_BASE_URL || 'http://localhost:5000';
const DEMO_EMAIL = process.env.DEMO_USER_EMAIL || 'demo@cloudledger.local';
const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'DemoLedger@2026!';
const OUT_DIR = path.resolve(process.cwd(), 'screenshots');

async function waitForPageReady(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1800);
}

async function run() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore expected initial unauthenticated /auth/me 401 on login page
        if (!text.includes('401 (Unauthorized)')) {
          consoleErrors.push(text);
        }
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('response', (res) => {
      const status = res.status();
      const url = res.url();
      if (status >= 400 && !(status === 401 && url.includes('/api/v1/auth/me'))) {
        failedRequests.push(`${status} ${url}`);
      }
    });

    // 11. Login page (light mode, clean, no credentials visible in screenshot)
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      localStorage.setItem('cl_theme', 'light');
      document.documentElement.classList.remove('dark');
    });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '11-login.png'),
      fullPage: false,
    });

    // Sign in with seeded demo account
    await page.getByLabel(/email address/i).fill(DEMO_EMAIL);
    await page.getByLabel(/^password$/i).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL(`${BASE_URL}/`, { timeout: 15000 });
    await page.waitForTimeout(4500);
    await waitForPageReady(page);

    // 01. Dashboard (light)
    await page.screenshot({
      path: path.join(OUT_DIR, '01-dashboard.png'),
      fullPage: true,
    });

    // 02. Resource Inventory
    await page.goto(`${BASE_URL}/resources`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '02-resource-inventory.png'),
      fullPage: false,
    });

    // 03. Resource Details (click first resource link)
    const firstResourceLink = page.locator('tbody tr a[href^="/resources/"]').first();
    await firstResourceLink.click();
    await page.waitForURL(/\/resources\/[a-f0-9]+$/i, { timeout: 10000 });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '03-resource-details.png'),
      fullPage: false,
    });

    // 04. Expense Management
    await page.goto(`${BASE_URL}/expenses`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '04-expense-management.png'),
      fullPage: false,
    });

    // 12. CSV Import
    await page.goto(`${BASE_URL}/expenses/import`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '12-csv-import.png'),
      fullPage: false,
    });

    // 05. Budget Management
    await page.goto(`${BASE_URL}/budgets`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '05-budget-management.png'),
      fullPage: false,
    });

    // 06. Analytics
    await page.goto(`${BASE_URL}/analytics`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '06-analytics.png'),
      fullPage: true,
    });

    // 07. Optimization
    await page.goto(`${BASE_URL}/optimization`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '07-optimization.png'),
      fullPage: true,
    });

    // 08. Activity
    await page.goto(`${BASE_URL}/activity`, { waitUntil: 'networkidle' });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '08-activity.png'),
      fullPage: false,
    });

    // 09. Dark Mode Dashboard
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      localStorage.setItem('cl_theme', 'dark');
      document.documentElement.classList.add('dark');
    });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '09-dark-mode.png'),
      fullPage: true,
    });

    // Quick responsive overflow audit across representative viewports
    const overflowIssues = [];
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      );
      if (overflows) {
        overflowIssues.push(`${vp.width}x${vp.height} horizontal overflow on /`);
      }
    }

    // 10. Mobile Dashboard (390x844, light)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      localStorage.setItem('cl_theme', 'light');
      document.documentElement.classList.remove('dark');
    });
    await waitForPageReady(page);
    await page.screenshot({
      path: path.join(OUT_DIR, '10-mobile-dashboard.png'),
      fullPage: false,
    });

    console.log(
      JSON.stringify(
        {
          captured: 12,
          consoleErrors,
          pageErrors,
          failedRequests,
          overflowIssues,
        },
        null,
        2,
      ),
    );

    if (pageErrors.length > 0 || failedRequests.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
