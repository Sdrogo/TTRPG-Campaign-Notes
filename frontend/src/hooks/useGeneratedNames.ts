import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/apiClient';
import type { NameChoices } from '../types/nameGenerator';

interface RawGeneratedNames {
  names: string[];
}

/**
 * Six random names for `choices` (ticket #494, `GET /rooms/{id}/name-generator`), asked
 * for only while `enabled` (the popover is open). `refetch` gives a new batch ("More
 * names"). Not retried and not kept once closed: every batch is new, and a retry would
 * only spend the throttle (429, 60 a minute per user).
 */
export function useGeneratedNames(
  roomId: string,
  choices: Pick<NameChoices, 'culture' | 'gender' | 'full' | 'latin'>,
  enabled: boolean,
) {
  // Not the whole choices: "Recently used" doesn't change the names.
  const { culture, gender, full, latin } = choices;
  return useQuery({
    queryKey: ['rooms', roomId, 'name-generator', { culture, gender, full, latin }],
    queryFn: async () => {
      const params = new URLSearchParams({
        culture,
        gender,
        full: String(full),
        latin: String(latin),
      });
      const raw = await apiFetch<RawGeneratedNames>(`/rooms/${roomId}/name-generator?${params}`);
      return raw.names;
    },
    enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}
