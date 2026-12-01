import type {
  CampaignDetail,
  CampaignSummary,
  FetchReport,
  RemoteCampaign,
} from './types.js';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

async function request<T>(path: string, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: { Accept: 'application/json' },
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const error = body as { code?: string; message?: string } | null;
    throw new ApiError(
      error?.code ?? 'http_error',
      error?.message ?? `HTTP ${response.status}`,
      response.status,
    );
  }

  return body as T;
}

export const api = {
  listCampaigns: () => request<CampaignSummary[]>('/campaigns'),
  getCampaign: (id: number) => request<CampaignDetail>(`/campaigns/${id}`),
  getRemote: (id: number) => request<RemoteCampaign>(`/campaigns/${id}/remote`),
  fetchAll: () => request<FetchReport>('/fetch', 'POST'),
  fetchOne: (id: number) => request<FetchReport>(`/campaigns/${id}/fetch`, 'POST'),
  pull: (id: number) => request<{ pulled: true }>(`/campaigns/${id}/pull`, 'POST'),
};

export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}
