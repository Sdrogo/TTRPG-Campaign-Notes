import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n, { setLanguage } from '../../../i18n';
import { apiFetch } from '../../../lib/apiClient';
import { isDemoMode } from '../../../lib/demo/demoMode';
import { renderWithProviders } from '../../utils';
import { LandingPreview } from '../../../components/landing/LandingPreview';

vi.mock('../../../lib/apiClient', () => ({ apiFetch: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

function preview() {
  return screen.getByRole('group', { name: 'Anteprima della Demo' });
}

function status() {
  return screen.getByRole('status');
}

beforeEach(() => {
  sessionStorage.clear();
  fetchMock.mockReset();
});

describe('LandingPreview (ticket #459)', () => {
  it('starts as the Master, who sees the Master-only Note with its Reveal', () => {
    renderWithProviders(<LandingPreview />);

    const region = preview();
    expect(within(region).getByRole('heading', { level: 2, name: 'Hoshino Mirai' })).toBeInTheDocument();
    expect(within(region).getByText('Il volto perfetto')).toBeInTheDocument();
    expect(within(region).getByText('Tokyo by Night › Documenti')).toBeInTheDocument();
    expect(within(region).getByText('#PNG')).toBeInTheDocument();
    expect(within(region).getByText('#Shibuya di notte')).toBeInTheDocument();
    expect(within(region).getByRole('heading', { level: 3, name: 'Legami' })).toBeInTheDocument();
    expect(within(region).getByRole('heading', { level: 3, name: 'Cosa nasconde' })).toBeInTheDocument();
    expect(within(region).getByText('Link relazionale')).toBeInTheDocument();
    // The Document's badge and the shared Note's, then the secret's.
    expect(within(region).getAllByText('Stanza')).toHaveLength(2);
    expect(within(region).getByText('Solo Master')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Rivela: Cosa nasconde' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Master' })).toBeChecked();
    expect(status()).toHaveTextContent(
      'Morgan, il Master, vede tutto, anche la Nota "Cosa nasconde". Prova a guardare come Marco.',
    );
  });

  it('reads the description and the Notes with their mentions colored, never as links into a Room', () => {
    renderWithProviders(<LandingPreview />);

    const region = preview();
    expect(within(region).getByText(/sembra una ventenne/)).toBeInTheDocument();
    expect(within(region).getAllByText('#Lobn').length).toBeGreaterThan(0);
    expect(within(region).getAllByTestId('document-mention').length).toBeGreaterThan(0);
    expect(within(region).queryByRole('link')).toBeNull();
    // Only the first two blocks of the description: the closing quote is left out.
    expect(within(region).queryByText(/Io tengo solo il conto/)).toBeNull();
  });

  it('hides the Master-only Note from a Player, with nothing hinting at it', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LandingPreview />);

    await user.click(screen.getByRole('radio', { name: 'Marco' }));

    const region = preview();
    expect(screen.getByRole('radio', { name: 'Marco' })).toBeChecked();
    expect(within(region).queryByText('Cosa nasconde')).toBeNull();
    expect(within(region).queryByText(/l'ultima pagina/)).toBeNull();
    expect(within(region).queryByRole('button', { name: /Rivela/ })).toBeNull();
    expect(within(region).queryByText('Solo Master')).toBeNull();
    // Only the Document's badge: a Player sees no Note badge.
    expect(within(region).getAllByText('Stanza')).toHaveLength(1);
    expect(within(region).getByRole('heading', { name: 'Legami' })).toBeInTheDocument();
    expect(status()).toHaveTextContent('Marco vede il Documento e "Legami". Non sa che "Cosa nasconde" esiste.');

    await user.click(screen.getByRole('radio', { name: 'Giulia' }));
    expect(within(region).queryByText('Cosa nasconde')).toBeNull();
    expect(status()).toHaveTextContent('Giulia vede quello che vede Marco: "Cosa nasconde" è solo del Master.');

    await user.click(screen.getByRole('radio', { name: 'Master' }));
    expect(within(region).getByText('Cosa nasconde')).toBeInTheDocument();
  });

  it('lets the Master reveal the Note, which a Player then sees marked Rivelato', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LandingPreview />);

    await user.click(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' }));

    const region = preview();
    expect(within(region).queryByRole('button', { name: /Rivela/ })).toBeNull();
    // The keyboard stays on the Note the button revealed.
    expect(within(region).getByRole('heading', { name: 'Cosa nasconde' })).toHaveFocus();
    expect(within(region).queryByText('Solo Master')).toBeNull();
    expect(within(region).getAllByText('Stanza')).toHaveLength(3);
    expect(within(region).queryByText('Rivelato')).toBeNull();
    expect(status()).toHaveTextContent('Morgan ha rivelato "Cosa nasconde": ora la vede tutta la Stanza.');

    await user.click(screen.getByRole('radio', { name: 'Marco' }));
    const secret = within(region).getByTestId('landing-preview-secret');
    expect(secret).toHaveClass('landing-preview-revealed');
    expect(within(secret).getByText('Cosa nasconde')).toBeInTheDocument();
    expect(within(secret).getByText('Rivelato')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Marco ora vede "Cosa nasconde", segnata Rivelato.');

    await user.click(screen.getByRole('radio', { name: 'Giulia' }));
    expect(status()).toHaveTextContent('Giulia ora vede "Cosa nasconde", segnata Rivelato.');
  });

  it('starts over with Ricomincia, and on a remount', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<LandingPreview />);
    await user.click(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' }));
    await user.click(screen.getByRole('radio', { name: 'Giulia' }));

    await user.click(screen.getByRole('button', { name: 'Ricomincia' }));

    expect(screen.getByRole('radio', { name: 'Master' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' }));
    unmount();
    renderWithProviders(<LandingPreview />);

    expect(screen.getByRole('radio', { name: 'Master' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' })).toBeInTheDocument();
  });

  it('works with the keyboard alone: arrows choose the member, Enter or Space reveal', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LandingPreview />);

    expect(screen.getByRole('radiogroup', { name: 'Vedi come' })).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Master' })).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Marco' })).toBeChecked();
    expect(screen.queryByText('Cosa nasconde')).toBeNull();

    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'Master' })).toBeChecked();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Ricomincia' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' })).toHaveFocus();
    await user.keyboard(' ');
    expect(screen.queryByRole('button', { name: /Rivela/ })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Cosa nasconde' })).toHaveFocus();
  });

  it('sends no request and leaves the Demo off', async () => {
    const user = userEvent.setup();
    const networkFetch = vi.spyOn(globalThis, 'fetch');
    renderWithProviders(<LandingPreview />);

    await user.click(screen.getByRole('radio', { name: 'Giulia' }));
    await user.click(screen.getByRole('radio', { name: 'Master' }));
    await user.click(screen.getByRole('button', { name: 'Rivela: Cosa nasconde' }));
    await user.click(screen.getByRole('button', { name: 'Ricomincia' }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(networkFetch).not.toHaveBeenCalled();
    expect(isDemoMode()).toBe(false);
  });

  it('shows the English sample Room in English and in every other language but Italian', async () => {
    renderWithProviders(<LandingPreview />);

    await act(() => i18n.changeLanguage('en'));
    expect(screen.getByRole('heading', { name: 'Ties' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reveal: What she hides' })).toBeInTheDocument();
    expect(status()).toHaveTextContent('Morgan, the Master, sees everything, the Note “What she hides” included.');

    await act(() => setLanguage('fr'));
    expect(screen.getByRole('heading', { name: 'Ties' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recommencer' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Voir en tant que' })).toBeInTheDocument();
  });
});
