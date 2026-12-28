import { expect, test } from '@playwright/test';

test.describe('CloudLedger E2E: Budget Alerts & User Isolation', () => {
  test('triggers budget alert at >=80% spend, persists across reload, and isolates data from a second user', async ({
    browser,
  }) => {
    const suffix = Date.now();
    const emailA = `e2e.alpha.${suffix}@cloudledger.in`;
    const emailB = `e2e.beta.${suffix}@cloudledger.in`;
    const password = 'E2ePassword123!';
    const projectA = `Alpha Isolated ${suffix}`;
    const expenseA = `Alpha GPU invoice ${suffix}`;
    const budgetA = `Alpha Guardrail ${suffix}`;

    // --- User A context ---
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();

    await pageA.goto('/register');
    await pageA.getByLabel(/full name/i).fill('Alpha Owner');
    await pageA.getByLabel(/work email/i).fill(emailA);
    await pageA.getByLabel(/^password$/i).fill(password);
    await pageA.getByLabel(/confirm password/i).fill(password);
    await pageA.getByRole('button', { name: /create account/i }).click();
    await expect(pageA).toHaveURL(/\/$/);

    // Create project A
    await pageA.goto('/projects');
    await pageA.getByRole('button', { name: /new project/i }).click();
    await pageA.getByLabel(/project name/i).fill(projectA);
    await pageA.getByRole('dialog').getByRole('button', { name: /create project/i }).click();
    await expect(pageA.getByText(projectA)).toBeVisible();

    // Capture project A ID via authenticated API response
    const projectsResA = await pageA.evaluate(async () => {
      const res = await fetch('/api/v1/projects', { credentials: 'include' });
      return res.json();
    });
    const projectAId = projectsResA?.data?.find(
      (p: { name: string; _id: string }) => p.name === projectA,
    )?._id;
    expect(projectAId).toBeTruthy();

    // Create budget A = ₹10,000
    await pageA.goto('/budgets/new');
    await pageA.getByLabel(/budget name/i).fill(budgetA);
    await pageA.getByLabel(/monthly limit \(inr\)/i).fill('10000.00');
    await pageA.getByLabel(/project scope/i).selectOption({ label: projectA });
    await pageA.getByRole('button', { name: /create budget/i }).click();
    await expect(pageA).toHaveURL(/\/budgets$/);
    await expect(pageA.getByText(budgetA)).toBeVisible();

    // Record expense A = ₹9,500 (95% -> triggers 80% & 90% alerts)
    await pageA.goto('/expenses/new');
    await pageA.getByLabel(/^project$/i).selectOption({ label: projectA });
    await pageA.getByLabel(/cloud provider/i).selectOption('aws');
    await pageA.getByLabel(/category/i).fill('compute');
    await pageA.getByLabel(/amount \(inr\)/i).fill('9500.00');
    await pageA.getByLabel(/description/i).fill(expenseA);
    await pageA.getByRole('button', { name: /record expense/i }).click();
    await expect(pageA).toHaveURL(/\/expenses$/);
    await expect(pageA.getByText(expenseA)).toBeVisible();

    // Verify Alerts tab shows triggered 80% / 90% alert and survives reload
    await pageA.goto('/budgets?tab=alerts');
    await expect(pageA.getByText(/90% threshold/i).first()).toBeVisible();
    await pageA.reload();
    await expect(pageA.getByText(/90% threshold/i).first()).toBeVisible();

    await contextA.close();

    // --- User B context (strict isolation check) ---
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();

    await pageB.goto('/register');
    await pageB.getByLabel(/full name/i).fill('Beta Observer');
    await pageB.getByLabel(/work email/i).fill(emailB);
    await pageB.getByLabel(/^password$/i).fill(password);
    await pageB.getByLabel(/confirm password/i).fill(password);
    await pageB.getByRole('button', { name: /create account/i }).click();
    await expect(pageB).toHaveURL(/\/$/);

    // User B must NOT see User A's project, expense, or budget in UI
    await pageB.goto('/projects');
    await expect(pageB.getByText(projectA)).toHaveCount(0);

    await pageB.goto('/expenses');
    await expect(pageB.getByText(expenseA)).toHaveCount(0);

    await pageB.goto('/budgets');
    await expect(pageB.getByText(budgetA)).toHaveCount(0);

    // Direct cross-tenant API request must return 404
    const crossTenantStatus = await pageB.evaluate(async (id) => {
      const res = await fetch(`/api/v1/projects/${id}`, { credentials: 'include' });
      return res.status;
    }, projectAId);
    expect(crossTenantStatus).toBe(404);

    await contextB.close();
  });
});
