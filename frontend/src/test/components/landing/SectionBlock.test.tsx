import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionBlock } from '../../../components/landing/SectionBlock';
import { blockContent, type BlockSources } from '../../../components/landing/blockItems';
import { ViewAsContext } from '../../../hooks/useViewAs';
import { apiFetch } from '../../../lib/apiClient';
import type { LandingBlock } from '../../../types/landing';
import { rawMember, rawPoll } from '../../fixtures';
import { block, doc, map, overview, tag } from '../../landingFixtures';
import { renderWithProviders } from '../../utils';

// Partial: the Room stream (useRoomEvents) checks `instanceof ApiError`.
vi.mock('../../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../hooks/useRoomEvents', () => ({ useRoomEvents: vi.fn(() => 'open') }));

const fetchMock = vi.mocked(apiFetch);
const tags = [tag('t1', 'Tokyo'), tag('t2', 'PNG')];

// A bookmarked id starting with `map:` is a map's (ticket #467).
const bookmarkRow = (target: string) => ({
  id: `bm-${target}`,
  document_id: target.startsWith('map:') ? null : target,
  map_id: target.startsWith('map:') ? target.slice(4) : null,
  map_kind: target.startsWith('map:') ? 'free' : null,
  group_id: null,
  in_spotlight: false,
  is_new: false,
  name: target,
  subtitle: null,
  tag_ids: [],
  image_url: null,
});
let bookmarked: string[];

beforeEach(() => {
  bookmarked = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (path, init) => {
    if (path === '/rooms/room-1/bookmarks' && init?.method === 'POST') {
      const json = init.json as { document_id?: string; map_id?: string };
      bookmarked.push(json.map_id ? `map:${json.map_id}` : json.document_id!);
      // The answer is the whole list, as the backend's.
      return { groups: [], bookmarks: bookmarked.map(bookmarkRow) } as never;
    }
    if (path.startsWith('/rooms/room-1/bookmarks/') && init?.method === 'DELETE') {
      bookmarked = bookmarked.filter((id) => `/rooms/room-1/bookmarks/bm-${id}` !== path);
      return undefined as never;
    }
    if (path === '/rooms/room-1/bookmarks') return { groups: [], bookmarks: bookmarked.map(bookmarkRow) } as never;
    if (path === '/rooms/room-1/members')
      return [rawMember({ user_id: 'user-1', role: 'master', display_name: 'Io' }), rawMember({ user_id: 'user-2', display_name: 'Alice' })] as never;
    return [] as never;
  });
});

function show(shown: LandingBlock, sources: Partial<BlockSources>, isMaster = false, extra: Partial<Parameters<typeof SectionBlock>[0]> = {}) {
  const all = { tags, ...sources };
  return renderWithProviders(
    <SectionBlock roomId="room-1" block={shown} heading="Il blocco" content={blockContent(shown, all)} isMaster={isMaster} {...extra} />,
  );
}

describe('SectionBlock', () => {
  it('folds the whole block from its heading, counting each Document once (spec 60)', async () => {
    show(block({ tag_ids: ['t1'], groups: [['t2'], ['t1']] }), {
      documents: [doc('a', 'Aiko', ['t1', 't2']), doc('b', 'Bunta', ['t1'])],
    });
    const heading = screen.getByRole('heading', { level: 2, name: /Il blocco/ });
    expect(heading).toHaveTextContent('Il blocco2');
    const toggle = within(heading).getByRole('button');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens a folded block when the Index scrolls to it', async () => {
    show(block({ tag_ids: ['t1'] }), { documents: [doc('a', 'Aiko', ['t1'])] });
    const toggle = within(screen.getByRole('heading', { level: 2 })).getByRole('button');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    act(() => {
      window.dispatchEvent(new CustomEvent('room-landing:reveal-block', { detail: 'another-block' }));
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    act(() => {
      window.dispatchEvent(new CustomEvent('room-landing:reveal-block', { detail: 'block-1' }));
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('waits for its items', () => {
    show(block(), {});
    expect(screen.getByRole('region', { name: 'Il blocco' })).toHaveAttribute('id', 'block-block-1');
    expect(screen.getByRole('heading', { level: 2, name: 'Il blocco' })).toBeInTheDocument();
  });

  it('is left out when the viewer sees nothing, and says so to the Master', () => {
    const empty = block({ kind: 'maps', tag_ids: [] });
    const { unmount } = show(empty, { maps: [] });
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    unmount();
    show(empty, { maps: [] }, true);
    expect(screen.getByText('Niente da mostrare')).toBeInTheDocument();
  });

  it('lists maps with their description or kind', () => {
    show(block({ kind: 'maps', tag_ids: [] }), {
      maps: [map({ id: 'm1', name: 'Corte' }), map({ id: 'm2', name: 'Atlante', kind: 'geographic', description: '' }), map({ id: 'm3', name: 'Rete', description: '' })],
    });
    expect(screen.getByRole('link', { name: 'Corte' })).toHaveAttribute('href', '/rooms/room-1/maps/m1');
    expect(screen.getByText('Chi serve chi')).toBeInTheDocument();
    expect(screen.getByText('Geografiche')).toBeInTheDocument();
    expect(screen.getByText('Relazioni')).toBeInTheDocument();
  });

  it('lists Documents in foldable groups, with their first image', async () => {
    const image = { id: 'i', url: 'http://img/aiko.webp', isFavorite: true };
    show(block({ tag_ids: ['t1'], groups: [['t2']] }), {
      documents: [doc('a', 'Aiko', ['t1', 't2'], { images: [image] }), doc('b', 'Bunta', ['t1'], { description: 'Boss' })],
    });
    expect(screen.getByRole('link', { name: 'Aiko' })).toHaveAttribute('href', '/rooms/room-1/documents/a');
    expect(screen.getByText('Boss')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: /#PNG/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /Altri documenti/ })).toBeInTheDocument();
  });

  it('lists a Documents block without groups in one grid', () => {
    show(block({ tag_ids: ['t1'] }), { documents: [doc('a', 'Aiko', ['t1'])] });
    expect(screen.getByRole('link', { name: 'Aiko' })).toBeInTheDocument();
    // Only the block's own heading folds: no sub-section.
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(1);
  });

  it('lists every Session 0 feature, linked to its session and step', () => {
    const data = overview({
      rounds: [
        {
          id: 'round-2',
          number: 2,
          title: 'Seconda',
          started_at: '2026-10-28T09:00:00Z',
          closed_at: '2026-10-29T09:00:00Z',
          steps: [{ id: 'step-poll-2', kind: 'poll', position: 0, cards: 0, polls: [rawPoll({ id: 'poll-2', body: 'Chiuso?', closed: true })] }],
        },
      ],
    });
    // The newest session first, then the open Session 0 of the fixture.
    data.rounds.push(...overview().rounds);
    show(block({ kind: 'session_zero', tag_ids: [], features: ['sessions', 'retro', 'lines_veils', 'polls', 'ddi'] }), { overview: data }, true);
    const sessions = screen.getByRole('button', { name: /Sessioni/ }).closest('.document-group') as HTMLElement;
    expect(within(sessions).getByRole('link', { name: 'Seconda' })).toHaveAttribute('href', '/rooms/room-1/session-zero?session=round-2');
    expect(within(sessions).getByRole('link', { name: 'Sessione 0' })).toBeInTheDocument();
    expect(within(sessions).getAllByText('In corso')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Retro · Sessione 0' })).toHaveAttribute(
      'href',
      '/rooms/room-1/session-zero?session=round-1&step=step-retro',
    );
    expect(screen.getByRole('link', { name: 'Linee e Veli' })).toHaveAttribute('href', '/rooms/room-1/session-zero');
    expect(screen.getByText('Linee 0 · Veli 2 · Must 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chiuso?' })).toHaveAttribute('href', '/rooms/room-1/session-zero?session=round-2&step=step-poll-2');
    expect(screen.getByRole('link', { name: 'Quale sistema?' })).toBeInTheDocument();
    expect(screen.getByText('Accettata da 0 giocatori')).toBeInTheDocument();
  });

  it('puts the edit bar, the handles and the wrapper in place', () => {
    show(
      block({ tag_ids: ['t1'], groups: [['t2']] }),
      { documents: [doc('a', 'Aiko', ['t1', 't2']), doc('b', 'Bunta', ['t1'])] },
      true,
      {
        bar: <div>La barra</div>,
        partHandle: (key) => <span>maniglia {key}</span>,
        wrapParts: (parts, keys) => <div data-testid="parts" data-keys={keys.join(',')}>{parts}</div>,
      },
    );
    expect(screen.getByText('La barra')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(screen.getByText('maniglia t2')).toBeInTheDocument();
    expect(screen.getByTestId('parts')).toHaveAttribute('data-keys', 't2,ungrouped');
  });

  it('folds from the caret before the edit bar in edit mode', async () => {
    show(block({ tag_ids: ['t1'] }), { documents: [doc('a', 'Aiko', ['t1'])] }, true, { bar: <div>La barra</div> });
    await userEvent.click(screen.getByRole('button', { name: 'Comprimi Il blocco' }));
    expect(screen.getByRole('button', { name: 'Espandi Il blocco' })).toHaveAttribute('aria-expanded', 'false');
  });
});

// Ticket #462: a Section's Document cards carry the Documents page's buttons
// when the Section is read, by the same rules (ticket #450).
describe('SectionBlock bookmark and spotlight buttons', () => {
  const twoDocuments = { documents: [doc('a', 'Aiko', ['t1']), doc('b', 'Bunta', ['t1'])] };
  const card = (name: string) => screen.getByRole('link', { name }).closest('.document-card') as HTMLElement;
  const buttons = (name: string) => within(card(name)).queryAllByRole('button').map((button) => button.getAttribute('aria-label'));

  it('gives a Player the bookmark button on every card, never the star (AC1, AC3)', async () => {
    show(block({ tag_ids: ['t1'] }), twoDocuments, false, { cardActions: true });
    await waitFor(() => expect(within(card('Aiko')).getByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeEnabled());
    expect(buttons('Aiko')).toEqual(['Aggiungi ai segnalibri']);
    expect(buttons('Bunta')).toEqual(['Aggiungi ai segnalibri']);
    expect(screen.queryByRole('button', { name: 'Metti in evidenza' })).not.toBeInTheDocument();
  });

  it('bookmarks a Document and takes it out again, without opening it (AC1, AC7)', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route
          path="/rooms/room-1/sections/s"
          element={
            <SectionBlock roomId="room-1" block={block({ tag_ids: ['t1'] })} heading="Il blocco" content={blockContent(block({ tag_ids: ['t1'] }), { tags, ...twoDocuments })} isMaster={false} cardActions />
          }
        />
        <Route path="/rooms/room-1/documents/:id" element={<p>La pagina del Documento</p>} />
      </Routes>,
      { route: '/rooms/room-1/sections/s' },
    );
    const add = within(card('Aiko')).getByRole('button', { name: 'Aggiungi ai segnalibri' });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { document_id: 'a' } });
    const remove = await within(card('Aiko')).findByRole('button', { name: 'Togli dai segnalibri' });
    expect(screen.queryByText('La pagina del Documento')).not.toBeInTheDocument();
    await user.click(remove);
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/bm-a', { method: 'DELETE' });
    expect(await within(card('Aiko')).findByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeInTheDocument();
    expect(screen.queryByText('La pagina del Documento')).not.toBeInTheDocument();
  });

  it('gives the Master the bookmark button and the star, which opens the spotlight picker (AC2)', async () => {
    const user = userEvent.setup();
    show(block({ tag_ids: ['t1'] }), twoDocuments, true, { cardActions: true });
    expect(buttons('Aiko')).toEqual(['Aggiungi ai segnalibri', 'Metti in evidenza']);
    expect(buttons('Bunta')).toEqual(['Aggiungi ai segnalibri', 'Metti in evidenza']);
    await user.click(within(card('Bunta')).getByRole('button', { name: 'Metti in evidenza' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Bunta/)).toBeInTheDocument();
  });

  it('shows neither button while the Master views the Room as a member (AC4)', () => {
    renderWithProviders(
      <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'user-2' }}>
        <SectionBlock roomId="room-1" block={block({ tag_ids: ['t1'] })} heading="Il blocco" content={blockContent(block({ tag_ids: ['t1'] }), { tags, ...twoDocuments })} isMaster cardActions />
      </ViewAsContext.Provider>,
    );
    expect(screen.getByRole('link', { name: 'Aiko' })).toBeInTheDocument();
    expect(buttons('Aiko')).toEqual([]);
  });

  it('shows neither button unless the Section is being read (AC5)', () => {
    show(block({ tag_ids: ['t1'] }), twoDocuments, true, { bar: <div>La barra</div> });
    expect(buttons('Aiko')).toEqual([]);
    expect(buttons('Bunta')).toEqual([]);
  });

  it('shows a Document bookmarked on one card as bookmarked on its other cards (AC6)', async () => {
    const user = userEvent.setup();
    // Aiko is under both groups: two cards for one Document.
    show(block({ tag_ids: ['t1'], groups: [['t1'], ['t2']] }), { documents: [doc('a', 'Aiko', ['t1', 't2'])] }, false, { cardActions: true });
    const adds = screen.getAllByRole('button', { name: 'Aggiungi ai segnalibri' });
    expect(adds).toHaveLength(2);
    await waitFor(() => expect(adds[0]).toBeEnabled());
    await user.click(adds[0]);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Togli dai segnalibri' })).toHaveLength(2));
  });

  // Ticket #467 (AC1, AC4, AC10) replaces #462's AC8: a maps block's cards carry the buttons too.
  describe('on map cards', () => {
    const maps = { maps: [map({ id: 'm1', name: 'Corte' }), map({ id: 'm2', name: 'Atlante', kind: 'geographic' })] };
    const mapBlock = block({ kind: 'maps', tag_ids: [] });

    it('gives a Player the bookmark of a free and a geographic map, and toggles it', async () => {
      const user = userEvent.setup();
      show(mapBlock, maps, false, { cardActions: true });
      expect(buttons('Corte')).toEqual(['Aggiungi ai segnalibri']);
      expect(buttons('Atlante')).toEqual(['Aggiungi ai segnalibri']);
      const add = within(card('Atlante')).getByRole('button', { name: 'Aggiungi ai segnalibri' });
      await waitFor(() => expect(add).toBeEnabled());
      await user.click(add);
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { map_id: 'm2' } });
      expect(await within(card('Atlante')).findByRole('button', { name: 'Togli dai segnalibri' })).toBeInTheDocument();
      expect(within(card('Corte')).getByRole('button', { name: 'Aggiungi ai segnalibri' })).toBeInTheDocument();
    });

    it("gives the Master the star, which opens the map's spotlight", async () => {
      const user = userEvent.setup();
      show(mapBlock, maps, true, { cardActions: true });
      expect(buttons('Corte')).toEqual(['Aggiungi ai segnalibri', 'Metti in evidenza']);
      await user.click(within(card('Corte')).getByRole('button', { name: 'Metti in evidenza' }));
      expect(within(await screen.findByRole('dialog')).getByText(/Corte/)).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/maps/m1/spotlight');
    });

    it('shows none in edit mode or while viewing as a member', () => {
      const { unmount } = show(mapBlock, maps, true, { bar: <div>La barra</div> });
      expect(buttons('Corte')).toEqual([]);
      unmount();
      renderWithProviders(
        <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'user-2' }}>
          <SectionBlock roomId="room-1" block={mapBlock} heading="Il blocco" content={blockContent(mapBlock, { tags, ...maps })} isMaster cardActions />
        </ViewAsContext.Provider>,
      );
      expect(buttons('Atlante')).toEqual([]);
    });
  });

  it('works from the keyboard alone (AC9)', async () => {
    const user = userEvent.setup();
    show(block({ tag_ids: ['t1'] }), { documents: [doc('a', 'Aiko', ['t1'])] }, true, { cardActions: true });
    const add = screen.getByRole('button', { name: 'Aggiungi ai segnalibri' });
    await waitFor(() => expect(add).toBeEnabled());
    // Right after the block's fold toggle come the card's buttons.
    within(screen.getByRole('heading', { level: 2 })).getByRole('button').focus();
    await user.tab();
    expect(add).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks', { method: 'POST', json: { document_id: 'a' } });
    await user.tab();
    expect(screen.getByRole('button', { name: 'Metti in evidenza' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
