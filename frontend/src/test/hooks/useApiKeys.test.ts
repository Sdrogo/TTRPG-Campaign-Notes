import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { renderHookWithProviders } from '../utils';
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from '../../hooks/useApiKeys';

vi.mock('../../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

const rawKey = {
  id: 'key-1',
  name: 'Elder Bot',
  prefix: 'exl_Ab3d',
  created_at: '2026-12-09T12:00:00Z',
  last_used_at: null,
};

beforeEach(() => {
  fetchMock.mockReset();
});

describe('useApiKeys', () => {
  it('maps the keys from the wire shape', async () => {
    fetchMock.mockResolvedValue([rawKey]);

    const { result } = renderHookWithProviders(() => useApiKeys());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/account/api-keys');
    expect(result.current.data).toEqual([
      {
        id: 'key-1',
        name: 'Elder Bot',
        prefix: 'exl_Ab3d',
        createdAt: '2026-12-09T12:00:00Z',
        lastUsedAt: null,
      },
    ]);
  });
});

describe('useCreateApiKey', () => {
  it('posts the name and returns the key shown once', async () => {
    fetchMock.mockResolvedValue({ ...rawKey, key: 'exl_secret' });

    const { result } = renderHookWithProviders(() => useCreateApiKey());
    const created = await result.current.mutateAsync('Elder Bot');

    expect(fetchMock).toHaveBeenCalledWith('/account/api-keys', {
      method: 'POST',
      json: { name: 'Elder Bot' },
    });
    expect(created.key).toBe('exl_secret');
    expect(created.prefix).toBe('exl_Ab3d');
  });
});

describe('useRevokeApiKey', () => {
  it('deletes the key by id', async () => {
    fetchMock.mockResolvedValue(undefined);

    const { result } = renderHookWithProviders(() => useRevokeApiKey());
    await result.current.mutateAsync('key-1');

    expect(fetchMock).toHaveBeenCalledWith('/account/api-keys/key-1', {
      method: 'DELETE',
    });
  });
});
