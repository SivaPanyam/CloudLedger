import type { ApiErrorResponse, ApiSuccessResponse } from './types';

const API_BASE = '/api/v1';
const CSRF_COOKIE_NAME = 'cl_csrf';
const CSRF_HEADER_NAME = 'X-CSRF-Token';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const cookies = document.cookie ? document.cookie.split('; ') : [];
  for (const cookie of cookies) {
    const eqIndex = cookie.indexOf('=');
    if (eqIndex === -1) continue;
    const key = decodeURIComponent(cookie.slice(0, eqIndex));
    if (key === name) {
      return decodeURIComponent(cookie.slice(eqIndex + 1));
    }
  }
  return null;
}

let csrfPromise: Promise<string | null> | null = null;

export async function ensureCsrfToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh) {
    const existing = getCookie(CSRF_COOKIE_NAME);
    if (existing) return existing;
  }

  if (!csrfPromise) {
    csrfPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/csrf`, {
          method: 'GET',
          credentials: 'include',
        });
        if (!res.ok) return getCookie(CSRF_COOKIE_NAME);
        const body = (await res.json()) as ApiSuccessResponse<{ csrfToken: string }>;
        return body?.data?.csrfToken ?? getCookie(CSRF_COOKIE_NAME);
      } catch {
        return getCookie(CSRF_COOKIE_NAME);
      } finally {
        csrfPromise = null;
      }
    })();
  }

  return csrfPromise;
}

export function buildQueryString(
  params?: Record<string, string | number | boolean | undefined | null>,
): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const json = (await res.json()) as Partial<ApiErrorResponse>;
      if (json.error) {
        return new ApiError(
          res.status,
          json.error.code || 'API_ERROR',
          json.error.message || `Request failed with status ${res.status}`,
          json.error.details,
          json.requestId,
        );
      }
    } catch {
      // fallback below
    }
  }
  return new ApiError(
    res.status,
    'HTTP_ERROR',
    res.statusText || `Request failed with status ${res.status}`,
  );
}

interface RequestOptions {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  body?: unknown;
  isFormData?: boolean;
}

async function requestRaw<T, M = Record<string, unknown>>(
  opts: RequestOptions,
  retriedCsrf = false,
): Promise<ApiSuccessResponse<T, M>> {
  const isMutating = opts.method !== 'GET';
  const headers: Record<string, string> = {};

  if (isMutating) {
    const token = await ensureCsrfToken(false);
    if (token) {
      headers[CSRF_HEADER_NAME] = token;
    }
  }

  let bodyInit: BodyInit | undefined;
  if (opts.body !== undefined) {
    if (opts.isFormData && opts.body instanceof FormData) {
      bodyInit = opts.body;
    } else {
      headers['Content-Type'] = 'application/json';
      bodyInit = JSON.stringify(opts.body);
    }
  }

  const res = await fetch(`${API_BASE}${opts.path}`, {
    method: opts.method,
    credentials: 'include',
    headers,
    body: bodyInit,
  });

  if (!res.ok) {
    const apiErr = await parseErrorResponse(res);
    if (
      isMutating &&
      !retriedCsrf &&
      res.status === 403 &&
      (apiErr.code === 'CSRF_TOKEN_INVALID' || apiErr.code === 'CSRF_TOKEN_MISSING')
    ) {
      await ensureCsrfToken(true);
      return requestRaw<T, M>(opts, true);
    }
    throw apiErr;
  }

  return (await res.json()) as ApiSuccessResponse<T, M>;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await requestRaw<T>({ method: 'GET', path });
  return res.data;
}

export async function apiGetWithMeta<T, M>(
  path: string,
): Promise<{ data: T; meta: M }> {
  const res = await requestRaw<T, M>({ method: 'GET', path });
  return { data: res.data, meta: res.meta as M };
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await requestRaw<T>({ method: 'POST', path, body });
  return res.data;
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  const res = await requestRaw<T>({ method: 'PATCH', path, body });
  return res.data;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await requestRaw<T>({ method: 'DELETE', path });
  return res.data;
}

export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const res = await requestRaw<T>({
    method: 'POST',
    path,
    body: formData,
    isFormData: true,
  });
  return res.data;
}

export async function apiDownloadFile(path: string, fallbackFilename: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const disposition = res.headers.get('content-disposition') ?? '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] ?? fallbackFilename;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
