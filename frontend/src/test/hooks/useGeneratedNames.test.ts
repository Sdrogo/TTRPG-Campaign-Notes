import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { renderHookWithProviders } from '../utils';
import { useGeneratedNames } from '../../hooks/useGeneratedNames';
import type { NameChoices } from '../../types/nameGenerator';

vi.mock('../../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);
const choices: NameChoices = { culture: 'japanese', gender: 'female', full: false, latin: false, recent: [] };

beforeEach(() => {
  fetchMock.mockReset();
});

describe('useGeneratedNames', () => {
  it('asks the Room for names with every choice', async () => {
    fetchMock.mockResolvedValue({ names: ['春香', '花子'] });

    const { result } = renderHookWithProviders(() => useGeneratedNames('room-1', choices, true));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith(
      '/rooms/room-1/name-generator?culture=japanese&gender=female&full=false&latin=false',
    );
    expect(result.current.data).toEqual(['春香', '花子']);
  });

  it('asks nothing while the generator is closed', () => {
    renderHookWithProviders(() => useGeneratedNames('room-1', choices, false));
    expect(fetchMock).not.toHaveBeenCalled();
  });

});
