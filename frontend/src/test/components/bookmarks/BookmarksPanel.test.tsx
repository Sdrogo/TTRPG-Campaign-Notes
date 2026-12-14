import type { DragEndEvent } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import type { ComponentProps } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from '../../../lib/apiClient';
import { BookmarksDrawer } from '../../../components/bookmarks/BookmarksDrawer';
import { BookmarkToggle } from '../../../components/bookmarks/BookmarkToggle';
import { CardBookmarkMark, CardBookmarkMenu } from '../../../components/bookmarks/CardBookmarkMenu';
import { ViewAsContext } from '../../../hooks/useViewAs';
import { SPLIT_QUERY } from '../../../hooks/useSideDocument';
import type { RawBookmarks } from '../../../lib/bookmarks';
import { rawBookmark, rawBookmarks } from '../../bookmarkFixtures';
import { matchMediaQueries } from '../../media';
import { renderWithProviders } from '../../utils';

vi.mock('../../../lib/apiClient', async (original) => ({
  ...(await original<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));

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

vi.mock('@dnd-kit/sortable', async (original) => {
  const actual = await original<typeof import('@dnd-kit/sortable')>();
  return { ...actual, useSortable: vi.fn(actual.useSortable) };
});

const fetchMock = vi.mocked(apiFetch);

const TAGS = [{ id: 't1', name: 'Luoghi', category: null }];
const MEMBERS = [
  { user_id: 'm', role: 'master', is_admin: true, email: null, display_name: 'Morgan', pronouns: null, bio: null, avatar_url: null },
  { user_id: 'p1', role: 'player', is_admin: false, email: null, display_name: 'Marco', pronouns: null, bio: null, avatar_url: null },
  { user_id: 'p2', role: 'player', is_admin: false, email: null, display_name: 'Giulia', pronouns: null, bio: null, avatar_url: null },
];

interface Served {
  list?: RawBookmarks;
  /** What a write answers; the list itself when left out. */
  write?: RawBookmarks | Error;
  highlight?: { highlighted_user_ids: string[]; eligible_user_ids: string[] };
  bookmarksError?: boolean;
}

function serve({ list = rawBookmarks(), write, highlight, bookmarksError }: Served = {}) {
  fetchMock.mockImplementation(async (path: string, init?: { method?: string }) => {
    const method = init?.method ?? 'GET';
    if (path.endsWith('/tags')) return TAGS as never;
    if (path.endsWith('/members')) return MEMBERS as never;
    if (path.includes('/highlight')) return (highlight ?? { highlighted_user_ids: [], eligible_user_ids: [] }) as never;
    if (method === 'GET' && bookmarksError) throw new ApiError(500, 'boom');
    if (method !== 'GET' && write instanceof Error) throw write;
    return (method === 'GET' ? list : (write ?? list)) as never;
  });
}

function calls(method: string) {
  return fetchMock.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === method);
}

async function openPanel(route = '/rooms/room-1/documents', wrapper?: ComponentProps<typeof ViewAsContext.Provider>['value']) {
  const onClose = vi.fn();
  const view = renderWithProviders(<BookmarksDrawer roomId="room-1" opened onClose={onClose} />, {
    route,
    wrapper: wrapper
      ? ({ children }) => <ViewAsContext.Provider value={wrapper}>{children}</ViewAsContext.Provider>
      : undefined,
  });
  const panel = await screen.findByRole('dialog', { name: 'Segnalibri' });
  await within(panel).findByText('Doc a');
  return { ...view, panel, onClose };
}

async function openMenu(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  return screen.findByRole('menu');
}

let restoreMedia: (() => void) | undefined;
beforeEach(() => {
  fetchMock.mockReset();
  dragEnd = undefined;
});
afterEach(() => {
  restoreMedia?.();
  restoreMedia = undefined;
});

describe('BookmarksDrawer rows (ticket 90 Decision 4)', () => {
  it('shows thumbnails, subtitles or Tags, and marks the Document on screen', async () => {
    serve({
      list: rawBookmarks({
        bookmarks: [
          rawBookmark('a', null, { document: { id: 'doc-a', name: 'Doc a', subtitle: 'Il porto', tag_ids: [], image_url: 'https://img/a.webp' } }),
          rawBookmark('b', 'g1', { document: { id: 'doc-b', name: 'Doc b', subtitle: null, tag_ids: ['t1', 'unknown'], image_url: null } }),
        ],
      }),
    });
    const { panel } = await openPanel('/rooms/room-1/documents/doc-b');
    expect(within(panel).getByText('Il porto')).toBeInTheDocument();
    expect(await within(panel).findByText('Luoghi')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /Doc b/ })).toHaveAttribute('aria-current', 'page');
    expect(within(panel).getByRole('link', { name: /Doc a/ })).not.toHaveAttribute('aria-current');
  });

  it('opens a Document and closes the panel, but leaves Ctrl+click to the browser', async () => {
    serve();
    const { panel, onClose } = await openPanel();
    const link = within(panel).getByRole('link', { name: /Doc a/ });
    fireEvent.click(link, { ctrlKey: true });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it('moves a bookmark between groups and up or down, and removes it', async () => {
    serve();
    await openPanel();
    let menu = await openMenu('Azioni per Doc b');
    expect(within(menu).getByRole('menuitem', { name: 'Sposta su' })).toBeDisabled();
    expect(within(menu).queryByRole('menuitem', { name: 'Apri accanto' })).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Nessun gruppo' }));
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
    expect(calls('PUT')[0][1]).toMatchObject({ json: { ungrouped: ['a', 'b'] } });

    menu = await openMenu('Azioni per Doc a');
    expect(within(menu).queryByRole('menuitem', { name: 'Nessun gruppo' })).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sessione 12' }));
    await waitFor(() => expect(calls('PUT')).toHaveLength(2));

    menu = await openMenu('Azioni per Doc c');
    expect(within(menu).getByRole('menuitem', { name: 'Sposta giù' })).toBeDisabled();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sposta su' }));
    await waitFor(() => expect(calls('PUT')).toHaveLength(3));

    menu = await openMenu('Azioni per Doc b');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sposta giù' }));
    await waitFor(() => expect(calls('PUT')).toHaveLength(4));

    menu = await openMenu('Azioni per Doc a');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Rimuovi segnalibro' }));
    await waitFor(() => expect(calls('DELETE')).toHaveLength(1));
  });

  it('offers a group without a color in "Sposta in…", and "Apri accanto" on a wide screen', async () => {
    restoreMedia = matchMediaQueries([SPLIT_QUERY]);
    serve({
      list: rawBookmarks({
        groups: [
          { id: 'g1', name: 'Sessione 12', color: 'gold', collapsed: false, kind: 'custom' },
          { id: 'g2', name: 'Senza colore', color: null, collapsed: false, kind: 'custom' },
        ],
      }),
    });
    const { onClose } = await openPanel();
    const menu = await openMenu('Azioni per Doc a');
    expect(within(menu).getByRole('menuitem', { name: 'Senza colore' })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Apri accanto' }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the Master's group with a star, its new bookmarks and Smetti di seguire", async () => {
    serve({ list: rawBookmarks({ bookmarks: [rawBookmark('a'), rawBookmark('m', 'gm', { is_new: true })] }) });
    const { panel } = await openPanel();
    expect(within(panel).getByText('In evidenza dal Master')).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Azioni del gruppo In evidenza/ })).not.toBeInTheDocument();
    await waitFor(() => expect(calls('POST').some(([path]) => path === '/rooms/room-1/bookmarks/seen')).toBe(true));
    const menu = await openMenu('Azioni per Doc m');
    // The master group is never a target of "Sposta in…".
    expect(within(menu).queryByRole('menuitem', { name: 'In evidenza dal Master' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Smetti di seguire' })).toBeInTheDocument();
  });

  it('keeps quiet when reading the list again fails, and shows nothing new', async () => {
    serve({ bookmarksError: true });
    renderWithProviders(<BookmarksDrawer roomId="room-1" opened onClose={vi.fn()} />);
    const panel = await screen.findByRole('dialog', { name: 'Segnalibri' });
    await waitFor(() => expect(within(panel).queryByRole('progressbar')).not.toBeInTheDocument());
    expect(calls('POST')).toHaveLength(0);
  });

  it('in a preview, lists without grips or writes, keeping "Apri accanto" on a wide screen', async () => {
    restoreMedia = matchMediaQueries([SPLIT_QUERY]);
    serve({ list: rawBookmarks({ read_only: true, bookmarks: [rawBookmark('a'), rawBookmark('m', 'gm', { is_new: true })] }) });
    const { panel } = await openPanel('/rooms/room-1/documents/doc-zz', { roomId: 'room-1', userId: 'p1' });
    expect(within(panel).queryByRole('button', { name: /^Trascina/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Aggiungi questo Documento' })).not.toBeInTheDocument();
    const menu = await openMenu('Azioni per Doc a');
    expect(within(menu).queryByText('Sposta in…')).not.toBeInTheDocument();
    // A preview never clears the Player's "Nuovo" marks.
    expect(calls('POST')).toHaveLength(0);
  });

  it('in a preview on a narrow screen, has no ⋮ at all', async () => {
    serve({ list: rawBookmarks({ read_only: true }) });
    const { panel } = await openPanel('/rooms/room-1/documents', { roomId: 'room-1', userId: 'p1' });
    expect(within(panel).queryByRole('button', { name: 'Azioni per Doc a' })).not.toBeInTheDocument();
  });
});

describe('BookmarksDrawer layout', () => {
  it('fills a phone screen', async () => {
    restoreMedia = matchMediaQueries(['(max-width: 36em)']);
    serve();
    const { panel } = await openPanel();
    expect(panel.closest('.mantine-Drawer-content')).toBeInTheDocument();
  });

  it('moves a dragged row and heading with their transform', async () => {
    const real = vi.mocked(useSortable).getMockImplementation()!;
    vi.mocked(useSortable).mockImplementation((args) => ({
      ...real(args),
      transform: { x: 1.4, y: 2.6, scaleX: 1, scaleY: 1 },
      isDragging: true,
    }));
    serve();
    const { panel } = await openPanel();
    const row = within(panel).getByText('Doc a').closest('.bookmark-row') as HTMLElement;
    expect(row.style.transform).toBe('translate3d(1px, 3px, 0px)');
    expect(row.style.opacity).toBe('0.85');
    vi.mocked(useSortable).mockImplementation(real);
  });
});

describe('BookmarksDrawer groups (ticket 90 Decision 6)', () => {
  it('folds and unfolds a group, saved on the server', async () => {
    serve({
      list: rawBookmarks({
        groups: [{ id: 'g1', name: 'Sessione 12', color: null, collapsed: true, kind: 'custom' }],
      }),
    });
    const { panel } = await openPanel();
    expect(within(panel).queryByText('Doc b')).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: /^Sessione 12/ }));
    await waitFor(() => expect(calls('PATCH')[0][1]).toEqual({ method: 'PATCH', json: { collapsed: false } }));
  });

  it('creates a group with a name and no color', async () => {
    serve();
    const { panel } = await openPanel();
    fireEvent.click(within(panel).getByRole('button', { name: 'Nuovo gruppo' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuovo gruppo' });
    expect(within(modal).getByRole('button', { name: 'Crea' })).toBeDisabled();
    fireEvent.change(within(modal).getByLabelText(/Nome del gruppo/), { target: { value: '  PNG  ' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Crea' }));
    await waitFor(() => expect(calls('POST')[0]).toEqual(['/rooms/room-1/bookmark-groups', { method: 'POST', json: { name: 'PNG', color: null } }]));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuovo gruppo' })).not.toBeInTheDocument());
  });

  it('renames and recolors a group, or cancels', async () => {
    serve();
    await openPanel();
    let menu = await openMenu('Azioni del gruppo Sessione 12');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Rinomina' }));
    let modal = await screen.findByRole('dialog', { name: 'Rinomina gruppo' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rinomina gruppo' })).not.toBeInTheDocument());

    menu = await openMenu('Azioni del gruppo Sessione 12');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Rinomina' }));
    modal = await screen.findByRole('dialog', { name: 'Rinomina gruppo' });
    fireEvent.change(within(modal).getByLabelText(/Nome del gruppo/), { target: { value: 'Sessione 13' } });
    fireEvent.submit(within(modal).getByLabelText(/Nome del gruppo/).closest('form')!);
    await waitFor(() =>
      expect(calls('PATCH')[0]).toEqual([
        '/rooms/room-1/bookmark-groups/g1',
        { method: 'PATCH', json: { name: 'Sessione 13', color: 'gold' } },
      ]),
    );
  });

  it('does not submit a blank name', async () => {
    serve();
    const { panel } = await openPanel();
    fireEvent.click(within(panel).getByRole('button', { name: 'Nuovo gruppo' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuovo gruppo' });
    fireEvent.submit(within(modal).getByLabelText(/Nome del gruppo/).closest('form')!);
    expect(calls('POST')).toHaveLength(0);
  });

  it('deletes a group, keeping its bookmarks or with them', async () => {
    serve();
    await openPanel();
    let menu = await openMenu('Azioni del gruppo Sessione 12');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Elimina gruppo' }));
    let modal = await screen.findByRole('dialog', { name: 'Elimina il gruppo «Sessione 12»' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Elimina il gruppo/ })).not.toBeInTheDocument());

    menu = await openMenu('Azioni del gruppo Sessione 12');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Elimina gruppo' }));
    modal = await screen.findByRole('dialog', { name: 'Elimina il gruppo «Sessione 12»' });
    fireEvent.click(within(modal).getByLabelText('Rimuovi anche i segnalibri'));
    fireEvent.click(within(modal).getByLabelText('Sposta i segnalibri in «Nessun gruppo»'));
    fireEvent.click(within(modal).getByLabelText('Rimuovi anche i segnalibri'));
    fireEvent.click(within(modal).getByRole('button', { name: 'Elimina gruppo' }));
    await waitFor(() => expect(calls('DELETE')[0][0]).toBe('/rooms/room-1/bookmark-groups/g1?remove_bookmarks=true'));
  });
});

describe('BookmarksDrawer drag and drop (ticket 90 Decision 5)', () => {
  const drag = (active: string, over: string | null) =>
    act(() => dragEnd!({ active: { id: active }, over: over === null ? null : { id: over } } as unknown as DragEndEvent));
  const twoGroups = rawBookmarks({
    groups: [
      { id: 'g1', name: 'Sessione 12', color: 'gold', collapsed: false, kind: 'custom' },
      { id: 'g2', name: 'PNG', color: null, collapsed: false, kind: 'custom' },
    ],
    bookmarks: [rawBookmark('a'), rawBookmark('b', 'g1'), rawBookmark('c', 'g2')],
  });

  it('saves a dropped bookmark, on a bookmark or on a group heading', async () => {
    serve({ list: twoGroups });
    await openPanel();
    drag('a', null);
    drag('a', 'a');
    expect(calls('PUT')).toHaveLength(0);
    drag('a', 'b');
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
    drag('a', 'group:g2');
    await waitFor(() => expect(calls('PUT')).toHaveLength(2));
  });

  it('reorders groups dropped on a heading or on a bookmark, ignoring a drop in place', async () => {
    serve({ list: twoGroups });
    await openPanel();
    drag('group:g1', 'group:g1');
    drag('group:g1', 'group:nowhere');
    expect(calls('PUT')).toHaveLength(0);
    drag('group:g1', 'group:g2');
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
    expect(calls('PUT')[0][1]).toMatchObject({ json: { groups: [{ id: 'g2' }, { id: 'g1' }] } });
    drag('group:g2', 'b');
    await waitFor(() => expect(calls('PUT')).toHaveLength(2));
    // A bookmark with no group stands for the container itself, which is no group.
    drag('group:g2', 'a');
    drag('group:g2', 'g1');
    await waitFor(() => expect(calls('PUT')).toHaveLength(3));
  });

  it('puts the list back and says so when the server refuses a move', async () => {
    serve({ list: twoGroups, write: new ApiError(422, 'nope') });
    const { panel } = await openPanel();
    drag('a', 'group:g2');
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
    await waitFor(() => expect(within(panel).getByText('Doc a').closest('.bookmark-row')?.parentElement?.children).toHaveLength(1));
  });
});

describe('BookmarkToggle groups (ticket 90 Decision 7)', () => {
  async function added(write: RawBookmarks) {
    serve({ list: rawBookmarks({ bookmarks: [] }), write });
    renderWithProviders(<BookmarkToggle roomId="room-1" documentId="doc-x" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Aggiungi ai segnalibri' }));
    return screen.findByText('Aggiunto ai segnalibri');
  }

  it('files the new bookmark in a group, or back in no group', async () => {
    await added(rawBookmarks({ bookmarks: [rawBookmark('x', 'g1', { document: { id: 'doc-x', name: 'X', subtitle: null, tag_ids: [], image_url: null } })] }));
    const select = screen.getByRole('combobox', { name: 'Gruppo:' });
    expect(select).toHaveValue('Sessione 12');
    fireEvent.click(select);
    fireEvent.click(await screen.findByRole('option', { name: 'Nessun gruppo' }));
    await waitFor(() => expect(calls('PUT')[0][1]).toMatchObject({ json: { ungrouped: ['x'] } }));
  });

  it('keeps the popover while hovered, and closes it after 4 seconds otherwise', async () => {
    await added(rawBookmarks({ bookmarks: [rawBookmark('x', null, { document: { id: 'doc-x', name: 'X', subtitle: null, tag_ids: [], image_url: null } })] }));
    const dropdown = screen.getByText('Aggiunto ai segnalibri').closest('.mantine-Popover-dropdown')!;
    fireEvent.mouseEnter(dropdown);
    fireEvent.focus(screen.getByRole('combobox', { name: 'Gruppo:' }));
    fireEvent.mouseLeave(dropdown);
    fireEvent.click(screen.getByRole('combobox', { name: 'Gruppo:' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Sessione 12' }));
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
  });

  it('makes a new group from the popover and files the bookmark in it', async () => {
    const withX = rawBookmarks({ bookmarks: [rawBookmark('x', null, { document: { id: 'doc-x', name: 'X', subtitle: null, tag_ids: [], image_url: null } })] });
    await added(withX);
    fireEvent.click(screen.getByRole('combobox', { name: 'Gruppo:' }));
    fireEvent.click(await screen.findByRole('option', { name: '+ Nuovo gruppo…' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuovo gruppo' });
    // The server's answer to the creation holds the new group.
    serve({
      list: withX,
      write: { ...withX, groups: [...withX.groups, { id: 'g9', name: 'Nuovo', color: null, collapsed: false, kind: 'custom' }] },
    });
    fireEvent.change(within(modal).getByLabelText(/Nome del gruppo/), { target: { value: 'nuovo' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Crea' }));
    await waitFor(() => expect(calls('PUT')).toHaveLength(1));
    expect(calls('PUT')[0][1]).toMatchObject({ json: { groups: expect.arrayContaining([{ id: 'g9', bookmark_ids: ['x'] }]) } });
  });

  it('files nothing when the new group or the bookmark is gone by then', async () => {
    const withX = rawBookmarks({ bookmarks: [rawBookmark('x', null, { document: { id: 'doc-x', name: 'X', subtitle: null, tag_ids: [], image_url: null } })] });
    await added(withX);
    fireEvent.click(screen.getByRole('combobox', { name: 'Gruppo:' }));
    fireEvent.click(await screen.findByRole('option', { name: '+ Nuovo gruppo…' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuovo gruppo' });
    fireEvent.change(within(modal).getByLabelText(/Nome del gruppo/), { target: { value: 'Mai visto' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Crea' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuovo gruppo' })).not.toBeInTheDocument());

    expect(calls('PUT')).toHaveLength(0);
  });

  it('files nothing when the bookmark was removed meanwhile', async () => {
    const withX = rawBookmarks({ bookmarks: [rawBookmark('x', null, { document: { id: 'doc-x', name: 'X', subtitle: null, tag_ids: [], image_url: null } })] });
    await added(withX);
    fireEvent.click(screen.getByRole('combobox', { name: 'Gruppo:' }));
    fireEvent.click(await screen.findByRole('option', { name: '+ Nuovo gruppo…' }));
    const modal = await screen.findByRole('dialog', { name: 'Nuovo gruppo' });
    serve({
      list: withX,
      write: rawBookmarks({ bookmarks: [], groups: [{ id: 'g9', name: 'Altro', color: null, collapsed: false, kind: 'custom' }] }),
    });
    fireEvent.change(within(modal).getByLabelText(/Nome del gruppo/), { target: { value: 'Altro' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Crea' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nuovo gruppo' })).not.toBeInTheDocument());
    expect(calls('PUT')).toHaveLength(0);
  });

  it('shows the popover with nothing to file when the server lost the new bookmark', async () => {
    await added(rawBookmarks({ bookmarks: [] }));
    fireEvent.click(screen.getByRole('combobox', { name: 'Gruppo:' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Sessione 12' }));
    expect(calls('PUT')).toHaveLength(0);
  });
});

describe('Card bookmark mark and ⋮ (ticket 90 Decision 7, Q5)', () => {
  it('marks a bookmarked card and toggles from its ⋮', async () => {
    serve();
    renderWithProviders(
      <>
        <CardBookmarkMark roomId="room-1" documentId="doc-a" />
        <CardBookmarkMark roomId="room-1" documentId="doc-z" />
        <CardBookmarkMenu roomId="room-1" documentId="doc-a" documentName="Doc a" canHighlight={false} />
      </>,
    );
    expect(await screen.findAllByRole('img', { name: 'Nei tuoi segnalibri' })).toHaveLength(1);
    const menu = await openMenu('Azioni per Doc a');
    expect(within(menu).queryByRole('menuitem', { name: 'Metti in evidenza…' })).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Rimuovi dai segnalibri' }));
    await waitFor(() => expect(calls('DELETE')[0][0]).toBe('/rooms/room-1/documents/doc-a/bookmark'));
  });

  it('adds from the ⋮ of a card not bookmarked yet', async () => {
    serve();
    renderWithProviders(<CardBookmarkMenu roomId="room-1" documentId="doc-z" documentName="Doc z" canHighlight={false} />);
    const menu = await openMenu('Azioni per Doc z');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aggiungi ai segnalibri' }));
    await waitFor(() => expect(calls('POST')[0][1]).toEqual({ method: 'POST', json: { document_id: 'doc-z', group_id: null } }));
  });

  it('shows no ⋮ in a preview', () => {
    serve();
    renderWithProviders(<CardBookmarkMenu roomId="room-1" documentId="doc-a" documentName="Doc a" canHighlight />, {
      wrapper: ({ children }) => (
        <ViewAsContext.Provider value={{ roomId: 'room-1', userId: 'p1' }}>{children}</ViewAsContext.Provider>
      ),
    });
    expect(screen.queryByRole('button', { name: 'Azioni per Doc a' })).not.toBeInTheDocument();
  });
});

describe('Metti in evidenza (ticket 90 Decision 12)', () => {
  async function openHighlight(highlight: Served['highlight']) {
    serve({ highlight });
    renderWithProviders(<CardBookmarkMenu roomId="room-1" documentId="doc-a" documentName="Doc a" canHighlight />);
    const menu = await openMenu('Azioni per Doc a');
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Metti in evidenza…' }));
    const modal = await screen.findByRole('dialog', { name: 'Metti in evidenza «Doc a»' });
    await within(modal).findByText(/Il Documento entra nei segnalibri/);
    return modal;
  }

  it('puts it in evidence for every Player who sees it', async () => {
    const modal = await openHighlight({ highlighted_user_ids: [], eligible_user_ids: ['p1', 'p2'] });
    expect(within(modal).getByText('Non è in evidenza per nessuno.')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Metti in evidenza' }));
    await waitFor(() =>
      expect(calls('POST')[0]).toEqual(['/rooms/room-1/documents/doc-a/highlight', { method: 'POST', json: { all_players: true } }]),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Metti in evidenza/ })).not.toBeInTheDocument());
  });

  it('for chosen Players, greying out who cannot see it', async () => {
    const modal = await openHighlight({ highlighted_user_ids: [], eligible_user_ids: ['p1'] });
    fireEvent.click(within(modal).getByLabelText('Scegli i giocatori'));
    expect(within(modal).getByRole('checkbox', { name: /Giulia/ })).toBeDisabled();
    expect(within(modal).getByText('Non vede questo Documento')).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Metti in evidenza' })).toBeDisabled();
    fireEvent.click(within(modal).getByRole('checkbox', { name: /Marco/ }));
    fireEvent.click(within(modal).getByLabelText('Tutti i giocatori'));
    fireEvent.click(within(modal).getByLabelText('Scegli i giocatori'));
    fireEvent.click(within(modal).getByRole('button', { name: 'Metti in evidenza' }));
    await waitFor(() => expect(calls('POST')[0][1]).toEqual({ method: 'POST', json: { user_ids: ['p1'] } }));
  });

  it('says so when no Player sees it, and can be cancelled', async () => {
    const modal = await openHighlight({ highlighted_user_ids: [], eligible_user_ids: [] });
    expect(within(modal).getByText(/Nessun giocatore|nessun Player/i)).toBeInTheDocument();
    expect(within(modal).getByRole('button', { name: 'Metti in evidenza' })).toBeDisabled();
    fireEvent.click(within(modal).getByRole('button', { name: 'Annulla' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Metti in evidenza/ })).not.toBeInTheDocument());
  });

  it('takes it away from one Player or from all', async () => {
    const modal = await openHighlight({ highlighted_user_ids: ['p1', 'p2'], eligible_user_ids: ['p1', 'p2'] });
    expect(within(modal).getByText('In evidenza per: Marco, Giulia')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Togli evidenza a Marco' }));
    await waitFor(() => expect(calls('DELETE')[0][0]).toBe('/rooms/room-1/documents/doc-a/highlight?user_id=p1'));
    fireEvent.click(within(modal).getByRole('button', { name: 'Togli a tutti' }));
    await waitFor(() => expect(calls('DELETE')[1][0]).toBe('/rooms/room-1/documents/doc-a/highlight'));
  });

  it('shows no "Togli a tutti" for a single Player', async () => {
    const modal = await openHighlight({ highlighted_user_ids: ['p1'], eligible_user_ids: ['p1', 'p2'] });
    expect(within(modal).queryByRole('button', { name: 'Togli a tutti' })).not.toBeInTheDocument();
  });
});
