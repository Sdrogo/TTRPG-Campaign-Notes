import { applyPalette, currentPalette } from '../../lib/palette';
import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiDownload, apiFetch } from '../../lib/apiClient';
import { saveBlob } from '../../lib/roomExport';
import { forgetSession, signOut as authSignOut } from '../../lib/auth';
import { rawAccount } from '../fixtures';
import { renderHookWithProviders } from '../utils';
import {
  useAccount,
  useDeleteAccount,
  useExportPersonalData,
  useImportAvatar,
  useRemoveAvatar,
  useSignOut,
  useUpdateDocumentLayout,
  useUpdateProfile,
  useUploadAvatar,
} from '../../hooks/useAccount';

vi.mock('../../lib/apiClient', () => ({ apiFetch: vi.fn(), apiDownload: vi.fn() }));
vi.mock('../../lib/roomExport', () => ({ saveBlob: vi.fn() }));
vi.mock('../../lib/auth', () => ({ signOut: vi.fn(), forgetSession: vi.fn() }));

const navigate = vi.fn();
vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<typeof import('react-router-dom')>('react-router-dom')),
  useNavigate: () => navigate,
}));

const fetchMock = vi.mocked(apiFetch);
const signOut = vi.mocked(authSignOut);

beforeEach(() => {
  fetchMock.mockReset();
  navigate.mockReset();
  signOut.mockReset();
});

describe('useAccount', () => {
  it('maps the account profile', async () => {
    fetchMock.mockResolvedValue(rawAccount({ pronouns: 'lei', avatar_url: 'http://a/v.webp' }));

    const { result } = renderHookWithProviders(() => useAccount(true));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledWith('/account');
    expect(result.current.data).toEqual({
      userId: 'user-1',
      email: 'io@example.com',
      displayName: 'Io',
      pronouns: 'lei',
      bio: null,
      avatarUrl: 'http://a/v.webp',
      appAdmin: false,
      colorPalette: 'standard',
      documentLayout: 'columns',
    });
  });

  it("draws the account's map palette (spec 78)", async () => {
    fetchMock.mockResolvedValue(rawAccount({ color_palette: 'tritan' }));

    const { result } = renderHookWithProviders(() => useAccount(true));

    await waitFor(() => expect(result.current.data?.colorPalette).toBe('tritan'));
    await waitFor(() => expect(currentPalette()).toBe('tritan'));
    applyPalette('standard');
  });

  it('reads one column only when the account chose it (ticket 86)', async () => {
    fetchMock.mockResolvedValue(rawAccount({ document_layout: 'single' }));

    const { result } = renderHookWithProviders(() => useAccount(true));

    await waitFor(() => expect(result.current.data?.documentLayout).toBe('single'));
  });

  it('marks an app admin', async () => {
    fetchMock.mockResolvedValue(rawAccount({ app_admin: true }));

    const { result } = renderHookWithProviders(() => useAccount(true));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.appAdmin).toBe(true);
  });

  it('does not fetch while disabled', () => {
    renderHookWithProviders(() => useAccount(false));

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('useUpdateProfile', () => {
  it('patches the account with the raw patch body', async () => {
    fetchMock.mockResolvedValue(rawAccount({ display_name: 'Nuovo' }));

    const { result } = renderHookWithProviders(() => useUpdateProfile());
    await result.current.mutateAsync({ display_name: 'Nuovo', pronouns: null, bio: null });

    expect(fetchMock).toHaveBeenCalledWith('/account', {
      method: 'PATCH',
      json: { display_name: 'Nuovo', pronouns: null, bio: null },
    });
  });

  // The response is the whole profile, so it's written straight into the
  // cache rather than refetched.
  it('writes the returned profile into the account cache', async () => {
    fetchMock.mockResolvedValue(rawAccount({ display_name: 'Nuovo' }));
    const { result, queryClient } = renderHookWithProviders(() => useUpdateProfile());

    await result.current.mutateAsync({ display_name: 'Nuovo', pronouns: null, bio: null });

    await waitFor(() =>
      expect(queryClient.getQueryData(['account'])).toMatchObject({ displayName: 'Nuovo' }),
    );
  });

  // Other members see this user's name and avatar in every Room they share.
  it('invalidates every member list, and nothing else', async () => {
    fetchMock.mockResolvedValue(rawAccount());
    const { result, queryClient } = renderHookWithProviders(() => useUpdateProfile());
    queryClient.setQueryData(['rooms', 'room-1', 'members'], []);
    queryClient.setQueryData(['rooms', 'room-1', 'documents'], []);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await result.current.mutateAsync({ display_name: 'Io', pronouns: null, bio: null });

    await waitFor(() => expect(invalidate).toHaveBeenCalled());
    const predicate = invalidate.mock.calls[0]?.[0]?.predicate;
    expect(predicate?.({ queryKey: ['rooms', 'room-1', 'members'] } as never)).toBe(true);
    expect(predicate?.({ queryKey: ['rooms', 'room-1', 'documents'] } as never)).toBe(false);
  });
});

describe('useUpdateDocumentLayout (ticket 86)', () => {
  it('stores one column, and the default two columns as null', async () => {
    fetchMock.mockResolvedValue(rawAccount({ document_layout: 'single' }));
    const { result, queryClient } = renderHookWithProviders(() => useUpdateDocumentLayout());

    await result.current.mutateAsync('single');
    expect(fetchMock).toHaveBeenLastCalledWith('/account', {
      method: 'PATCH',
      json: { document_layout: 'single' },
    });
    await waitFor(() =>
      expect(queryClient.getQueryData(['account'])).toMatchObject({ documentLayout: 'single' }),
    );

    fetchMock.mockResolvedValue(rawAccount());
    await result.current.mutateAsync('columns');
    expect(fetchMock).toHaveBeenLastCalledWith('/account', {
      method: 'PATCH',
      json: { document_layout: null },
    });
  });
});

describe('avatar mutations', () => {
  it('uploads an avatar as multipart', async () => {
    fetchMock.mockResolvedValue(rawAccount());

    const { result } = renderHookWithProviders(() => useUploadAvatar());
    await result.current.mutateAsync(new File(['bytes'], 'me.png', { type: 'image/png' }));

    const [path, init] = fetchMock.mock.calls[0] as [string, { formData: FormData }];
    expect(path).toBe('/account/avatar');
    expect((init.formData.get('file') as File).name).toBe('me.png');
  });

  it('imports an avatar from a URL', async () => {
    fetchMock.mockResolvedValue(rawAccount());

    const { result } = renderHookWithProviders(() => useImportAvatar());
    await result.current.mutateAsync('https://example.com/me.png');

    expect(fetchMock).toHaveBeenCalledWith('/account/avatar/from-url', {
      method: 'POST',
      json: { url: 'https://example.com/me.png' },
    });
  });

  it('removes an avatar and stores the profile that comes back', async () => {
    fetchMock.mockResolvedValue(rawAccount({ avatar_url: null }));
    const { result, queryClient } = renderHookWithProviders(() => useRemoveAvatar());

    await result.current.mutateAsync();

    expect(fetchMock).toHaveBeenCalledWith('/account/avatar', { method: 'DELETE' });
    await waitFor(() =>
      expect(queryClient.getQueryData(['account'])).toMatchObject({ avatarUrl: null }),
    );
  });
});

describe('useSignOut', () => {
  // Cached Rooms and profiles belong to the user who just left; the next
  // person signing in on this browser must not see them.
  it('clears the whole cache and returns home', async () => {
    signOut.mockResolvedValue(undefined);
    const { result, queryClient } = renderHookWithProviders(() => useSignOut());
    queryClient.setQueryData(['rooms'], [{ id: 'room-1' }]);

    await result.current.mutateAsync();

    await waitFor(() => {
      expect(queryClient.getQueryData(['rooms'])).toBeUndefined();
      expect(navigate).toHaveBeenCalledWith('/');
    });
  });

  it('throws when the backend refuses to sign out, leaving the cache alone', async () => {
    signOut.mockRejectedValue(new Error('network'));
    const { result, queryClient } = renderHookWithProviders(() => useSignOut());
    queryClient.setQueryData(['rooms'], [{ id: 'room-1' }]);

    await expect(result.current.mutateAsync()).rejects.toThrow('network');
    expect(queryClient.getQueryData(['rooms'])).toEqual([{ id: 'room-1' }]);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('useExportPersonalData', () => {
  it('downloads the personal data and saves it as a dated JSON file', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 9, 15, 0));
    const blob = new Blob(['{}'], { type: 'application/json' });
    vi.mocked(apiDownload).mockResolvedValue(blob);
    const { result } = renderHookWithProviders(() => useExportPersonalData());

    await result.current.mutateAsync();

    expect(apiDownload).toHaveBeenCalledWith('/account/export');
    expect(saveBlob).toHaveBeenCalledWith(blob, 'ex-libris-my-data-2026-10-09.json');
    vi.useRealTimers();
  });
});

describe('useDeleteAccount', () => {
  // Spec 31_1: the server erases the account; this device then forgets the
  // session locally (the server no longer has it) and every cached response.
  it('deletes the account, signs out locally, clears the cache and returns home', async () => {
    fetchMock.mockResolvedValue(undefined);
    const { result, queryClient } = renderHookWithProviders(() => useDeleteAccount());
    queryClient.setQueryData(['rooms'], [{ id: 'room-1' }]);

    await result.current.mutateAsync();

    expect(fetchMock).toHaveBeenCalledWith('/account', {
      method: 'DELETE',
      json: { confirmation: 'DELETE' },
    });
    expect(forgetSession).toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(queryClient.getQueryData(['rooms'])).toBeUndefined();
      expect(navigate).toHaveBeenCalledWith('/');
    });
  });

  it('keeps the session when the server refuses', async () => {
    fetchMock.mockRejectedValue(new Error('last Master'));
    const { result } = renderHookWithProviders(() => useDeleteAccount());

    await expect(result.current.mutateAsync()).rejects.toThrow('last Master');
    expect(signOut).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
});
