import type { Express } from 'express';
import request from 'supertest';

export const TEST_ORIGIN = 'http://localhost:5173';

export function extractCookieValue(
  setCookieHeaders: string[] | string | undefined,
  cookieName: string,
): string | null {
  if (!setCookieHeaders) return null;
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : [setCookieHeaders];

  for (const header of list) {
    const [pair] = header.split(';');
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const name = pair.slice(0, eqIndex).trim();
    const val = pair.slice(eqIndex + 1).trim();
    if (name === cookieName) {
      return decodeURIComponent(val);
    }
  }
  return null;
}

export interface AuthenticatedTestSession {
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  user: {
    id: string;
    name: string;
    email: string;
    currency: string;
    timezone: string;
  };
}

export async function registerAndLoginTestUser(
  app: Express,
  overrides: { name?: string; email?: string; password?: string } = {},
): Promise<AuthenticatedTestSession> {
  const agent = request.agent(app);
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const payload = {
    name: overrides.name ?? 'Test Engineer',
    email: overrides.email ?? `engineer-${uniqueSuffix}@cloudledger.in`,
    password: overrides.password ?? 'SecurePass123!',
  };

  const res = await agent
    .post('/api/v1/auth/register')
    .set('Origin', TEST_ORIGIN)
    .send(payload);

  if (res.status !== 201) {
    throw new Error(
      `Failed to register test user (status ${res.status}): ${JSON.stringify(res.body)}`,
    );
  }

  const csrfToken = extractCookieValue(res.headers['set-cookie'], 'cl_csrf');
  if (!csrfToken) {
    throw new Error('Expected cl_csrf cookie after registration');
  }

  return {
    agent,
    csrfToken,
    user: res.body.data.user,
  };
}
