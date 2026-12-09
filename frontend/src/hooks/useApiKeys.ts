import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/apiClient';
import type { ApiKey, CreatedApiKey } from '../types/apiKey';

interface RawApiKey {
  id: string;
  name: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
}

interface RawCreatedApiKey extends RawApiKey {
  key: string;
}

const API_KEYS_QUERY_KEY = ['account', 'api-keys'] as const;

function toApiKey(raw: RawApiKey): ApiKey {
  return {
    id: raw.id,
    name: raw.name,
    prefix: raw.prefix,
    createdAt: raw.created_at,
    lastUsedAt: raw.last_used_at,
  };
}

/** Ticket 89: the signed-in user's active keys for apps and bots, newest first. */
export function useApiKeys() {
  return useQuery<ApiKey[]>({
    queryKey: API_KEYS_QUERY_KEY,
    queryFn: async () => (await apiFetch<RawApiKey[]>('/account/api-keys')).map(toApiKey),
  });
}

/** Creates a key with this name; the result carries the key, shown once. */
export function useCreateApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string): Promise<CreatedApiKey> => {
      const raw = await apiFetch<RawCreatedApiKey>('/account/api-keys', {
        method: 'POST',
        json: { name },
      });
      return { ...toApiKey(raw), key: raw.key };
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY }),
  });
}

/** Revokes a key: the app using it stops reading at once. */
export function useRevokeApiKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiFetch<void>(`/account/api-keys/${id}`, { method: 'DELETE' });
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY }),
  });
}
