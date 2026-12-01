import type {
  CampaignChange,
  CampaignDetail,
  CampaignPatch,
  CampaignSummary,
  CreateCampaignBody,
  CreateOptions,
  FetchReport,
  OfferCatalogItem,
  OfferPatch,
  RemoteCampaign,
  StreamPatch,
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

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

async function request<T>(
  path: string,
  options: { method?: Method; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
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
  listOffers: (query = '') =>
    request<OfferCatalogItem[]>(query ? `/offers?q=${encodeURIComponent(query)}` : '/offers'),
  createOptions: () => request<CreateOptions>('/create-options'),
  createCampaign: (body: CreateCampaignBody) =>
    request<CampaignDetail>('/campaigns', { method: 'POST', body }),
  fetchAll: () => request<FetchReport>('/fetch', { method: 'POST' }),
  fetchOne: (id: number) => request<FetchReport>(`/campaigns/${id}/fetch`, { method: 'POST' }),
  pull: (id: number) => request<{ pulled: true }>(`/campaigns/${id}/pull`, { method: 'POST' }),
  push: (id: number) =>
    request<{ pushed: true; changes: number }>(`/campaigns/${id}/push`, { method: 'POST' }),
  patchCampaign: (id: number, patch: CampaignPatch) =>
    request<CampaignDetail>(`/campaigns/${id}`, { method: 'PATCH', body: patch }),
  patchStream: (id: number, streamId: number, patch: StreamPatch) =>
    request<CampaignDetail>(`/campaigns/${id}/streams/${streamId}`, { method: 'PATCH', body: patch }),
  putOffer: (id: number, streamId: number, offerId: number, patch: OfferPatch) =>
    request<CampaignDetail>(`/campaigns/${id}/streams/${streamId}/offers/${offerId}`, {
      method: 'PUT',
      body: patch,
    }),
  setOfferFixed: (id: number, streamId: number, offerId: number, fixed: boolean) =>
    request<CampaignDetail>(`/campaigns/${id}/streams/${streamId}/offers/${offerId}/fixed`, {
      method: 'PUT',
      body: { fixed },
    }),
  setOfferRemoved: (id: number, streamId: number, offerId: number, removed: boolean) =>
    request<CampaignDetail>(`/campaigns/${id}/streams/${streamId}/offers/${offerId}/removed`, {
      method: 'PUT',
      body: { removed },
    }),
  removeOffer: (id: number, streamId: number, offerId: number) =>
    request<CampaignDetail>(`/campaigns/${id}/streams/${streamId}/offers/${offerId}`, {
      method: 'DELETE',
    }),
  revertField: (id: number, change: CampaignChange) =>
    request<CampaignDetail>(
      `/campaigns/${id}/draft/field?entityType=${change.entityType}&entityKey=${encodeURIComponent(change.entityKey)}&field=${change.field}`,
      { method: 'DELETE' },
    ),
  discardDraft: (id: number) =>
    request<CampaignDetail>(`/campaigns/${id}/draft`, { method: 'DELETE' }),
};

export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}
