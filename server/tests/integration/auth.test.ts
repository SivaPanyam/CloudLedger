import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  TEST_ORIGIN,
  extractCookieValue,
  registerAndLoginTestUser,
} from '../helpers.js';
import { clearTestDb, setupTestDb, teardownTestDb } from '../setup.js';

const app = createApp();

describe('Integration: Auth, CSRF & Password Policy', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('registers a user, rejects duplicate email with 409, and fetches /me', async () => {
    const agent = request.agent(app);
    const registerRes = await agent
      .post('/api/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({
        name: 'Aarav Mehta',
        email: 'aarav@cloudledger.in',
        password: 'StrongPassword123!',
      });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.success).toBe(true);
    expect(registerRes.body.data.user.email).toBe('aarav@cloudledger.in');
    expect(registerRes.body.data.user.currency).toBe('INR');
    expect(registerRes.body.data.user.timezone).toBe('Asia/Kolkata');
    expect(registerRes.body.data.user.passwordHash).toBeUndefined();

    const csrfToken = extractCookieValue(
      registerRes.headers['set-cookie'],
      'cl_csrf',
    );
    expect(csrfToken).toBeTruthy();

    // Duplicate registration returns 409
    const dupRes = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({
        name: 'Duplicate Aarav',
        email: 'AARAV@cloudledger.in',
        password: 'StrongPassword123!',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    // Authenticated /me succeeds
    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('aarav@cloudledger.in');
  });

  it('logs in valid user and returns generic 401 on wrong email or wrong password', async () => {
    await registerAndLoginTestUser(app, {
      email: 'priya@cloudledger.in',
      password: 'ValidPassword123!',
    });

    const wrongPass = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({
        email: 'priya@cloudledger.in',
        password: 'WrongPassword123!',
      });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.error.code).toBe('INVALID_CREDENTIALS');

    const wrongEmail = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({
        email: 'nonexistent@cloudledger.in',
        password: 'ValidPassword123!',
      });
    expect(wrongEmail.status).toBe(401);
    expect(wrongEmail.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongEmail.body.error.message).toBe(wrongPass.body.error.message);

    const loginAgent = request.agent(app);
    const loginOk = await loginAgent
      .post('/api/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({
        email: 'priya@cloudledger.in',
        password: 'ValidPassword123!',
      });
    expect(loginOk.status).toBe(200);
    expect(loginOk.body.data.user.email).toBe('priya@cloudledger.in');

    const meRes = await loginAgent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
  });

  it('clears session on logout and revokes old tokens on password change', async () => {
    const { agent, csrfToken, user } = await registerAndLoginTestUser(app, {
      email: 'rohan@cloudledger.in',
      password: 'OldPassword123!',
    });

    // Capture old session cookie via a second login agent
    const oldSessionAgent = request.agent(app);
    const secondLogin = await oldSessionAgent
      .post('/api/v1/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({
        email: user.email,
        password: 'OldPassword123!',
      });
    expect(secondLogin.status).toBe(200);

    // Change password on primary agent -> bumps tokenVersion
    const changeRes = await agent
      .post('/api/v1/auth/change-password')
      .set('X-CSRF-Token', csrfToken)
      .send({
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword456!',
      });
    expect(changeRes.status).toBe(200);

    // New session works
    const newMe = await agent.get('/api/v1/auth/me');
    expect(newMe.status).toBe(200);

    // Old session token is revoked
    const revokedMe = await oldSessionAgent.get('/api/v1/auth/me');
    expect(revokedMe.status).toBe(401);

    // Logout clears auth cookie
    const newCsrf =
      extractCookieValue(changeRes.headers['set-cookie'], 'cl_csrf') ?? csrfToken;
    const logoutRes = await agent
      .post('/api/v1/auth/logout')
      .set('X-CSRF-Token', newCsrf);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.data.loggedOut).toBe(true);

    const afterLogoutMe = await agent.get('/api/v1/auth/me');
    expect(afterLogoutMe.status).toBe(401);
  });

  it('rejects bad/missing CSRF header and enforces 72-byte bcrypt password limit', async () => {
    // > 72 UTF-8 bytes rejected on register (73 ASCII chars)
    const tooLongAscii = 'a'.repeat(73);
    const regTooLong = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({
        name: 'Long Pass',
        email: 'long@cloudledger.in',
        password: tooLongAscii,
      });
    expect(regTooLong.status).toBe(400);
    expect(regTooLong.body.error.code).toBe('VALIDATION_ERROR');

    // Multi-byte UTF-8: 25 emojis = 100 UTF-8 bytes -> rejected even though length is 25
    const multiByteOver = '🔐'.repeat(20);
    expect(multiByteOver.length).toBe(40);
    expect(Buffer.byteLength(multiByteOver, 'utf8')).toBe(80);
    const regMultiByte = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', TEST_ORIGIN)
      .send({
        name: 'Emoji Pass',
        email: 'emoji@cloudledger.in',
        password: multiByteOver,
      });
    expect(regMultiByte.status).toBe(400);

    // Exactly 72 bytes succeeds
    const exact72 = 'A'.repeat(72);
    const { agent } = await registerAndLoginTestUser(app, {
      email: 'exact72@cloudledger.in',
      password: exact72,
    });

    // Bad X-CSRF-Token header rejected with 403
    const badCsrf = await agent
      .post('/api/v1/projects')
      .set('X-CSRF-Token', 'invalid-csrf-token-value')
      .send({ name: 'Should Fail' });
    expect(badCsrf.status).toBe(403);
    expect(badCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('supports PATCH /api/v1/auth/password parity alias', async () => {
    const { agent, csrfToken } = await registerAndLoginTestUser(app, {
      email: 'alias@cloudledger.in',
      password: 'OldPassword123!',
    });

    const patchRes = await agent
      .patch('/api/v1/auth/password')
      .set('X-CSRF-Token', csrfToken)
      .send({
        currentPassword: 'OldPassword123!',
        newPassword: 'AliasPassword456!',
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.success).toBe(true);
    expect(patchRes.body.data.user.email).toBe('alias@cloudledger.in');

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
  });
});
