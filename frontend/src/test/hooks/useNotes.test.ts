import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { rawNote } from '../fixtures';
import { renderHookWithProviders } from '../utils';
import { useCreateNote, useDeleteNote } from '../../hooks/useNotes';
import type { QueryClient } from '@tanstack/react-query';
import type { NoteFormValues } from '../../types/note';

vi.mock('../../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

const BASE = '/rooms/room-1/documents/doc-1/notes';
const DETAIL_KEY = ['rooms', 'room-1', 'documents', 'doc-1'];

const form: NoteFormValues = {
  title: 'Porta segreta',
  description: 'Dietro la libreria.',
  visibility: 'selective',
  selectiveUserIds: ['user-2'],
  relationalLink: true,
};

beforeEach(() => {
  fetchMock.mockReset();
});

// Notes arrive embedded in the Document, so every change reloads that one
// Document - and only it: the list carries no Notes.
function spyOnInvalidate(queryClient: QueryClient) {
  return vi.spyOn(queryClient, 'invalidateQueries');
}

describe('useCreateNote', () => {
  it('posts the form as the wire body and reloads the Document', async () => {
    fetchMock.mockResolvedValue(rawNote());
    const { result, queryClient } = renderHookWithProviders(() => useCreateNote('room-1', 'doc-1'));
    const invalidate = spyOnInvalidate(queryClient);

    const created = await result.current.mutateAsync(form);

    expect(fetchMock).toHaveBeenCalledWith(BASE, {
      method: 'POST',
      json: {
        title: 'Porta segreta',
        description: 'Dietro la libreria.',
        visibility: 'selective',
        selective_user_ids: ['user-2'],
        relational_link: true,
      },
    });
    expect(created?.title).toBe('Porta segreta');
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: DETAIL_KEY }));
  });

  it('succeeds and reloads the Document when the created Note is hidden', async () => {
    fetchMock.mockResolvedValue(null);
    const { result, queryClient } = renderHookWithProviders(() => useCreateNote('room-1', 'doc-1'));
    const invalidate = spyOnInvalidate(queryClient);

    await expect(result.current.mutateAsync(form)).resolves.toBeNull();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: DETAIL_KEY });
  });
});

describe('useDeleteNote', () => {
  it('deletes the Note and reloads the Document', async () => {
    fetchMock.mockResolvedValue(undefined);
    const { result, queryClient } = renderHookWithProviders(() => useDeleteNote('room-1', 'doc-1'));
    const invalidate = spyOnInvalidate(queryClient);

    await result.current.mutateAsync('note-1');

    expect(fetchMock).toHaveBeenCalledWith(`${BASE}/note-1`, { method: 'DELETE' });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: DETAIL_KEY }));
  });
});
