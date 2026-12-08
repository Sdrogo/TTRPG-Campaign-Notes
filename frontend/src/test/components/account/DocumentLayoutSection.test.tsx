import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError } from '../../../lib/notify';
import { rawAccount } from '../../fixtures';
import { renderWithProviders } from '../../utils';
import { DocumentLayoutSection } from '../../../components/account/DocumentLayoutSection';

vi.mock('../../../lib/apiClient', () => ({ apiFetch: vi.fn(), apiDownload: vi.fn() }));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

beforeEach(() => {
  fetchMock.mockReset();
  vi.mocked(notifyError).mockClear();
});

describe('DocumentLayoutSection (ticket 86)', () => {
  it('offers two columns and one column, with the current one checked', () => {
    renderWithProviders(<DocumentLayoutSection value="columns" />);

    expect(screen.getByText('Layout dei Documenti')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /Due colonne/ })).toBeChecked();
  });

  it('saves one column on the account, showing the pick while it saves', async () => {
    let finish: (value: unknown) => void = () => {};
    fetchMock.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderWithProviders(<DocumentLayoutSection value="columns" />);

    await user.click(screen.getByRole('radio', { name: /Una colonna/ }));

    expect(screen.getByRole('radio', { name: /Una colonna/ })).toBeChecked();
    expect(fetchMock).toHaveBeenCalledWith('/account', {
      method: 'PATCH',
      json: { document_layout: 'single' },
    });
    finish(rawAccount({ document_layout: 'single' }));
  });

  it('reports a failed save', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const user = userEvent.setup();
    renderWithProviders(<DocumentLayoutSection value="single" />);

    await user.click(screen.getByRole('radio', { name: /Due colonne/ }));

    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });
});
