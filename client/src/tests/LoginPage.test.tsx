import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../hooks/useAuth';
import * as apiModule from '../lib/api';
import type { User } from '../lib/types';
import { LoginPage } from '../pages/LoginPage';
import { renderWithProviders } from './testUtils';

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api');
  return {
    ...actual,
    ensureCsrfToken: vi.fn().mockResolvedValue('mock-csrf-token'),
    apiGet: vi.fn(),
    apiPost: vi.fn(),
  };
});

const mockedApiGet = vi.mocked(apiModule.apiGet);
const mockedApiPost = vi.mocked(apiModule.apiPost);

const SAMPLE_USER: User = {
  id: '65f1a2b3c4d5e6f7a8b9c0d1',
  name: 'Aarav Mehta',
  email: 'aarav@cloudledger.in',
  role: 'user',
  currency: 'INR',
  timezone: 'Asia/Kolkata',
  lastLoginAt: '2026-03-01T10:00:00.000Z',
  createdAt: '2026-03-01T09:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
};

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedApiGet.mockRejectedValue(
      new apiModule.ApiError(401, 'AUTH_REQUIRED', 'Authentication required'),
    );
  });

  function renderLogin() {
    return renderWithProviders(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>,
      { initialEntries: ['/login'] },
    );
  }

  it('renders the login form controls and demo helper', () => {
    renderLogin();

    expect(
      screen.getByRole('heading', { name: /sign in to cloudledger/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /fill demo credentials/i }),
    ).toBeInTheDocument();
  });

  it('validates empty and invalid email submission without calling auth API', async () => {
    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    expect(mockedApiPost).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/email address/i), 'not-an-email');
    await user.type(screen.getByLabelText(/password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(mockedApiPost).not.toHaveBeenCalled();
  });

  it('submits valid credentials and calls the auth login API', async () => {
    const user = userEvent.setup();
    mockedApiPost.mockResolvedValueOnce({ user: SAMPLE_USER });

    renderLogin();

    await user.type(screen.getByLabelText(/email address/i), 'aarav@cloudledger.in');
    await user.type(screen.getByLabelText(/password/i), 'StrongPassword123!');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(mockedApiPost).toHaveBeenCalledWith('/auth/login', {
        email: 'aarav@cloudledger.in',
        password: 'StrongPassword123!',
      });
    });
  });

  it('displays server error message when login fails', async () => {
    const user = userEvent.setup();
    mockedApiPost.mockRejectedValueOnce(
      new apiModule.ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'),
    );

    renderLogin();

    await user.type(screen.getByLabelText(/email address/i), 'aarav@cloudledger.in');
    await user.type(screen.getByLabelText(/password/i), 'WrongPassword!');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password',
    );
  });
});
