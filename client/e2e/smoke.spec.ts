import { expect, test } from '@playwright/test';

test.describe('CloudLedger End-to-End Smoke Flow', () => {
  test('register -> create project -> create resource -> record expense -> create budget -> analytics -> reload persistence -> logout', async ({
    page,
  }) => {
    const suffix = Date.now();
    const email = `smoke.${suffix}@cloudledger.in`;
    const password = 'SmokePassword123!';
    const projectName = `Smoke Platform ${suffix}`;
    const resourceName = `smoke-ec2-${suffix}`;
    const expenseDescription = `EC2 compute invoice ${suffix}`;
    const budgetName = `Smoke Monthly Cap ${suffix}`;

    // 1. Register a fresh workspace account
    await page.goto('/register');
    await page.getByLabel(/full name/i).fill('Smoke Tester');
    await page.getByLabel(/work email/i).fill(email);
    await page.getByLabel(/^password$/i).fill(password);
    await page.getByLabel(/confirm password/i).fill(password);
    await page.getByRole('button', { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { name: /finops overview/i }),
    ).toBeVisible();

    // 2. Create Project
    await page.goto('/projects');
    await page.getByRole('button', { name: /new project/i }).click();
    await page.getByLabel(/project name/i).fill(projectName);
    await page.getByLabel(/description/i).fill('E2E smoke verification workload');
    await page.getByRole('dialog').getByRole('button', { name: /create project/i }).click();
    await expect(page.getByText(projectName)).toBeVisible();

    // 3. Create Resource
    await page.goto('/resources/new');
    await page.getByLabel(/^project$/i).selectOption({ label: projectName });
    await page.getByLabel(/resource name/i).fill(resourceName);
    await page.getByLabel(/cloud provider/i).selectOption('aws');
    await page.getByLabel(/resource type/i).fill('ec2');
    await page.getByLabel(/region/i).fill('ap-south-1');
    await page.getByLabel(/estimated monthly cost \(inr\)/i).fill('15000.00');
    await page.getByRole('button', { name: /create resource/i }).click();

    await expect(page).toHaveURL(/\/resources\/[a-f0-9]+$/i);
    await expect(page.getByRole('heading', { name: resourceName })).toBeVisible();

    // 4. Record Expense
    await page.goto('/expenses/new');
    await page.getByLabel(/^project$/i).selectOption({ label: projectName });
    await page.getByLabel(/cloud provider/i).selectOption('aws');
    await page.getByLabel(/category/i).fill('compute');
    await page.getByLabel(/amount \(inr\)/i).fill('4500.00');
    await page.getByLabel(/description/i).fill(expenseDescription);
    await page.getByRole('button', { name: /record expense/i }).click();

    await expect(page).toHaveURL(/\/expenses$/);
    await expect(page.getByText(expenseDescription)).toBeVisible();

    // 5. Create Budget
    await page.goto('/budgets/new');
    await page.getByLabel(/budget name/i).fill(budgetName);
    await page.getByLabel(/monthly limit \(inr\)/i).fill('10000.00');
    await page.getByLabel(/project scope/i).selectOption({ label: projectName });
    await page.getByRole('button', { name: /create budget/i }).click();

    await expect(page).toHaveURL(/\/budgets$/);
    await expect(page.getByText(budgetName)).toBeVisible();

    // 6. View Analytics
    await page.goto('/analytics');
    await expect(
      page.getByRole('heading', { name: /spending analytics & run-rate forecast/i }),
    ).toBeVisible();

    // 7. Reload page and confirm persistence
    await page.reload();
    await expect(
      page.getByRole('heading', { name: /spending analytics & run-rate forecast/i }),
    ).toBeVisible();
    await page.goto('/projects');
    await expect(page.getByText(projectName)).toBeVisible();

    // 8. Logout
    await page.getByRole('button', { name: /smoke tester/i }).click();
    await page.getByRole('button', { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: /sign in to cloudledger/i }),
    ).toBeVisible();
  });
});
