import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { registerAndLoginTestUser } from '../helpers.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';

const app = createApp();

describe('Integration: Projects & Cloud Resources CRUD and Integrity', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('supports project CRUD, pagination, filtering, sorting, archive/restore, and delete protection', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    const p1 = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Beta Service', description: 'API layer' });
    const p2 = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Alpha Service', description: 'Core gateway' });
    const p3 = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Gamma Lab', description: 'Experiments' });

    expect(p1.status).toBe(201);
    expect(p2.status).toBe(201);
    expect(p3.status).toBe(201);

    // Case-insensitive duplicate name rejected with 409
    const dup = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: '  alpha service  ' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PROJECT_NAME_EXISTS');

    // Pagination & sort by name asc
    const page1 = await agent.get('/api/v1/projects?page=1&limit=2&sort=name');
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.data[0].name).toBe('Alpha Service');
    expect(page1.body.data[1].name).toBe('Beta Service');
    expect(page1.body.meta.total).toBe(3);
    expect(page1.body.meta.hasNextPage).toBe(true);

    // Search filter
    const searchRes = await agent.get('/api/v1/projects?search=gateway');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].name).toBe('Alpha Service');

    // Archive Gamma Lab -> cannot create resource on archived project
    const gammaId = p3.body.data._id;
    const archRes = await agent
      .post(`/api/v1/projects/${gammaId}/archive`)
      .set('X-CSRF-Token', csrfToken);
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.status).toBe('archived');

    const resOnArchived = await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: gammaId,
        name: 'blocked-vm',
        resourceType: 'compute',
        provider: 'aws',
        region: 'ap-south-1',
        estimatedMonthlyCostMinor: 100_000,
      });
    expect(resOnArchived.status).toBe(409);
    expect(resOnArchived.body.error.code).toBe('PROJECT_ARCHIVED');

    // Restore Gamma Lab -> can delete unreferenced project
    const restoreRes = await agent
      .post(`/api/v1/projects/${gammaId}/restore`)
      .set('X-CSRF-Token', csrfToken);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.status).toBe('active');

    const delGamma = await agent
      .delete(`/api/v1/projects/${gammaId}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delGamma.status).toBe(200);

    // Attach resource to Alpha -> delete Alpha blocked with PROJECT_IN_USE
    const alphaId = p2.body.data._id;
    await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: alphaId,
        name: 'alpha-node',
        resourceType: 'compute',
        provider: 'aws',
        region: 'ap-south-1',
        estimatedMonthlyCostMinor: 150_000,
      });

    const delAlphaBlocked = await agent
      .delete(`/api/v1/projects/${alphaId}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delAlphaBlocked.status).toBe(409);
    expect(delAlphaBlocked.body.error.code).toBe('PROJECT_IN_USE');
  });

  it('supports resource CRUD, filtering, sorting, and blocks delete/move when referenced by expenses', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app);

    const p1 = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Project One' });
    const p2 = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Project Two' });
    const projectOneId = p1.body.data._id;
    const projectTwoId = p2.body.data._id;

    const r1 = await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: projectOneId,
        name: 'cheap-vm',
        resourceType: 'compute',
        provider: 'aws',
        region: 'ap-south-1',
        status: 'running',
        estimatedMonthlyCostMinor: 100_000,
        utilizationPercentage: 55,
      });
    const r2 = await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: projectOneId,
        name: 'expensive-db',
        resourceType: 'database',
        provider: 'gcp',
        region: 'asia-south1',
        status: 'idle',
        estimatedMonthlyCostMinor: 900_000,
        utilizationPercentage: 4,
      });
    const r3 = await agent
      .post('/api/v1/resources')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: projectTwoId,
        name: 'unreferenced-vm',
        resourceType: 'compute',
        provider: 'azure',
        region: 'centralindia',
        status: 'stopped',
        estimatedMonthlyCostMinor: 300_000,
      });

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(201);

    // Filtering by provider & status
    const gcpIdle = await agent.get('/api/v1/resources?provider=gcp&status=idle');
    expect(gcpIdle.status).toBe(200);
    expect(gcpIdle.body.data).toHaveLength(1);
    expect(gcpIdle.body.data[0].name).toBe('expensive-db');

    // Sorting by estimatedMonthlyCostMinor desc + pagination
    const sorted = await agent.get(
      '/api/v1/resources?sortBy=estimatedMonthlyCostMinor&sortOrder=desc&limit=2&page=1',
    );
    expect(sorted.status).toBe(200);
    expect(sorted.body.data[0].name).toBe('expensive-db');
    expect(sorted.body.data[1].name).toBe('unreferenced-vm');
    expect(sorted.body.meta.total).toBe(3);

    // Link expense to r1
    const exp = await agent
      .post('/api/v1/expenses')
      .set('X-CSRF-Token', csrfToken)
      .send({
        projectId: projectOneId,
        resourceId: r1.body.data._id,
        provider: 'aws',
        category: 'compute',
        description: 'Monthly compute bill',
        amountMinor: 50_000,
        incurredAt: '2026-04-02',
      });
    expect(exp.status).toBe(201);

    // Deleting r1 is blocked with 409 RESOURCE_REFERENCED_BY_EXPENSES
    const delBlocked = await agent
      .delete(`/api/v1/resources/${r1.body.data._id}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delBlocked.status).toBe(409);
    expect(delBlocked.body.error.code).toBe('RESOURCE_REFERENCED_BY_EXPENSES');

    // Moving r1 to Project Two is also blocked with 409 RESOURCE_REFERENCED_BY_EXPENSES
    const moveBlocked = await agent
      .patch(`/api/v1/resources/${r1.body.data._id}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ projectId: projectTwoId });
    expect(moveBlocked.status).toBe(409);
    expect(moveBlocked.body.error.code).toBe('RESOURCE_REFERENCED_BY_EXPENSES');

    // Deleting unreferenced r3 succeeds
    const delOk = await agent
      .delete(`/api/v1/resources/${r3.body.data._id}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delOk.status).toBe(200);
  });
});
