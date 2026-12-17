import type { ComponentProps, ReactNode } from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DragEndEvent } from '@dnd-kit/core';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { notifyError } from '../../../lib/notify';
import { useRoomEvents } from '../../../hooks/useRoomEvents';
import { ViewAsContext } from '../../../hooks/useViewAs';
import { BookmarksButton } from '../../../components/bookmarks/BookmarksButton';
import { BookmarksPanel } from '../../../components/bookmarks/BookmarksPanel';
import { matchMediaQueries } from '../../media';
import { renderWithProviders } from '../../utils';

// Partial: the Room stream (useRoomEvents) checks `instanceof ApiError`.
vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../lib/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));
vi.mock('../../../hooks/useRoomEvents', () => ({ useRoomEvents: vi.fn(() => 'open') }));

let dragEnd: ((event: DragEndEvent) => void) | undefined;
vi.mock('@dnd-kit/core', async (original) => {
  const actual = await original<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
      dragEnd = props.onDragEnd;
      return <actual.DndContext {...props} />;
    },
  };
});

const fetchMock = vi.mocked(apiFetch);
const TAGS = [
  { id: 't-npc', name: 'PNG', category: null },
  { id: 't-place', name: 'Luogo', category: null },
];

interface RawRow {
  id: string;
  group_id?: string | null;
  in_spotlight?: boolean;
  is_new?: boolean;
  image_url?: string | null;
  tag_ids?: string[];
}

function raw(rows: RawRow[], groups = [{ id: 'g1', name: 'Barovia' }, { id: 'g2', name: 'Indagini' }]) {
  return {
    groups,
    bookmarks: rows.map((row) => ({
      id: row.id,
      document_id: `doc-${row.id}`,
      group_id: row.group_id ?? null,
      in_spotlight: row.in_spotlight ?? false,
      is_new: row.is_new ?? false,
      name: `Doc ${row.id}`,
      subtitle: null,
      tag_ids: row.tag_ids ?? [],
      image_url: row.image_url ?? null,
    })),
  };
}

// A Player's list: one new spotlight with an image, two in "Barovia", none in
// "Indagini", one in no group.
const LIST = raw([
  { id: 's1', in_spotlight: true, is_new: true, image_url: 'https://img.test/s1.webp', tag_ids: ['t-npc'] },
  { id: 'a1', group_id: 'g1', tag_ids: ['gone', 't-place'] },
  { id: 'a2', group_id: 'g1' },
  { id: 'u1' },
]);

let list: ReturnType<typeof raw>;

beforeEach(() => {
  dragEnd = undefined;
  list = LIST;
  fetchMock.mockReset();
  fetchMock.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === '/rooms/room-1/tags') return Promise.resolve(TAGS);
    if (init?.method === 'DELETE') return Promise.resolve(undefined);
    return Promise.resolve(list);
  });
  vi.mocked(notifyError).mockClear();
});

let restoreMedia: (() => void) | undefined;
afterEach(() => {
  restoreMedia?.();
  restoreMedia = undefined;
});

function renderPanel({
  readOnly = false,
  onClose = vi.fn(),
  route = '/rooms/room-1/documents/doc-a1',
}: { readOnly?: boolean; onClose?: () => void; route?: string } = {}) {
  const wrapper = readOnly
    ? ({ children }: { children: ReactNode }) => (
        <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'p1' }}>{children}</ViewAsContext.Provider>
      )
    : undefined;
  renderWithProviders(
    <Routes>
      <Route
        path="/rooms/:roomId/documents/:documentId"
        element={<BookmarksPanel roomId="room-1" opened onClose={onClose} />}
      />
      <Route path="/rooms/:roomId/maps/:mapId" element={<BookmarksPanel roomId="room-1" opened onClose={onClose} />} />
    </Routes>,
    { route, wrapper },
  );
  return { user: userEvent.setup(), onClose };
}

const section = (name: string) => screen.getByRole('region', { name });
const calls = (method: string) => fetchMock.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === method);

describe('the top bar button', () => {
  it('reads nothing until it opens, then opens and closes the list, by click or Ctrl B', async () => {
    const user = userEvent.setup();
    renderWithProviders(<BookmarksButton roomId="room-1" />);
    const button = screen.getByRole('button', { name: 'Segnalibri (Ctrl B)' });
    expect(button).toHaveAttribute('aria-keyshortcuts', 'Control+B Meta+B');
    expect(button).toHaveAttribute('data-tour', 'bookmarks');
    expect(fetchMock).not.toHaveBeenCalled();

    expect(button.querySelector('svg')).not.toHaveAttribute('fill', 'var(--accent-primary)');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    // QA of #450: the icon itself in the accent red, as in the design.
    expect(button.querySelector('svg')).toHaveAttribute('fill', 'var(--accent-primary)');
    expect(await screen.findByRole('link', { name: /Doc u1/ })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks');

    fireEvent.keyDown(document.documentElement, { key: 'b', code: 'KeyB', ctrlKey: true });
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'));
    fireEvent.keyDown(document.documentElement, { key: 'b', code: 'KeyB', ctrlKey: true });
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'true'));
    await user.click(screen.getByRole('button', { name: 'Chiudi' }));
    await waitFor(() => expect(button).toHaveAttribute('aria-expanded', 'false'));
  });

  // The Markdown editor uses Ctrl B for bold.
  it('leaves Ctrl B to a text field', () => {
    renderWithProviders(
      <>
        <textarea aria-label="Testo" />
        <BookmarksButton roomId="room-1" />
      </>,
    );
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Testo' }), { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(screen.getByRole('button', { name: 'Segnalibri (Ctrl B)' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows ⌘ B on an Apple device', () => {
    const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh)');
    renderWithProviders(<BookmarksButton roomId="room-1" />);
    expect(screen.getByRole('button', { name: 'Segnalibri (⌘ B)' })).toBeInTheDocument();
    agent.mockRestore();
  });
});

describe('the list', () => {
  it('shows the spotlight group first, then the groups, then no group, with what each row needs', async () => {
    renderPanel();
    await screen.findByRole('link', { name: /Doc u1/ });

    expect(screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual([
      'In evidenza dal Master',
      'Barovia',
      'Indagini',
      'Senza gruppo',
    ]);
    // AC12: counts are of what the member sees.
    expect(within(section('Barovia')).getByLabelText('2 segnalibri')).toHaveTextContent('2');
    expect(within(section('In evidenza dal Master')).getByLabelText('1 segnalibro')).toBeInTheDocument();
    // The spotlight group can't be renamed or deleted (D-54): no menu.
    expect(within(section('In evidenza dal Master')).queryByRole('button', { name: /Azioni per il gruppo/ })).toBeNull();
    expect(within(section('Barovia')).getByRole('button', { name: 'Azioni per il gruppo «Barovia»' })).toBeInTheDocument();

    const spotlighted = screen.getByRole('link', { name: /Doc s1/ });
    expect(spotlighted).toHaveAttribute('href', '/rooms/room-1/documents/doc-s1');
    expect(within(spotlighted).getByRole('img', { name: 'Nuovo' })).toBeInTheDocument();
    expect(spotlighted.querySelector('img')).toHaveAttribute('src', 'https://img.test/s1.webp');
    expect(spotlighted).toHaveTextContent('PNG');
    // The current Document is marked; the first Tag the Room still has is shown; no image, no thumbnail.
    const current = screen.getByRole('link', { name: /Doc a1/ });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveTextContent('Luogo');
    expect(current.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: /Doc a2/ })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: 'Trascina «Doc a2»' })).toBeInTheDocument();
    expect(vi.mocked(useRoomEvents).mock.calls.at(-1)?.[0]).toBe('room-1');
  });

  it('closes when a row is opened', async () => {
    const { user, onClose } = renderPanel();
    await user.click(await screen.findByRole('link', { name: /Doc u1/ }));
    expect(onClose).toHaveBeenCalled();
  });

  it('folds and unfolds a section', async () => {
    const { user } = renderPanel();
    await screen.findByRole('link', { name: /Doc a2/ });
    const toggle = within(section('Barovia')).getByRole('button', { name: /Barovia/, expanded: true });
    await user.click(toggle);
    expect(screen.queryByRole('link', { name: /Doc a2/ })).toBeNull();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByRole('link', { name: /Doc a2/ })).toBeInTheDocument();
  });

  // The Tags only add a label: the list doesn't wait for them.
  it('shows the list without Tags when they cannot be read', async () => {
    fetchMock.mockImplementation((path: string) =>
      path === '/rooms/room-1/tags' ? Promise.reject(new Error('offline')) : Promise.resolve(list),
    );
    renderPanel();
    expect(await screen.findByRole('link', { name: /Doc s1/ })).not.toHaveTextContent('PNG');
  });

  it('shows placeholder rows while loading', () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderPanel();
    expect(screen.getByLabelText('Caricamento dei segnalibri')).toHaveAttribute('aria-busy', 'true');
    // Nothing to reorder yet (QA of #450).
    expect(screen.queryByRole('button', { name: 'Riordina' })).toBeNull();
  });

  it('offers to try again after an error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const { user } = renderPanel();
    expect(await screen.findByText('Non è stato possibile caricare i segnalibri.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Riordina' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Riprova' }));
    expect(await screen.findByRole('link', { name: /Doc u1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Riordina' })).toBeInTheDocument();
  });

  // AC12: the same text whether or not hidden bookmarks exist.
  it('says there is nothing yet when there are no bookmarks and no groups', async () => {
    list = raw([], []);
    renderPanel();
    expect(await screen.findByText('Nessun segnalibro')).toBeInTheDocument();
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Riordina' })).toBeNull();
  });

  it('shows the groups even with no bookmark in them, and no spotlight group', async () => {
    list = raw([]);
    renderPanel();
    expect(await screen.findByRole('region', { name: 'Indagini' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'In evidenza dal Master' })).toBeNull();
  });
});

describe("a row's menu", () => {
  async function openMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(await screen.findByRole('button', { name: `Azioni per «${name}»` }));
  }

  it('moves a bookmark up or down in its place, and not past either end', async () => {
    const { user } = renderPanel();
    await openMenu(user, 'Doc a1');
    expect(screen.getByRole('menuitem', { name: 'Sposta su' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Sposta giù' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/a1', {
      method: 'PATCH',
      json: { group_id: 'g1', in_spotlight: false, before_id: null },
    });

    await openMenu(user, 'Doc a2');
    expect(screen.getByRole('menuitem', { name: 'Sposta giù' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Sposta su' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/a2', {
      method: 'PATCH',
      json: { group_id: 'g1', in_spotlight: false, before_id: 'a1' },
    });
  });

  // AC4, AC8: into another group or out of every group, a spotlighted one too.
  it('moves a bookmark into another group or to no group', async () => {
    const { user } = renderPanel();
    await openMenu(user, 'Doc s1');
    expect(screen.getByRole('menuitem', { name: 'Barovia' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Senza gruppo' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/s1', {
      method: 'PATCH',
      json: { group_id: null, in_spotlight: false, before_id: null },
    });

    await openMenu(user, 'Doc u1');
    // Already in no group: not offered.
    expect(screen.queryByRole('menuitem', { name: 'Senza gruppo' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Indagini' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/u1', {
      method: 'PATCH',
      json: { group_id: 'g2', in_spotlight: false, before_id: null },
    });
  });

  it('creates a group and moves the bookmark into it', async () => {
    const { user } = renderPanel();
    await openMenu(user, 'Doc u1');
    await user.click(screen.getByRole('menuitem', { name: 'Nuovo gruppo…' }));
    list = raw([], [...LIST.groups, { id: 'g3', name: 'Viaggio' }]);
    await user.type(screen.getByRole('textbox', { name: 'Nome del nuovo gruppo' }), '  Viaggio {Enter}');

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups', { method: 'POST', json: { name: 'Viaggio' } }),
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/u1', {
        method: 'PATCH',
        json: { group_id: 'g3', in_spotlight: false, before_id: null },
      }),
    );
    expect(screen.queryByRole('textbox', { name: 'Nome del nuovo gruppo' })).toBeNull();
  });

  it('removes a bookmark', async () => {
    const { user } = renderPanel();
    await openMenu(user, 'Doc u1');
    await user.click(screen.getByRole('menuitem', { name: 'Togli dai segnalibri' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/u1', { method: 'DELETE' });
  });

  it('says so when a write fails', async () => {
    const { user } = renderPanel();
    await screen.findByRole('link', { name: /Doc u1/ });
    fetchMock.mockRejectedValueOnce(new Error('Sola lettura'));
    await openMenu(user, 'Doc u1');
    await user.click(screen.getByRole('menuitem', { name: 'Togli dai segnalibri' }));
    await waitFor(() => expect(notifyError).toHaveBeenCalled());
  });

  // On a phone the same entries open in a sheet from the bottom.
  it('opens as a bottom sheet on a phone', async () => {
    restoreMedia = matchMediaQueries(['(max-width: 48em)']);
    const { user, onClose } = renderPanel();
    await openMenu(user, 'Doc a1');
    const sheet = screen.getByRole('dialog', { name: 'Doc a1' });
    // QA of #450: a short sheet with a grab handle, not the whole screen.
    expect(sheet).toHaveClass('bookmark-sheet');
    expect(sheet.querySelector('.bookmark-sheet-grip')).not.toBeNull();
    expect(within(sheet).getByRole('button', { name: 'Sposta su' })).toBeDisabled();
    await user.click(within(sheet).getByRole('button', { name: 'Indagini' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/a1', {
      method: 'PATCH',
      json: { group_id: 'g2', in_spotlight: false, before_id: null },
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Doc a1' })).toBeNull());

    await openMenu(user, 'Doc a1');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Doc a1' })).toBeNull());
    // Esc closes the sheet only, not the panel under it.
    expect(onClose).not.toHaveBeenCalled();
    await openMenu(user, 'Doc a1');
    await user.click(within(screen.getByRole('dialog', { name: 'Doc a1' })).getByRole('button', { name: 'Togli dai segnalibri' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/a1', { method: 'DELETE' });
  });
});

describe('the groups', () => {
  async function openGroupMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(await screen.findByRole('button', { name: `Azioni per il gruppo «${name}»` }));
  }

  it('renames a group, or gives up with Esc', async () => {
    const { user } = renderPanel();
    await openGroupMenu(user, 'Barovia');
    await user.click(screen.getByRole('menuitem', { name: 'Rinomina' }));
    const field = screen.getByRole('textbox', { name: 'Nuovo nome del gruppo' });
    expect(field).toHaveValue('Barovia');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Nuovo nome del gruppo' })).toBeNull();
    // Esc closed the field, not the panel.
    expect(screen.getByRole('region', { name: 'Barovia' })).toBeInTheDocument();

    await openGroupMenu(user, 'Barovia');
    await user.click(screen.getByRole('menuitem', { name: 'Rinomina' }));
    await user.clear(screen.getByRole('textbox', { name: 'Nuovo nome del gruppo' }));
    await user.type(screen.getByRole('textbox', { name: 'Nuovo nome del gruppo' }), 'Valle{Enter}');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups/g1', { method: 'PATCH', json: { name: 'Valle' } });
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Nuovo nome del gruppo' })).toBeNull());
  });

  it('moves a group up or down, not past the ends', async () => {
    const { user } = renderPanel();
    await openGroupMenu(user, 'Barovia');
    expect(screen.getByRole('menuitem', { name: 'Sposta su' })).toBeDisabled();
    await user.click(screen.getByRole('menuitem', { name: 'Sposta giù' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups/order', { method: 'PUT', json: { ids: ['g2', 'g1'] } });

    list = LIST;
    await openGroupMenu(user, 'Indagini');
    await user.click(screen.getByRole('menuitem', { name: 'Sposta su' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/groups/order', { method: 'PUT', json: { ids: ['g2', 'g1'] } });
  });

  // AC4: deleting a group keeps its bookmarks, in no group.
  it('deletes a group after saying its bookmarks stay', async () => {
    const { user, onClose } = renderPanel();
    await openGroupMenu(user, 'Barovia');
    await user.click(screen.getByRole('menuitem', { name: 'Elimina gruppo' }));
    const dialog = screen.getByRole('dialog', { name: 'Eliminare il gruppo «Barovia»?' });
    // QA of #450: the group's menu doesn't stay drawn behind the confirm.
    expect(screen.queryByRole('menu')).toBeNull();
    expect(dialog).toHaveTextContent('I 2 segnalibri restano, senza gruppo.');
    await user.click(within(dialog).getByRole('button', { name: 'Annulla' }));
    await openGroupMenu(user, 'Barovia');
    await user.click(screen.getByRole('menuitem', { name: 'Elimina gruppo' }));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Eliminare il gruppo/ })).toBeNull());
    // QA of #450: Esc closes the confirm only, not the panel around it.
    expect(onClose).not.toHaveBeenCalled();
    expect(calls('DELETE')).toEqual([]);

    await openGroupMenu(user, 'Indagini');
    await user.click(screen.getByRole('menuitem', { name: 'Elimina gruppo' }));
    const empty = screen.getByRole('dialog', { name: 'Eliminare il gruppo «Indagini»?' });
    expect(empty).toHaveTextContent('Il gruppo è vuoto.');
    await user.click(within(empty).getByRole('button', { name: 'Elimina gruppo' }));
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups/g2', { method: 'DELETE' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Eliminare il gruppo/ })).toBeNull());
  });

  it('creates a group from the end of the list; a blank name saves nothing', async () => {
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Nuovo gruppo' }));
    const field = screen.getByRole('textbox', { name: 'Nome del nuovo gruppo' });
    await user.type(field, '   {Enter}');
    expect(calls('POST')).toEqual([]);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Nome del nuovo gruppo' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Nuovo gruppo' }));
    await user.click(screen.getByRole('button', { name: 'Annulla' }));
    expect(screen.queryByRole('textbox', { name: 'Nome del nuovo gruppo' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Nuovo gruppo' }));
    await user.type(screen.getByRole('textbox', { name: 'Nome del nuovo gruppo' }), 'x'.repeat(61));
    expect(screen.getByRole('textbox', { name: 'Nome del nuovo gruppo' })).toHaveValue('x'.repeat(60));
    expect(screen.getByText('Massimo 60 caratteri')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(fetchMock).toHaveBeenCalledWith('/rooms/room-1/bookmarks/groups', { method: 'POST', json: { name: 'x'.repeat(60) } });
    // A group made from the list's end moves nothing.
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Nome del nuovo gruppo' })).toBeNull());
    expect(calls('PATCH')).toEqual([]);
  });
});

// Ticket #467, AC2: a map's bookmark is a row like a Document's.
describe('a map bookmark', () => {
  const mapRow = (id: string, kind: 'free' | 'geographic', groupId: string | null) => ({
    id,
    document_id: null,
    map_id: `map-${id}`,
    map_kind: kind,
    group_id: groupId,
    in_spotlight: false,
    is_new: false,
    name: `Map ${id}`,
    subtitle: null,
    tag_ids: [],
    image_url: null,
  });

  beforeEach(() => {
    list = { ...LIST, bookmarks: [...LIST.bookmarks, mapRow('m1', 'geographic', 'g1'), mapRow('m2', 'free', null)] } as typeof LIST;
  });

  it('shows the map icon, opens the map page and is marked there', async () => {
    renderPanel({ route: '/rooms/room-1/maps/map-m1' });
    const geographic = await screen.findByRole('link', { name: /Map m1/ });
    expect(geographic).toHaveAttribute('href', '/rooms/room-1/maps/map-m1');
    expect(geographic).toHaveAttribute('aria-current', 'page');
    expect(geographic.querySelector('.bookmark-map-icon')).toHaveAttribute('data-kind', 'geographic');
    expect(geographic.querySelector('img')).toBeNull();
    expect(within(section('Barovia')).getByLabelText('3 segnalibri')).toBeInTheDocument();

    const free = screen.getByRole('link', { name: /Map m2/ });
    expect(free).toHaveAttribute('href', '/rooms/room-1/maps/map-m2');
    expect(free).not.toHaveAttribute('aria-current');
    expect(free.querySelector('.bookmark-map-icon')).toHaveAttribute('data-kind', 'free');
    expect(screen.getByRole('link', { name: /Doc a1/ })).not.toHaveAttribute('aria-current');
  });

  it('moves from its menu and by drag like a Document row', async () => {
    const { user } = renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Azioni per «Map m2»' }));
    await user.click(screen.getByRole('menuitem', { name: 'Indagini' }));
    expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/m2', {
      method: 'PATCH',
      json: { group_id: 'g2', in_spotlight: false, before_id: null },
    });

    dragEnd!({ active: { id: 'm1' }, over: { id: 'a1' } } as unknown as DragEndEvent);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/m1', {
        method: 'PATCH',
        json: { group_id: 'g1', in_spotlight: false, before_id: 'a1' },
      }),
    );
  });
});

describe('reordering', () => {
  it('drops a row on another row or on a heading, and ignores drops that move nothing', async () => {
    renderPanel();
    await screen.findByRole('link', { name: /Doc u1/ });
    const drop = (active: string, over: string | null) =>
      dragEnd!({ active: { id: active }, over: over === null ? null : { id: over } } as unknown as DragEndEvent);

    drop('u1', null);
    drop('u1', 'u1');
    drop('a1', 's1');
    expect(calls('PATCH')).toEqual([]);

    drop('u1', 'a1');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/u1', {
        method: 'PATCH',
        json: { group_id: 'g1', in_spotlight: false, before_id: 'a1' },
      }),
    );
    drop('a1', 'section:group:g2');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith('/rooms/room-1/bookmarks/a1', {
        method: 'PATCH',
        json: { group_id: 'g2', in_spotlight: false, before_id: null },
      }),
    );
  });

  // Design v1 on touch: rows don't drag until "Riordina", where they don't open either.
  it('shows the handles on a touch screen only in "Riordina", until "Fatto"', async () => {
    restoreMedia = matchMediaQueries(['(pointer: coarse)']);
    const { user } = renderPanel();
    await screen.findByRole('link', { name: /Doc u1/ });
    expect(screen.queryByRole('button', { name: /^Trascina/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Riordina' }));
    expect(screen.getByRole('button', { name: 'Trascina «Doc u1»' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Doc u1/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Azioni per «/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Fatto' }));
    expect(screen.getByRole('link', { name: /Doc u1/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Trascina/ })).toBeNull();
  });
});

// Spec 22b: the Master's preview as a member changes nothing (and the backend sends an empty list).
describe('while previewing as a member', () => {
  it('offers no change at all', async () => {
    const { user } = renderPanel({ readOnly: true });
    await user.click(await screen.findByRole('link', { name: /Doc u1/ }));
    expect(screen.queryByRole('button', { name: 'Riordina' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nuovo gruppo' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Azioni per/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Trascina/ })).toBeNull();
  });
});
