import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError } from '../../../lib/notify';
import { renderWithProviders } from '../../utils';
import { ApiKeysSection } from '../../../components/account/ApiKeysSection';

vi.mock('../../../lib/apiClient', () => ({ apiFetch: vi.fn() }));
vi.mock('../../../lib/notify', () => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);

type Init = { method?: string; json?: unknown } | undefined;

const rawKey = (overrides: Record<string, unknown> = {}) => ({
  id: 'key-1',
  name: 'Elder Bot',
  prefix: 'exl_Ab3d',
  created_at: '2026-12-01T12:00:00Z',
  last_used_at: null,
  ...overrides,
});

/** Serves this list; `write` answers POST and DELETE. */
function serve(
  keys: unknown,
  write: (path: string, init: Init) => Promise<unknown> = () => Promise.resolve(undefined),
) {
  fetchMock.mockImplementation((path: string, init?: Init) => {
    if (init?.method) return write(path, init) as never;
    return Promise.resolve(keys) as never;
  });
}

function render() {
  renderWithProviders(<ApiKeysSection />);
  return { user: userEvent.setup() };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(notifyError).mockClear();
});

describe('ApiKeysSection', () => {
  it('says when there is no key yet', async () => {
    serve([]);
    render();

    expect(await screen.findByText('Nessuna chiave.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Crea chiave' })).toBeDisabled();
  });

  it('says when the keys cannot be loaded', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render();

    expect(await screen.findByText('Impossibile caricare le chiavi.')).toBeInTheDocument();
  });

  it('lists keys by name and prefix only, used or never used', async () => {
    serve([
      rawKey(),
      rawKey({
        id: 'key-2',
        name: 'Altro',
        prefix: 'exl_Zz9y',
        last_used_at: '2026-12-09T11:00:00Z',
      }),
    ]);
    render();

    expect(await screen.findByText('Elder Bot')).toBeInTheDocument();
    expect(screen.getByText('exl_Ab3d…')).toBeInTheDocument();
    expect(screen.getByText(/mai usata/)).toBeInTheDocument();
    expect(screen.getByText(/^usata /)).toBeInTheDocument();
  });

  it('creates a key and shows it once, with a copy button', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    serve([], (path, init) =>
      Promise.resolve(
        path === '/account/api-keys' && init?.method === 'POST'
          ? { ...rawKey(), key: 'exl_secret' }
          : undefined,
      ),
    );
    const { user } = render();
    await screen.findByText('Nessuna chiave.');

    await user.type(screen.getByRole('textbox', { name: 'Nome' }), 'Elder Bot');
    await user.click(screen.getByRole('button', { name: 'Crea chiave' }));

    expect(fetchMock).toHaveBeenCalledWith('/account/api-keys', {
      method: 'POST',
      json: { name: 'Elder Bot' },
    });
    expect(await screen.findByDisplayValue('exl_secret')).toHaveAttribute('readonly');
    expect(screen.getByRole('textbox', { name: 'Nome' })).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Copia' }));
    expect(await screen.findByRole('button', { name: 'Copiato' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Fatto' }));
    expect(screen.queryByDisplayValue('exl_secret')).not.toBeInTheDocument();
  });

  it('reports a refused key', async () => {
    serve([], () => Promise.reject(new Error('too many')));
    const { user } = render();
    await screen.findByText('Nessuna chiave.');

    await user.type(screen.getByRole('textbox', { name: 'Nome' }), 'Sesta');
    await user.click(screen.getByRole('button', { name: 'Crea chiave' }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  it('revokes a key after confirming, and can cancel', async () => {
    serve([rawKey()]);
    const { user } = render();
    await screen.findByText('Elder Bot');

    await user.click(screen.getByRole('button', { name: 'Revoca' }));
    await user.click(await screen.findByRole('button', { name: 'Annulla' }));
    expect(fetchMock).not.toHaveBeenCalledWith('/account/api-keys/key-1', {
      method: 'DELETE',
    });

    await user.click(screen.getByRole('button', { name: 'Revoca' }));
    expect(await screen.findByText(/Revocare «Elder Bot»\?/)).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: 'Revoca' });
    await user.click(buttons[buttons.length - 1]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/account/api-keys/key-1', {
        method: 'DELETE',
      }),
    );
  });

  it('shows the key as busy while it is revoked', async () => {
    serve([rawKey()], () => new Promise(() => undefined));
    const { user } = render();
    await screen.findByText('Elder Bot');

    await user.click(screen.getByRole('button', { name: 'Revoca' }));
    const buttons = await screen.findAllByRole('button', { name: 'Revoca' });
    await user.click(buttons[buttons.length - 1]);

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /Revoca/ })[0]).toHaveAttribute('data-loading'),
    );
  });

  it('reports a failed revoke', async () => {
    serve([rawKey()], () => Promise.reject(new Error('offline')));
    const { user } = render();
    await screen.findByText('Elder Bot');

    await user.click(screen.getByRole('button', { name: 'Revoca' }));
    const buttons = await screen.findAllByRole('button', { name: 'Revoca' });
    await user.click(buttons[buttons.length - 1]);

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });
});
