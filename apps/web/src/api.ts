export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
};

export type DocumentRecord = {
  id: string;
  name: string;
  mimeType: string;
  fileSize: string;
  pageCount: number | null;
  operation: string | null;
  createdAt: string;
  downloadUrl: string;
};

export type DashboardData = {
  recentDocuments: DocumentRecord[];
  storageUsedBytes: string;
  storageLimitBytes: string;
  weeklyCreated: Array<{ date: string; count: number }>;
};

export type AdminAnalyticsData = {
  totalUsers: number;
  totalDocuments: number;
  totalStorageBytes: string;
  backblazeStorageLimitBytes: string;
  totalVisits: string;
  activeSessions: number;
  weeklySignups: Array<{ date: string; count: number }>;
};

export type ShareLinkResponse = {
  downloadUrl: string;
  expiresAt: string;
};

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ??
  'https://docuflow-io.onrender.com'
).replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const message = typeof payload === 'object' && payload !== null && 'error' in payload &&
      typeof payload.error === 'string'
      ? payload.error
      : `The request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return response;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, options);
  if (response.status === 204) return undefined as T;
  try {
    return await response.json() as T;
  } catch {
    throw new ApiError('The server returned an invalid response.', response.status);
  }
}
