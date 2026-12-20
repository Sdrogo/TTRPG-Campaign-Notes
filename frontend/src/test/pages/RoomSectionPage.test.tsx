import type { ReactElement } from 'react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../lib/apiClient';
import { useSession } from '../../hooks/useSession';
import {
  fakeSession,
  rawAccount,
  rawBlock,
  rawDocument,
  rawMap,
  rawMapDetail,
  rawMember,
  rawPoll,
  rawRoom,
  rawSection,
  rawSections,
  rawSessionZeroOverview,
} from '../fixtures';
import { rawClock, rawRules } from '../clockFixtures';
import { renderWithProviders } from '../utils';
import { RoomSectionPage } from '../../pages/RoomSectionPage';
import { RoomDocumentsPage } from '../../pages/RoomDocumentsPage';
import { ViewAsProvider } from '../../components/ViewAsProvider';
import { matchMediaQueries } from '../media';

vi.mock('../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('../../lib/roomEvents', () => ({ readRoomEvents: vi.fn(() => new Promise<void>(() => {})) }));

const fetchMock = vi.mocked(apiFetch);
const sessionMock = vi.mocked(useSession);
type SessionState = ReturnType<typeof useSession>;

const blocks = [
  rawBlock({ id: 'b-docs', tag_ids: ['tag-1'], groups: [['tag-2']] }),
  rawBlock({ id: 'b-maps', kind: 'maps', tag_ids: [] }),
  rawBlock({ id: 'b-zero', kind: 'session_zero', tag_ids: [], features: ['retro', 'polls'] }),
  rawBlock({ id: 'b-ddi', kind: 'session_zero', tag_ids: [], features: ['ddi'], heading: 'Il patto' }),
];

let sections: () => Promise<unknown>;
let room: () => Promise<unknown>;
let members: unknown;
let maps: unknown;

function render(route = '/rooms/room-1/sections/section-1') {
  renderWithProviders(
    <Routes>
      <Route path="/rooms/:roomId/sections/:sectionId" element={<RoomSectionPage />} />
    </Routes>,
    { route },
  );
  return userEvent.setup();
}

beforeEach(() => {
  fetchMock.mockReset();
  sections = () => Promise.resolve(rawSections([rawSection({ description: '**Neon** di notte', blocks })]));
  room = () => Promise.resolve(rawRoom());
  members = [rawMember()];
  maps = [rawMap()];
  sessionMock.mockReturnValue({ session: fakeSession('user-1'), loading: false } as SessionState);
  fetchMock.mockImplementation((path: string) => {
    switch (path) {
      case '/rooms/room-1/sections':
        return sections();
      case '/rooms/room-1':
        return room();
      case '/rooms/room-1/members':
        return Promise.resolve(members);
      case '/rooms/room-1/tags':
        return Promise.resolve([
          { id: 'tag-1', name: 'Tokyo', category: null },
          { id: 'tag-2', name: 'PNG', category: null },
        ]);
      case '/rooms/room-1/documents':
        return Promise.resolve([
          rawDocument({ id: 'd1', name: 'Aiko', tag_ids: ['tag-1', 'tag-2'] }),
          rawDocument({ id: 'd2', name: 'Bunta', tag_ids: ['tag-1'] }),
        ]);
      case '/rooms/room-1/maps':
        return Promise.resolve(maps);
      case '/rooms/room-1/session-zero/overview':
        return Promise.resolve(rawSessionZeroOverview());
      case '/account':
        return Promise.resolve(rawAccount());
      case '/rooms/room-1/bookmarks':
        return Promise.resolve({ groups: [], bookmarks: [] });
      default:
        return Promise.resolve([]);
    }
  });
});

describe('RoomSectionPage', () => {
  it('waits for the session, and asks to sign in without one', () => {
    sessionMock.mockReturnValue({ session: null, loading: true } as SessionState);
    const { container } = renderWithProviders(
      <Routes>
        <Route path="/rooms/:roomId/sections/:sectionId" element={<RoomSectionPage />} />
      </Routes>,
      { route: '/rooms/room-1/sections/section-1' },
    );
    expect(container.querySelector('.mantine-Loader-root')).toBeInTheDocument();
  });

  it('asks to sign in without a session', () => {
    sessionMock.mockReturnValue({ session: null, loading: false } as SessionState);
    render();
    expect(screen.getByText('Accedi per vedere i Documenti di questa Stanza.')).toBeInTheDocument();
  });

  it('renders nothing without a Section in the URL', () => {
    renderWithProviders(<RoomSectionPage />);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the Section and its blocks, and lists them in the Index', async () => {
    const user = render();
    expect(await screen.findByRole('heading', { level: 1, name: 'Tokyo' })).toBeInTheDocument();
    expect(await screen.findByText('La Cripta')).toBeInTheDocument();
    expect(screen.getByText('Neon di notte')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Aiko' })).toHaveAttribute('href', '/rooms/room-1/documents/d1');
    expect(screen.getByRole('link', { name: 'Bunta' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'La Corte' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Retro · Sessione 0' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Il patto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Apri l.indice della Stanza/ }));
    const index = await screen.findByRole('dialog');
    expect(await within(index).findByRole('button', { name: 'Documenti · #Tokyo' })).toBeInTheDocument();
    expect(within(index).getByText('#PNG')).toBeInTheDocument();
    expect(within(index).getByText('Sondaggi')).toBeInTheDocument();
    expect(within(index).getByRole('button', { name: 'Il patto' })).toBeInTheDocument();
  });

  it('filters and sorts the Documents blocks like the Documents page', async () => {
    const user = render('/rooms/room-1/sections/section-1?tag=tag-2');
    expect(await screen.findByRole('link', { name: 'Aiko' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bunta' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filtra per Tag' })).toBeInTheDocument();
    // The other blocks aren't Documents: the Tag filter leaves them be.
    expect(await screen.findByRole('link', { name: 'La Corte' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Ordina per' }));
    await user.click(await screen.findByRole('option', { name: 'Nome (Z-A)' }));
    expect(screen.getByRole('combobox', { name: 'Ordina per' })).toHaveValue('Nome (Z-A)');
    await user.click(screen.getByRole('combobox', { name: 'Filtra per Tag' }));
    await user.click(await screen.findByRole('option', { name: '#Tokyo' }));
    expect(screen.getByRole('link', { name: 'Aiko' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Bunta' })).not.toBeInTheDocument();
  });

  it('orders the Documents blocks Z-A from the URL', async () => {
    sections = () => Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b-docs', tag_ids: ['tag-1'] })] })]));
    render('/rooms/room-1/sections/section-1?sort=name-desc');
    await screen.findByRole('link', { name: 'Aiko' });
    const names = screen.getAllByRole('link', { name: /^(Aiko|Bunta)$/ }).map((link) => link.getAttribute('href'));
    expect(names).toEqual(['/rooms/room-1/documents/d2', '/rooms/room-1/documents/d1']);
  });

  it('goes back to A-Z, dropping the sort from the URL', async () => {
    const user = render('/rooms/room-1/sections/section-1?sort=name-desc');
    await screen.findByRole('link', { name: 'Aiko' });
    await user.click(screen.getByRole('combobox', { name: 'Ordina per' }));
    await user.click(await screen.findByRole('option', { name: 'Nome (A-Z)' }));
    expect(screen.getByRole('combobox', { name: 'Ordina per' })).toHaveValue('Nome (A-Z)');
  });

  it("doesn't blame the Tag filter for a block that was already empty", async () => {
    sections = () => Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b-docs', tag_ids: ['tag-missing'] })] })]));
    render('/rooms/room-1/sections/section-1?tag=tag-1');
    expect(await screen.findByText('Ancora niente da mostrare qui.')).toBeInTheDocument();
    expect(screen.queryByText('Nessun Documento con questo Tag.')).not.toBeInTheDocument();
  });

  it('says when no Document matches the Tags, with a way back', async () => {
    sections = () => Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b-docs', tag_ids: ['tag-1'] })] })]));
    const user = render('/rooms/room-1/sections/section-1?tag=tag-missing');
    expect(await screen.findByText('Nessun Documento con questo Tag.')).toBeInTheDocument();
    expect(screen.queryByText('Ancora niente da mostrare qui.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mostra tutti' }));
    expect(await screen.findByRole('link', { name: 'Bunta' })).toBeInTheDocument();
  });

  it('shows no filters in a Section without Documents blocks', async () => {
    sections = () => Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b', kind: 'maps', tag_ids: [] })] })]));
    render();
    expect(await screen.findByRole('link', { name: 'La Corte' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Filtra per Tag' })).not.toBeInTheDocument();
  });

  it("shows a Player a Clocks block's clocks (spec 61)", async () => {
    sections = () =>
      Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b-clocks', kind: 'clocks', tag_ids: [], all_clocks: true })] })]));
    const answer = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((path: string, init?: unknown) => {
      if (path === '/rooms/room-1/clocks') return Promise.resolve([rawClock()]);
      if (path === '/rooms/room-1/clock-rules') return Promise.resolve(rawRules());
      return answer(path, init as never);
    });
    render();
    expect(await screen.findByRole('img', { name: 'Allarme: 4 su 8, Aperto' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Clock' })).toBeInTheDocument();
  });

  it('names the Room after its home while the Room loads', async () => {
    room = () => new Promise(() => {});
    render();
    expect(await screen.findByRole('heading', { level: 1, name: 'Tokyo' })).toBeInTheDocument();
    expect(screen.getAllByText('Home della Stanza').length).toBeGreaterThan(0);
  });

  it('shows an empty state for a Section with nothing the viewer sees', async () => {
    sections = () => Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b', kind: 'maps', tag_ids: [] })] })]));
    maps = [];
    render();
    expect(await screen.findByText('Ancora niente da mostrare qui.')).toBeInTheDocument();
  });

  it('shows an empty state for a Section without blocks', async () => {
    sections = () => Promise.resolve(rawSections([rawSection()]));
    render();
    expect(await screen.findByText('Ancora niente da mostrare qui.')).toBeInTheDocument();
  });

  it('shows the Master an empty block, and edits the Section in place', async () => {
    members = [rawMember({ role: 'master' })];
    sections = () => Promise.resolve(rawSections([rawSection({ blocks: [rawBlock({ id: 'b', kind: 'maps', tag_ids: [] })] })]));
    maps = [];
    const user = render();
    expect(await screen.findByText('Niente da mostrare')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Modifica' }));
    expect(screen.getByRole('button', { name: 'Sposta il blocco' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fine' }));
    expect(screen.queryByRole('button', { name: 'Sposta il blocco' })).not.toBeInTheDocument();
  });

  it('renames the Section and edits its description in place (spec 60)', async () => {
    members = [rawMember({ role: 'master' })];
    const user = render();
    await user.click(await screen.findByRole('button', { name: 'Modifica' }));
    await user.click(screen.getByRole('button', { name: /Rinomina la sezione/ }));
    const input = screen.getByRole('textbox', { name: 'Titolo' });
    await user.clear(input);
    await user.type(input, 'Shibuya{Enter}');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/sections/section-1', { method: 'PATCH', json: { title: 'Shibuya' } });
    await user.click(screen.getByRole('button', { name: /Neon/ }));
    const description = screen.getByRole('textbox', { name: 'Descrizione' });
    await user.clear(description);
    await user.type(description, 'Di giorno');
    await user.tab();
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/sections/section-1', { method: 'PATCH', json: { description: 'Di giorno' } });
  });

  it('shows a Player the shown tools inline, leaving out the hidden ones (spec 60)', async () => {
    sections = () =>
      Promise.resolve(
        rawSections([
          rawSection({
            can_edit: false,
            blocks: [
              rawBlock({ id: 'b-poll', kind: 'tool', tag_ids: [], module_id: 'm-1', tool_kind: 'poll', heading: 'Il sistema' }),
              rawBlock({ id: 'b-retro', kind: 'tool', tag_ids: [], module_id: 'm-2', tool_kind: 'retro' }),
            ],
          }),
        ]),
      );
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((path: string, init?: unknown) =>
      path === '/rooms/room-1/sections/section-1/tools'
        ? Promise.resolve({
            revision: 2,
            tools: [{ module_id: 'm-1', players_visible: true, module: { id: 'm-1', kind: 'poll', position: 0, columns: [], polls: [rawPoll()] } }],
          })
        : base(path, init as never),
    );
    render();
    expect(await screen.findByText('Quale sistema?')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Il sistema' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Retro' })).not.toBeInTheDocument();
  });

  it('folds a block from its heading', async () => {
    const user = render();
    const toggle = await screen.findByRole('button', { name: /Il patto/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('says when the Section is gone', async () => {
    render('/rooms/room-1/sections/gone');
    expect(await screen.findByText('Questa sezione non esiste più.')).toBeInTheDocument();
  });

  it('says when the landing fails to load', async () => {
    sections = () => Promise.reject(new Error('no'));
    render();
    expect(await screen.findByText('Impossibile caricare la pagina.')).toBeInTheDocument();
  });
});

// Ticket #462: a Section's Document cards and the Documents page's carry the
// same buttons for the same viewer, by the same rules (ticket #450).
describe("the Document cards' bookmark and spotlight buttons", () => {
  const cardButtons = async (path: string, page: ReactElement, query = '') => {
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path={path} element={page} />
      </Routes>,
      { route: `${path.replace(':roomId', 'room-1').replace(':sectionId', 'section-1')}${query}`, wrapper: ViewAsProvider },
    );
    const card = (await screen.findByRole('link', { name: 'Bunta' })).closest('.document-card') as HTMLElement;
    const names = within(card)
      .queryAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    unmount();
    return names;
  };
  const both = async (query = '') => ({
    documents: await cardButtons('/rooms/:roomId/documents', <RoomDocumentsPage />, query),
    section: await cardButtons('/rooms/:roomId/sections/:sectionId', <RoomSectionPage />, query),
  });

  it('gives a Player the bookmark button on both pages, no star (AC1, AC3)', async () => {
    members = [rawMember({ user_id: 'user-1' }), rawMember({ user_id: 'user-2', role: 'master', display_name: 'Master' })];
    const { documents, section } = await both();
    expect(section).toEqual(['Aggiungi ai segnalibri']);
    expect(section).toEqual(documents);
  });

  it('gives the Master the bookmark button and the star on both pages (AC2)', async () => {
    members = [rawMember({ user_id: 'user-1', role: 'master', display_name: 'Io' })];
    const { documents, section } = await both();
    expect(section).toEqual(['Aggiungi ai segnalibri', 'Metti in evidenza']);
    expect(section).toEqual(documents);
  });

  it('gives neither on both pages while the Master views the Room as a member (AC4)', async () => {
    members = [rawMember({ user_id: 'user-1', role: 'master', display_name: 'Io' }), rawMember({ user_id: 'user-2', display_name: 'Alice' })];
    const { documents, section } = await both('?as=user-2');
    expect(section).toEqual([]);
    expect(section).toEqual(documents);
  });
});

// Ticket #488: the Documents page's heading actions on a custom Section, with
// a create action per kind of content its blocks list.
describe("the Section heading's actions", () => {
  const master = rawMember({ user_id: 'user-1', role: 'master', is_admin: true, display_name: 'Io' });
  const alice = rawMember({ user_id: 'user-2', display_name: 'Alice' });
  const withBlocks = (...kinds: string[]) =>
    Promise.resolve(
      rawSections([
        rawSection({
          blocks: kinds.map((kind) =>
            kind === 'documents'
              ? rawBlock({ id: 'b-docs', tag_ids: ['tag-1'] })
              : rawBlock({ id: `b-${kind}`, kind, tag_ids: [], features: ['retro'] }),
          ),
        }),
      ]),
    );
  const actionsToggle = () => screen.findByRole('button', { name: 'Azioni per la Stanza La Cripta' });
  const createButton = (name: RegExp) => screen.queryByRole('button', { name });

  /** Renders the Section on a wide screen (`sm` and up); `restore` puts the phone back. */
  async function renderWide(route?: string) {
    const restore = matchMediaQueries(['(min-width: 48em)']);
    const user = render(route);
    await actionsToggle();
    return { user, restore };
  }

  beforeEach(() => {
    members = [master, alice];
  });

  it('shows the create buttons, View as, Invite and Actions in that order on a wide screen (AC1, AC4)', async () => {
    sections = () => withBlocks('documents', 'maps');
    const { restore } = await renderWide();
    try {
      const heading = (await actionsToggle()).closest('.page-heading') as HTMLElement;
      const names = within(heading)
        .getAllByRole('button')
        .map((button) => button.textContent)
        .filter((name) => ['Crea Documento', 'Nuova mappa', 'Vedi come un membro', 'Invita', 'Azioni'].includes(name ?? ''));
      expect(names).toEqual(['Crea Documento', 'Nuova mappa', 'Vedi come un membro', 'Invita', 'Azioni']);
    } finally {
      restore();
    }
  });

  it('offers only the create action its blocks call for (AC4)', async () => {
    sections = () => withBlocks('documents');
    const { restore } = await renderWide();
    try {
      expect(createButton(/Crea Documento/)).toBeInTheDocument();
      expect(createButton(/Nuova mappa/)).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it('offers no create action without Documents or Maps blocks, keeping the rest (AC4)', async () => {
    sections = () => withBlocks('session_zero');
    const { restore } = await renderWide();
    try {
      expect(createButton(/Crea Documento/)).not.toBeInTheDocument();
      expect(createButton(/Nuova mappa/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Vedi come un membro' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Invita' })).toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it('opens an empty create Document window and creates the Document (AC2)', async () => {
    sections = () => withBlocks('documents', 'maps');
    const { user, restore } = await renderWide();
    try {
      await user.click(createButton(/Crea Documento/)!);
      const dialog = await screen.findByRole('dialog', { name: 'Crea Documento' });
      const name = within(dialog).getByRole('textbox', { name: /^Nome/ });
      expect(name).toHaveValue('');
      await user.type(name, 'Kaito');
      await user.click(within(dialog).getByRole('button', { name: /Crea/ }));
      await vi.waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith(
          '/rooms/room-1/documents',
          expect.objectContaining({ method: 'POST', json: expect.objectContaining({ name: 'Kaito', tag_ids: [] }) }),
        ),
      );
    } finally {
      restore();
    }
  });

  it('opens the new map window over the Section and then the new map (AC3)', async () => {
    sections = () => withBlocks('maps');
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((path: string, init?: { method?: string }) =>
      path === '/rooms/room-1/maps' && init?.method === 'POST'
        ? Promise.resolve(rawMapDetail({ id: 'map-9', name: 'Kindred' }))
        : base(path, init as never),
    );
    const restore = matchMediaQueries(['(min-width: 48em)']);
    try {
      renderWithProviders(
        <Routes>
          <Route path="/rooms/:roomId/sections/:sectionId" element={<RoomSectionPage />} />
          <Route path="/rooms/:roomId/maps/:mapId" element={<p>La mappa</p>} />
        </Routes>,
        { route: '/rooms/room-1/sections/section-1' },
      );
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /Nuova mappa/ }));
      const dialog = await screen.findByRole('dialog', { name: 'Nuova mappa' });
      // The Maps page's window: the choice of a free board or a geographic map.
      expect(within(dialog).getByText('Mappa geografica')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1, name: 'Tokyo' })).toBeInTheDocument();
      await user.type(within(dialog).getByRole('textbox', { name: /Nome/ }), 'Kindred');
      await user.click(within(dialog).getByRole('button', { name: 'Nuova mappa' }));
      expect(await screen.findByText('La mappa')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith(
        '/rooms/room-1/maps',
        expect.objectContaining({ method: 'POST', json: expect.objectContaining({ name: 'Kindred', kind: 'free' }) }),
      );
    } finally {
      restore();
    }
  });

  it('gives a Player who may create Documents the create actions, and one who may not none (AC5)', async () => {
    members = [rawMember({ user_id: 'user-1' })];
    sections = () => withBlocks('documents', 'maps');
    const allowed = await renderWide();
    try {
      expect(createButton(/Crea Documento/)).toBeInTheDocument();
      expect(createButton(/Nuova mappa/)).toBeInTheDocument();
      // Not an Administrator, not the Master: no Invite, no View as.
      expect(screen.queryByRole('button', { name: 'Invita' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Vedi come un membro' })).not.toBeInTheDocument();
    } finally {
      allowed.restore();
    }
  });

  it('gives a Player the Room forbids to create Documents no create action (AC5)', async () => {
    members = [rawMember({ user_id: 'user-1' })];
    room = () => Promise.resolve(rawRoom({ players_can_create_documents: false }));
    sections = () => withBlocks('documents', 'maps');
    const { user, restore } = await renderWide();
    try {
      expect(createButton(/Crea Documento/)).not.toBeInTheDocument();
      expect(createButton(/Nuova mappa/)).not.toBeInTheDocument();
      await user.click(await actionsToggle());
      expect(screen.queryByRole('menuitem', { name: /Crea Documento|Nuova mappa/ })).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it('shows none of the actions while the Master views the Room as a member (AC6)', async () => {
    sections = () => withBlocks('documents', 'maps');
    const restore = matchMediaQueries(['(min-width: 48em)']);
    try {
      renderWithProviders(
        <Routes>
          <Route path="/rooms/:roomId/sections/:sectionId" element={<RoomSectionPage />} />
        </Routes>,
        { route: '/rooms/room-1/sections/section-1?as=user-2', wrapper: ViewAsProvider },
      );
      expect(await screen.findByRole('heading', { level: 1, name: 'Tokyo' })).toBeInTheDocument();
      await screen.findByRole('link', { name: 'Aiko' });
      expect(createButton(/Crea Documento/)).not.toBeInTheDocument();
      expect(createButton(/Nuova mappa/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Azioni per la Stanza/ })).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  // The tests' screen is a phone.
  it('puts the create actions at the top of the Actions menu on a phone, none in the row (AC7)', async () => {
    sections = () => withBlocks('documents', 'maps');
    const user = render();
    await user.click(await actionsToggle());
    expect(createButton(/Crea Documento/)).not.toBeInTheDocument();
    expect(createButton(/Nuova mappa/)).not.toBeInTheDocument();
    const items = within(screen.getByRole('menu'))
      .getAllByRole('menuitem')
      .map((item) => item.textContent);
    expect(items.slice(0, 3)).toEqual(['Crea Documento', 'Nuova mappa', 'Invita']);

    await user.click(screen.getByRole('menuitem', { name: 'Crea Documento' }));
    expect(await screen.findByRole('dialog', { name: 'Crea Documento' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(await actionsToggle());
    await user.click(screen.getByRole('menuitem', { name: 'Nuova mappa' }));
    expect(await screen.findByRole('dialog', { name: 'Nuova mappa' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('takes whoever leaves the Room from the Actions menu to their Rooms', async () => {
    members = [rawMember({ user_id: 'user-1' })];
    renderWithProviders(
      <Routes>
        <Route path="/rooms/:roomId/sections/:sectionId" element={<RoomSectionPage />} />
        <Route path="/rooms" element={<p>Le mie Stanze</p>} />
      </Routes>,
      { route: '/rooms/room-1/sections/section-1' },
    );
    const user = userEvent.setup();
    await user.click(await actionsToggle());
    await user.click(screen.getByRole('menuitem', { name: 'Esci' }));
    const dialog = await screen.findByRole('dialog', { name: 'Uscire da "La Cripta"?' });
    await user.click(within(dialog).getByRole('button', { name: 'Esci' }));
    expect(await screen.findByText('Le mie Stanze')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/members/user-1', { method: 'DELETE' });
  });

  it('keeps the actions while the Master turns edit mode on and off (AC9)', async () => {
    sections = () => withBlocks('documents', 'maps');
    const { user, restore } = await renderWide();
    try {
      await user.click(screen.getByRole('button', { name: 'Modifica' }));
      expect(createButton(/Crea Documento/)).toBeInTheDocument();
      expect(createButton(/Nuova mappa/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Fine' }));
      expect(createButton(/Crea Documento/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Azioni per la Stanza La Cripta' })).toBeInTheDocument();
    } finally {
      restore();
    }
  });
});
