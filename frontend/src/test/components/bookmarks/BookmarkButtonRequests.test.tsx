import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../../lib/apiClient';
import { readRoomEvents, type RoomEvent } from '../../../lib/roomEvents';
import { BookmarkButton } from '../../../components/bookmarks/BookmarkButton';
import { renderWithProviders } from '../../utils';

// Ticket #470: the real Room stream hook, over a fake stream, so every button
// registers its listener as it does in the app.
vi.mock('../../../lib/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/apiClient')>()),
  apiFetch: vi.fn(),
}));
vi.mock('../../../lib/roomEvents', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/roomEvents')>()),
  readRoomEvents: vi.fn(),
}));

const fetchMock = vi.mocked(apiFetch);
const streamMock = vi.mocked(readRoomEvents);
const CARDS = 50;

let emit: (event: RoomEvent) => void;
let answers: (() => void)[];

beforeEach(() => {
  answers = [];
  fetchMock.mockReset();
  // Each read waits until the test answers it, so a read can be "running".
  fetchMock.mockImplementation(
    () => new Promise((resolve) => answers.push(() => resolve({ groups: [], bookmarks: [] }))),
  );
  streamMock.mockReset();
  streamMock.mockImplementation((_roomId, _signal, onOpen, onEvent) => {
    emit = onEvent;
    onOpen();
    return new Promise(() => {});
  });
});

const reads = () => fetchMock.mock.calls.filter(([path]) => path === '/rooms/room-1/bookmarks').length;

async function answerAll() {
  await act(async () => {
    answers.splice(0).forEach((answer) => answer());
  });
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

async function renderCards() {
  const view = renderWithProviders(
    <>
      {Array.from({ length: CARDS }, (_, index) => (
        <BookmarkButton key={index} roomId="room-1" documentId={`doc-${index}`} size="xs" />
      ))}
    </>,
  );
  await answerAll();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Aggiungi ai segnalibri' })[0]).toBeEnabled());
  return view;
}

const event = (topic: RoomEvent['topic']) => act(() => emit({ topic, kind: 'changed', id: null, revision: null }));

describe('BookmarkButton requests (#470)', () => {
  // AC1: one read for the whole page.
  it('reads the list once for many buttons', async () => {
    await renderCards();
    expect(reads()).toBe(1);
  });

  // AC2: a single event with no read running makes one read, whatever the number of buttons.
  it('reads the list once for one event', async () => {
    await renderCards();
    fetchMock.mockClear();

    event('clock');
    expect(reads()).toBe(0);
    event('document');
    expect(reads()).toBe(1);
    await answerAll();
    expect(reads()).toBe(1);
  });

  // AC2: events during a running read add exactly one read after it settles
  // (that read may predate the change), not one per event, none cancelled.
  it('reads once more after a running read when events came in meanwhile', async () => {
    const { queryClient } = await renderCards();
    fetchMock.mockClear();

    event('bookmarks');
    expect(reads()).toBe(1);
    event('document');
    event('bookmarks');
    event('document');
    // Another query changing doesn't end the wait.
    act(() => queryClient.setQueryData(['rooms', 'room-1', 'tags'], []));
    expect(reads()).toBe(1);
    await answerAll();
    expect(reads()).toBe(2);
    await answerAll();
    expect(reads()).toBe(2);

    // A new burst during the follow-up read waits for it the same way.
    event('bookmarks');
    expect(reads()).toBe(3);
    event('bookmarks');
    await answerAll();
    expect(reads()).toBe(4);
    await answerAll();
    expect(reads()).toBe(4);
  });

  // No extra read when nothing came in while the read ran.
  it('reads no more when nothing came in during the read', async () => {
    await renderCards();
    fetchMock.mockClear();

    event('bookmarks');
    await answerAll();
    expect(reads()).toBe(1);
    event('clock');
    await answerAll();
    expect(reads()).toBe(1);
  });

  // AC2: a reopen of the stream reads once too.
  it('reads the list once when the stream opens again', async () => {
    await renderCards();
    fetchMock.mockClear();

    act(() => setVisibility('hidden'));
    act(() => setVisibility('visible'));
    expect(streamMock).toHaveBeenCalledTimes(2);
    expect(reads()).toBe(1);
    await answerAll();
  });

  // The listener that acts leaves with its button: the others carry on.
  it('still reads once after the first button is gone', async () => {
    const view = await renderCards();
    view.rerender(
      <>
        {Array.from({ length: 3 }, (_, index) => (
          <BookmarkButton key={index + 10} roomId="room-1" documentId={`doc-${index + 10}`} size="xs" />
        ))}
      </>,
    );
    await answerAll();
    fetchMock.mockClear();
    event('bookmarks');
    expect(reads()).toBe(1);
    await answerAll();
  });
});
