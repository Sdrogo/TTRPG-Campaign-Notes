import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../../lib/apiClient';
import { setLanguage } from '../../../i18n';
import { ViewAsContext } from '../../../hooks/useViewAs';
import { NameGeneratorPopover } from '../../../components/nameGenerator/NameGeneratorPopover';
import type { NameGeneratorMode } from '../../../components/nameGenerator/nameGeneratorMode';
import { matchMediaQueries } from '../../media';
import { renderWithProviders } from '../../utils';

vi.mock('../../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);
const ITALIAN = ['Chiara Gualtieri', 'Giulia Rossi', 'Marta Bianchi', 'Elena Neri', 'Sara Conti', 'Anna Greco'];
const MORE = ['Paola Villa', 'Irene Galli', 'Laura Gatti', 'Silvia Costa', 'Rita Fontana', 'Ada Moretti'];

let restoreMedia: (() => void) | undefined;

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ names: ITALIAN });
});

afterEach(() => {
  restoreMedia?.();
  restoreMedia = undefined;
});

function render(mode: NameGeneratorMode = 'field', wrapper?: (props: { children: ReactNode }) => ReactElement) {
  const onPick = vi.fn();
  const result = renderWithProviders(
    <>
      <NameGeneratorPopover roomId="room-1" mode={mode} onPick={onPick} />
      <button type="button">elsewhere</button>
    </>,
    { wrapper },
  );
  return { onPick, user: userEvent.setup(), ...result };
}

const dice = () => screen.getByRole('button', { name: 'Genera un nome' });

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(dice());
  const dialog = await screen.findByRole('dialog', { name: 'Genera un nome' });
  await within(dialog).findByRole('button', { name: ITALIAN[0] });
  return dialog;
}

function lastQuery(): URLSearchParams {
  const path = fetchMock.mock.calls.at(-1)![0] as string;
  return new URLSearchParams(path.split('?')[1]);
}

describe('NameGeneratorPopover', () => {
  // AC1: six names; clicking one hands it over and closes the generator.
  it('opens on the dice, shows six names and picks one', async () => {
    const { onPick, user } = render();
    expect(fetchMock).not.toHaveBeenCalled();

    const dialog = await open(user);

    expect(fetchMock.mock.calls[0][0]).toMatch(/^\/rooms\/room-1\/name-generator\?/);
    expect(Object.fromEntries(lastQuery())).toEqual({ culture: 'italian', gender: 'any', full: 'true', latin: 'true' });
    const list = within(dialog).getByRole('group', { name: 'Nomi generati' });
    expect(within(list).getAllByRole('button', { name: /^Copia / })).toHaveLength(6);
    expect(within(dialog).getByText('Clic su un nome per usarlo')).toBeInTheDocument();
    // The design's caption above the gender, and the refresh icon of "Altri nomi".
    expect(within(dialog).getByText('Genere')).toBeInTheDocument();
    expect(within(dialog).getByRole('radiogroup', { name: 'Genere' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Giulia Rossi' }));

    expect(onPick).toHaveBeenCalledWith('Giulia Rossi');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says in the editor that a name goes into the text', async () => {
    const { user } = render('text');
    const dialog = await open(user);
    expect(within(dialog).getByText('Clic per inserirlo nel testo')).toBeInTheDocument();
  });

  // AC1, AC3: the choices go to the backend; "With surname" off asks for first names.
  it('asks again when a choice changes', async () => {
    const { user } = render();
    const dialog = await open(user);

    await user.click(within(dialog).getByText('Femminile'));
    await waitFor(() => expect(lastQuery().get('gender')).toBe('female'));
    await user.click(within(dialog).getByRole('switch', { name: 'Con cognome' }));
    await waitFor(() => expect(lastQuery().get('full')).toBe('false'));
  });

  // AC4: "Altri nomi" asks for a new batch; loading keeps six rows and disables it.
  it('gets a new batch with "Altri nomi"', async () => {
    const { user } = render();
    const dialog = await open(user);
    let resolve!: (value: { names: string[] }) => void;
    fetchMock.mockReturnValueOnce(new Promise((done) => (resolve = done)));

    await user.click(within(dialog).getByRole('button', { name: 'Altri nomi' }));

    const list = within(dialog).getByRole('group', { name: 'Nomi generati' });
    expect(list).toHaveAttribute('aria-busy', 'true');
    expect(list.querySelectorAll('[data-skeleton]')).toHaveLength(6);
    expect(within(dialog).getByRole('button', { name: 'Altri nomi' })).toBeDisabled();
    await act(async () => resolve({ names: MORE }));
    expect(await within(dialog).findByRole('button', { name: 'Paola Villa' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Giulia Rossi' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  // AC2: the copy icon copies instead of picking, and says so.
  it('copies a name with its copy button', async () => {
    const { onPick, user } = render('text');
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const dialog = await open(user);

    await user.click(within(dialog).getByRole('button', { name: 'Copia Elena Neri' }));

    expect(write).toHaveBeenCalledWith('Elena Neri');
    expect(onPick).not.toHaveBeenCalled();
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Copiato');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  // Fix round: a refused clipboard is said on screen and to a screen reader.
  it('says when the browser refuses to copy', async () => {
    const { user } = render('text');
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    const dialog = await open(user);

    await user.click(within(dialog).getByRole('button', { name: 'Copia Elena Neri' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Non è stato possibile copiare il nome: il browser non l'ha permesso. Riprova.",
    );
    expect(within(dialog).getByRole('status')).toHaveTextContent('');
  });

  it('says so on a page with no clipboard, and forgets it once a copy works', async () => {
    const { user } = render('text');
    const clipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    try {
      const dialog = await open(user);
      await user.click(within(dialog).getByRole('button', { name: 'Copia Elena Neri' }));
      expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    }
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const dialog = screen.getByRole('dialog', { name: 'Genera un nome' });

    await user.click(within(dialog).getByRole('button', { name: 'Copia Elena Neri' }));

    expect(await within(dialog).findByRole('status')).toHaveTextContent('Copiato');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('forgets the check mark after a moment', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { user } = render('text');
      vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      const dialog = await open(user);
      await user.click(within(dialog).getByRole('button', { name: 'Copia Elena Neri' }));
      expect(await within(dialog).findByRole('status')).toHaveTextContent('Copiato');
      await act(() => vi.advanceTimersByTimeAsync(1600));
      expect(within(dialog).getByRole('status')).toHaveTextContent('');
    } finally {
      vi.useRealTimers();
    }
  });

  // AC9: the throttle's 429 has its own message, and "Riprova" asks again.
  it('explains a 429 and retries', async () => {
    fetchMock.mockReset();
    fetchMock.mockRejectedValueOnce(new ApiError(429, 'Too many')).mockResolvedValue({ names: ITALIAN });
    const { user } = render();
    await user.click(dice());
    const dialog = await screen.findByRole('dialog', { name: 'Genera un nome' });

    expect(
      await within(dialog).findByText('Hai chiesto molti nomi in poco tempo. Riprova tra qualche secondo.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Riprova' }));

    expect(await within(dialog).findByRole('button', { name: ITALIAN[0] })).toBeInTheDocument();
  });

  it('says when names could not be generated', async () => {
    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new ApiError(500, 'Boom'));
    const { user } = render();
    await user.click(dice());
    expect(
      await screen.findByText('Non è stato possibile generare i nomi. Controlla la connessione e riprova.'),
    ).toBeInTheDocument();
  });

  // AC6: the script switch only for cultures written both ways; Arabic and Hindi say why not.
  it('offers the script switch only where a culture has both', async () => {
    window.localStorage.setItem('ttrpg.nameGenerator', JSON.stringify({ culture: 'japanese' }));
    const { user } = render();
    const dialog = await open(user);
    expect(within(dialog).getByText('Lettere latine')).toBeInTheDocument();
    await user.click(within(dialog).getByText('Scrittura originale'));
    await waitFor(() => expect(lastQuery().get('latin')).toBe('false'));
  });

  // #496 AC5: the new cultures written both ways have the switch too; Korean since #537 (AC1).
  it.each(['georgian', 'thai', 'taiwanese', 'korean'])('offers the script switch for %s', async (culture) => {
    window.localStorage.setItem('ttrpg.nameGenerator', JSON.stringify({ culture }));
    const { user } = render();
    const dialog = await open(user);
    expect(within(dialog).getByText('Lettere latine')).toBeInTheDocument();
    expect(within(dialog).getByText('Scrittura originale')).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Solo in /)).not.toBeInTheDocument();
  });

  // #496 answer: Thai in Latin letters has no female/male names; its script has.
  it('hides the gender for Thai in Latin letters and brings it back with the script', async () => {
    window.localStorage.setItem('ttrpg.nameGenerator', JSON.stringify({ culture: 'thai', gender: 'female' }));
    const { user } = render();
    const dialog = await open(user);
    expect(within(dialog).getByText('Nomi non divisi per genere')).toBeInTheDocument();
    expect(within(dialog).queryByText('Femminile')).not.toBeInTheDocument();

    await user.click(within(dialog).getByText('Scrittura originale'));

    await waitFor(() => expect(lastQuery().get('latin')).toBe('false'));
    expect(within(dialog).queryByText('Nomi non divisi per genere')).not.toBeInTheDocument();
    // The remembered gender is still the one chosen.
    expect(within(dialog).getByRole('radio', { name: 'Femminile' })).toBeChecked();
    expect(lastQuery().get('gender')).toBe('female');
  });

  // #496 AC6: the cultures written only in their script say which one (#537 AC8: the 14
  // left once Korean has Latin letters).
  it.each([
    ['arabic', 'Solo in alfabeto arabo'],
    ['algerian_arabic', 'Solo in alfabeto arabo'],
    ['palestinian', 'Solo in alfabeto arabo'],
    ['saudi', 'Solo in alfabeto arabo'],
    ['persian', 'Solo in alfabeto persiano'],
    ['marathi', 'Solo in devanagari'],
    ['nepali', 'Solo in devanagari'],
    ['gujarati', 'Solo in alfabeto gujarati'],
    ['odia', 'Solo in alfabeto odia'],
    ['tamil', 'Solo in alfabeto tamil'],
    ['bangladeshi', 'Solo in alfabeto bengalese'],
    ['hindi', 'Solo in devanagari'],
    ['israeli', 'Solo in alfabeto ebraico'],
    ['sinhalese', 'Solo in alfabeto singalese'],
    ['italian', null],
  ])('shows no script switch for %s', async (culture, note) => {
    window.localStorage.setItem('ttrpg.nameGenerator', JSON.stringify({ culture }));
    const { user } = render();
    const dialog = await open(user);
    expect(within(dialog).queryByText('Lettere latine')).not.toBeInTheDocument();
    if (note) expect(within(dialog).getByText(note)).toBeInTheDocument();
  });

  // AC5: the nationality list is searchable.
  it('chooses a nationality from the searchable list', async () => {
    const { user } = render();
    const dialog = await open(user);

    const select = within(dialog).getByRole('combobox', { name: 'Nazionalità' });
    await user.clear(select);
    await user.type(select, 'giap');
    await user.click(await screen.findByRole('option', { name: /Giapponese/ }));

    await waitFor(() => expect(lastQuery().get('culture')).toBe('japanese'));
    // The choice is remembered (AC7).
    expect(JSON.parse(window.localStorage.getItem('ttrpg.nameGenerator')!).culture).toBe('japanese');
  });

  // Fix round: Enter takes the first match, no arrow key needed.
  it('picks the first match with Enter right after typing', async () => {
    const { user } = render();
    const dialog = await open(user);

    const select = within(dialog).getByRole('combobox', { name: 'Nazionalità' });
    await user.clear(select);
    await user.type(select, 'turk{Enter}');

    await waitFor(() => expect(lastQuery().get('culture')).toBe('turkish'));
  });

  it('closes only the nationality list on Escape while it is open', async () => {
    const { user } = render();
    const dialog = await open(user);
    await user.click(within(dialog).getByRole('combobox', { name: 'Nazionalità' }));
    expect(await screen.findByRole('listbox')).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.getByRole('dialog', { name: 'Genera un nome' })).toBeInTheDocument();
  });

  // #496 design, direction A: grouped by area with counts; the match in bold, also in
  // the culture's own name; non-Latin rows show their script.
  it('groups the nationalities by area and finds one by its own name', async () => {
    const { user } = render();
    const dialog = await open(user);
    const select = within(dialog).getByRole('combobox', { name: 'Nazionalità' });
    await user.click(select);
    const list = await screen.findByRole('listbox');
    const groups = within(list).getAllByRole('group');
    expect(groups.map((group) => group.textContent!.match(/^\D+\d+/)![0])).toEqual([
      'Le lingue di Ex Libris 13',
      'Europa 28',
      'Caucaso e Asia centrale 4',
      'Medio Oriente e Nord Africa 8',
      'Asia meridionale 9',
      'Asia orientale e sud-orientale 4',
      'Africa subsahariana 8',
      'Americhe e Oceania 7',
    ]);
    expect(within(list).getByRole('group', { name: 'Europa 28' })).toBeInTheDocument();
    expect(within(list).getAllByRole('option')).toHaveLength(81);

    await user.clear(select);
    await user.type(select, 'ქართ');
    const georgian = await screen.findByRole('option', { name: /Georgiana/ });
    expect(georgian).toHaveTextContent('Georgianaქართულიgeorgiano');
    expect(georgian.querySelector('.name-generator-match')).toHaveTextContent('ქართ');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lastQuery().get('culture')).toBe('georgian'));
  });

  // #496 design decision 2: the last nationalities chosen, on top, once there is one.
  it('lists the recently used nationalities on top', async () => {
    const { user } = render();
    const dialog = await open(user);
    const select = within(dialog).getByRole('combobox', { name: 'Nazionalità' });
    await user.click(select);
    expect(within(await screen.findByRole('listbox')).queryByRole('group', { name: 'Usate di recente' })).toBeNull();

    await user.clear(select);
    await user.type(select, 'zulu{Enter}');
    await waitFor(() => expect(lastQuery().get('culture')).toBe('zulu'));
    await user.click(select);
    const recent = within(await screen.findByRole('listbox')).getByRole('group', { name: 'Usate di recente' });
    const options = within(recent).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Zulu', 'Italiana']);
    expect(options[0]).toHaveAttribute('data-current');
    expect(JSON.parse(window.localStorage.getItem('ttrpg.nameGenerator')!).recent).toEqual(['zulu', 'italian']);

    await user.click(options[1]);
    await waitFor(() => expect(lastQuery().get('culture')).toBe('italian'));
  });

  it('closes the list when the field loses focus, showing the nationality again', async () => {
    const { user } = render();
    const dialog = await open(user);
    const select = within(dialog).getByRole('combobox', { name: 'Nazionalità' });
    await user.click(select);
    await user.type(select, 'zu');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();

    await user.tab();

    await waitFor(() => expect(select).toHaveAttribute('aria-expanded', 'false'));
    expect(select).toHaveValue('Italiana');
  });

  it('says when no nationality matches', async () => {
    const { user } = render();
    const dialog = await open(user);
    const select = within(dialog).getByRole('combobox', { name: 'Nazionalità' });
    await user.clear(select);
    await user.type(select, 'klingon');
    expect(await screen.findByText('Nessuna nazionalità con "klingon".')).toBeInTheDocument();
  });

  // Keyboard (design): arrows move through the names; Esc closes back onto the dice.
  it('moves with the arrow keys and closes with Escape onto the dice', async () => {
    const { user } = render();
    const dialog = await open(user);
    const first = within(dialog).getByRole('button', { name: ITALIAN[0] });
    first.focus();

    await user.keyboard('{ArrowDown}');
    expect(within(dialog).getByRole('button', { name: ITALIAN[1] })).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(within(dialog).getByRole('button', { name: ITALIAN[5] })).toHaveFocus();
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(dice()).toHaveFocus();
  });

  it('closes on the dice again, and on a click elsewhere without moving focus', async () => {
    const { user } = render();
    await open(user);
    await user.click(dice());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await open(user);
    await user.click(screen.getByRole('button', { name: 'elsewhere' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  // AC8 / FR-V3: never while the Master views the Room as someone else.
  it('is not there under View as', () => {
    render('field', ({ children }) => (
      <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'player-1' }}>{children}</ViewAsContext.Provider>
    ));
    expect(screen.queryByRole('button', { name: 'Genera un nome' })).not.toBeInTheDocument();
  });

  // AC11: on a phone, a bottom sheet with a full-screen nationality list.
  it('opens as a bottom sheet on a phone', async () => {
    restoreMedia = matchMediaQueries(['(max-width: 48em)']);
    const { onPick, user } = render();
    await user.click(dice());
    const sheet = await screen.findByRole('dialog', { name: 'Genera un nome' });
    expect(sheet).toHaveClass('bookmark-sheet');
    expect(await within(sheet).findByText('Tocca un nome per usarlo')).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: /Nazionalità/ }));
    const list = await screen.findByRole('dialog', { name: 'Nazionalità' });
    // Grouped as on a computer, with the counts.
    expect(within(list).getByRole('group', { name: 'Americhe e Oceania 7' })).toBeInTheDocument();
    await user.type(within(list).getByRole('combobox', { name: 'Cerca una nazionalità' }), 'gre');
    expect(within(list).queryByRole('option', { name: /Italiana/ })).not.toBeInTheDocument();
    expect(within(list).getByRole('group', { name: 'Europa 1' })).toBeInTheDocument();
    await user.click(within(list).getByRole('option', { name: /Greca/ }));

    await waitFor(() => expect(lastQuery().get('culture')).toBe('greek'));
    expect(within(sheet).getByText('Latino')).toBeInTheDocument();
    await user.click(await within(sheet).findByRole('button', { name: ITALIAN[2] }));
    expect(onPick).toHaveBeenCalledWith(ITALIAN[2]);
  });

  // #496 fix round: on a phone too the first match is highlighted and Enter picks it.
  it('picks the first match with Enter on a phone, and moves with the arrows', async () => {
    restoreMedia = matchMediaQueries(['(max-width: 48em)']);
    const { user } = render();
    await user.click(dice());
    const sheet = await screen.findByRole('dialog', { name: 'Genera un nome' });
    await user.click(within(sheet).getByRole('button', { name: /Nazionalità/ }));
    const list = await screen.findByRole('dialog', { name: 'Nazionalità' });
    const search = within(list).getByRole('combobox', { name: 'Cerca una nazionalità' });

    await user.type(search, 'tedesca');
    const options = within(list).getAllByRole('option');
    await waitFor(() => expect(options[0]).toHaveAttribute('data-combobox-selected'));
    await user.keyboard('{ArrowDown}');
    expect(options[1]).toHaveAttribute('data-combobox-selected');
    expect(search).toHaveAttribute('aria-activedescendant', options[1].id);
    expect(options[1]).toHaveTextContent('Tedesca (Austria)');
    await user.keyboard('{ArrowUp}');
    await user.clear(search);
    await user.type(search, 'Arm{Enter}');

    await waitFor(() => expect(lastQuery().get('culture')).toBe('armenian'));
    expect(screen.queryByRole('dialog', { name: 'Nazionalità' })).not.toBeInTheDocument();
  });

  it('says on a phone when no nationality matches, and closes the list', async () => {
    restoreMedia = matchMediaQueries(['(max-width: 48em)']);
    const { user } = render('text');
    await user.click(dice());
    const sheet = await screen.findByRole('dialog', { name: 'Genera un nome' });
    expect(await within(sheet).findByText('Tocca un nome per inserirlo nel testo')).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /Nazionalità/ }));
    const list = await screen.findByRole('dialog', { name: 'Nazionalità' });
    await user.type(within(list).getByRole('combobox', { name: 'Cerca una nazionalità' }), 'zzz');
    expect(within(list).getByText('Nessuna nazionalità con "zzz".')).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nazionalità' })).not.toBeInTheDocument());
    // Escape closes the full-screen list too, back to the sheet.
    await user.click(within(sheet).getByRole('button', { name: /Nazionalità/ }));
    await screen.findByRole('dialog', { name: 'Nazionalità' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nazionalità' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: 'Genera un nome' })).toBeInTheDocument();

    await user.click(within(sheet).getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(dice()).toHaveFocus();
  });

  it('speaks English too', async () => {
    await setLanguage('en');
    const { user } = render();
    await user.click(screen.getByRole('button', { name: 'Generate a name' }));
    const dialog = await screen.findByRole('dialog', { name: 'Generate a name' });
    expect(await within(dialog).findByText('Click a name to use it')).toBeInTheDocument();
    expect(Object.fromEntries(lastQuery()).culture).toBe('british');
  });
});
