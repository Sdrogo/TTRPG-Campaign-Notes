import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import { ApiError, apiDownload, apiFetch, apiOpenStream } from '../../lib/apiClient';
import { getSession, refreshSession } from '../../lib/auth';
import { setViewAsUser } from '../../lib/viewAs';
import { setDemoMode } from '../../lib/demo/demoMode';
import { ConnectionError } from '../../lib/requestErrors';

vi.mock('../../lib/auth', () => ({ getSession: vi.fn(), refreshSession: vi.fn() }));

function session(accessToken: string) {
  return { access_token: accessToken, user: { id: 'user-1', email: null, provider: 'google' } };
}

function signedIn(accessToken = 'jwt-token') {
  vi.mocked(getSession).mockResolvedValue(session(accessToken));
}

function signedOut() {
  vi.mocked(getSession).mockResolvedValue(null);
}

// A `Response` body can only be read once, so each call gets a fresh one -
// otherwise a test that fetches twice fails on "Body has already been read".
function respondWith(body: string, init: ResponseInit = {}) {
  const status = init.status ?? 200;
  const fetchMock = vi.fn(() =>
    // 204 is the one status the Response constructor refuses a body for.
    Promise.resolve(new Response(status === 204 ? null : body, { ...init, status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// The single argument every assertion about headers/body/URL reads.
function callInit(fetchMock: ReturnType<typeof respondWith>) {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  return { url, init, headers: init.headers as Headers };
}

beforeEach(() => {
  vi.mocked(refreshSession).mockReset();
  signedIn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiFetch', () => {
  it('prefixes the path with the configured API base URL', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms');

    expect(callInit(fetchMock).url).toBe('http://api.test/rooms');
  });

  it('parses and returns the JSON body', async () => {
    respondWith(JSON.stringify([{ id: 'room-1' }]));

    await expect(apiFetch<{ id: string }[]>('/rooms')).resolves.toEqual([{ id: 'room-1' }]);
  });

  it('always asks for JSON back', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms');

    expect(callInit(fetchMock).headers.get('Accept')).toBe('application/json');
  });
});

describe('language', () => {
  it('sends the UI language as Accept-Language', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms');

    expect(callInit(fetchMock).headers.get('Accept-Language')).toBe('it');
  });

  it('follows the language picked from the selector, not the browser', async () => {
    await setLanguage('en');
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms');

    expect(callInit(fetchMock).headers.get('Accept-Language')).toBe('en');
  });
});

// Spec 22b: while the Master previews a Room as a member.
describe('view as', () => {
  it('sends X-View-As only while a member is being previewed', async () => {
    const fetchMock = respondWith('{}');

    setViewAsUser('user-2');
    await apiFetch('/rooms/room-1/documents');
    setViewAsUser(null);
    await apiFetch('/rooms/room-1/documents');

    const [first, second] = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect((first[1].headers as Headers).get('X-View-As')).toBe('user-2');
    expect((second[1].headers as Headers).has('X-View-As')).toBe(false);
  });
});

describe('ignoreViewAs', () => {
  it('leaves X-View-As out for the Room PDF routes even while a member is previewed', async () => {
    const fetchMock = respondWith('{}');

    setViewAsUser('user-2');
    try {
      await apiFetch('/rooms/room-1/exports', { ignoreViewAs: true });
    } finally {
      setViewAsUser(null);
    }

    expect(callInit(fetchMock).headers.has('X-View-As')).toBe(false);
  });
});

describe('authorization', () => {
  it('attaches the session token as a Bearer header', async () => {
    signedIn('a-real-looking-jwt');
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms');

    expect(callInit(fetchMock).headers.get('Authorization')).toBe('Bearer a-real-looking-jwt');
  });

  // The backend answers 401; sending no header at all is the honest request.
  it('sends no Authorization header when there is no session', async () => {
    signedOut();
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms');

    expect(callInit(fetchMock).headers.has('Authorization')).toBe(false);
  });

  it('reads the session on every call, so a refreshed token is picked up', async () => {
    respondWith('{}');

    signedIn('first-token');
    await apiFetch('/rooms');
    signedIn('second-token');
    await apiFetch('/rooms');

    const fetchMock = vi.mocked(fetch);
    const second = fetchMock.mock.calls[1]?.[1]?.headers as Headers;
    expect(second.get('Authorization')).toBe('Bearer second-token');
  });

  // A token that expired on the way (a laptop waking up): renew it and try once more.
  it('retries once with a renewed token after a 401', async () => {
    signedIn('stale-token');
    vi.mocked(refreshSession).mockResolvedValue(session('fresh-token'));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiFetch('/rooms')).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((retry.headers as Headers).get('Authorization')).toBe('Bearer fresh-token');
  });

  it('gives up after the retry is refused too', async () => {
    signedIn('stale-token');
    vi.mocked(refreshSession).mockResolvedValue(null);
    const fetchMock = respondWith('{"detail":"Signed out"}', { status: 401 });

    await expect(apiFetch('/rooms')).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retry = (fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1];
    expect((retry.headers as Headers).has('Authorization')).toBe(false);
  });

  // Signed out already: nothing to renew, the 401 is the answer.
  it('does not retry a 401 sent without a session', async () => {
    signedOut();
    const fetchMock = respondWith('{}', { status: 401 });

    await expect(apiFetch('/rooms')).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refreshSession).not.toHaveBeenCalled();
  });
});

describe('request bodies', () => {
  it('serializes `json` and sets the JSON content type', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms', { method: 'POST', json: { name: 'Sala' } });

    const { init, headers } = callInit(fetchMock);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init.body).toBe('{"name":"Sala"}');
  });

  // The browser has to set multipart's Content-Type itself: it carries the
  // boundary, which we don't know here.
  it('passes FormData through without a Content-Type', async () => {
    const formData = new FormData();
    formData.append('file', new File(['bytes'], 'map.png'));
    const fetchMock = respondWith('{}');

    await apiFetch('/documents/1/images', { method: 'POST', formData });

    const { init, headers } = callInit(fetchMock);
    expect(headers.has('Content-Type')).toBe(false);
    expect(init.body).toBe(formData);
  });

  it('sends no body when neither is given', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms/1/members/2', { method: 'DELETE' });

    expect(callInit(fetchMock).init.body).toBeUndefined();
  });

  it('serializes an explicit null json body rather than skipping it', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms', { method: 'POST', json: null });

    const { init, headers } = callInit(fetchMock);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init.body).toBe('null');
  });

  it('keeps caller-supplied headers', async () => {
    const fetchMock = respondWith('{}');

    await apiFetch('/rooms', { headers: { 'X-Trace': 'abc' } });

    expect(callInit(fetchMock).headers.get('X-Trace')).toBe('abc');
  });
});

describe('error handling', () => {
  it('throws an ApiError carrying the status code', async () => {
    respondWith('{}', { status: 403 });

    await expect(apiFetch('/rooms/1')).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch('/rooms/1')).rejects.toMatchObject({ status: 403 });
  });

  // FastAPI puts the human-readable reason in `detail`; that's what the UI shows.
  it("uses FastAPI's `detail` field as the message", async () => {
    respondWith(JSON.stringify({ detail: 'Not a member of this room' }), { status: 403 });

    await expect(apiFetch('/rooms/1')).rejects.toThrow('Not a member of this room');
  });

  it('falls back to the raw body when it is not JSON', async () => {
    respondWith('Bad Request', { status: 400 });

    await expect(apiFetch('/rooms/1')).rejects.toThrow('Bad Request');
  });

  // Ticket #535.
  it.each([
    ['it', 'Qualcosa è andato storto sul server. Se stavi salvando, la modifica potrebbe non essere stata salvata.'],
    ['en', 'Something went wrong on the server. If you were saving, your change may not have been saved.'],
  ] as const)('says in %s that the server failed', async (language, message) => {
    await setLanguage(language);
    respondWith('Internal Server Error', { status: 500 });

    await expect(apiFetch('/rooms/1')).rejects.toEqual(new ApiError(500, message));
  });

  it("keeps the backend's own translated 502 message", async () => {
    respondWith(JSON.stringify({ detail: 'Archivio non disponibile' }), { status: 502 });

    await expect(apiFetch('/rooms/1')).rejects.toThrow('Archivio non disponibile');
  });

  it.each([
    ['it', 'Impossibile raggiungere il server. Controlla la connessione e riprova.'],
    ['en', "The server can't be reached. Check your connection and try again."],
  ] as const)('says in %s that the server cannot be reached', async (language, message) => {
    await setLanguage(language);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const error: unknown = await apiFetch('/rooms/1').catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ConnectionError);
    expect((error as Error).message).toBe(message);
  });

  it('says the same when the connection drops halfway through the answer', async () => {
    const response = new Response('{}');
    vi.spyOn(response, 'json').mockRejectedValue(new TypeError('network error'));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));

    await expect(apiFetch('/rooms/1')).rejects.toBeInstanceOf(ConnectionError);
  });

  it('passes on a request the app cancelled as it is', async () => {
    const cancelled = new DOMException('aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cancelled));

    await expect(apiFetch('/rooms/1')).rejects.toBe(cancelled);
  });

  it('falls back to the raw body when JSON has no `detail`', async () => {
    respondWith(JSON.stringify({ error: 'nope' }), { status: 422 });

    await expect(apiFetch('/rooms/1')).rejects.toThrow('{"error":"nope"}');
  });

  // Spec 72 Decision 6: Caddy's body cap answers before the backend can translate.
  it("names a proxy's 413 as an upload that is too large", async () => {
    await setLanguage('en');
    respondWith(JSON.stringify({ detail: null }), { status: 413 });

    await expect(apiFetch('/rooms/1/imports')).rejects.toThrow('This upload is too large.');
  });

  it("keeps the backend's own translated 413 message", async () => {
    respondWith(JSON.stringify({ detail: 'At most 10 MB' }), { status: 413 });

    await expect(apiFetch('/rooms/1/files')).rejects.toThrow('At most 10 MB');
  });

  it('does not treat a 204 as an error', async () => {
    respondWith('', { status: 204 });

    await expect(apiFetch('/rooms/1/members/2', { method: 'DELETE' })).resolves.toBeUndefined();
  });
});

describe('ApiError', () => {
  it('is a real Error subclass, so `instanceof Error` narrowing works', () => {
    const error = new ApiError(404, 'Room not found');

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Room not found');
    expect(error.status).toBe(404);
  });
});

// The Session 0 stream (spec 46_4) needs the token, so it goes through fetch.
describe('apiOpenStream', () => {
  afterEach(() => {
    setViewAsUser(null);
  });

  it('asks for an event stream with the token and never as another member', async () => {
    setViewAsUser('user-2');
    const fetchMock = respondWith(': open\n\n');
    const signal = new AbortController().signal;

    const response = await apiOpenStream('/rooms/room-1/session-zero/events', signal);

    const { url, init, headers } = callInit(fetchMock);
    expect(url).toBe('http://api.test/rooms/room-1/session-zero/events');
    expect(init.signal).toBe(signal);
    expect(headers.get('Accept')).toBe('text/event-stream');
    expect(headers.get('Authorization')).toBe('Bearer jwt-token');
    expect(headers.has('X-View-As')).toBe(false);
    expect(await response.text()).toBe(': open\n\n');
  });

  it('throws ApiError when the stream is refused', async () => {
    respondWith('Not a member', { status: 403 });
    await expect(apiOpenStream('/rooms/room-1/session-zero/events', new AbortController().signal)).rejects.toEqual(
      new ApiError(403, 'Not a member'),
    );
  });
});

// The Room export (spec 23) downloads a file through the same request path.
describe('apiDownload', () => {
  it('returns the bytes, accepting any type, with the same auth and language', async () => {
    const fetchMock = respondWith('# La Cripta');

    const blob = await apiDownload('/rooms/room-1/export?format=md');

    expect(await blob.text()).toBe('# La Cripta');
    const { url, headers } = callInit(fetchMock);
    expect(url).toBe('http://api.test/rooms/room-1/export?format=md');
    expect(headers.get('Accept')).toBe('*/*');
    expect(headers.get('Authorization')).toBe('Bearer jwt-token');
    expect(headers.get('Accept-Language')).toBe('it');
  });

  it('exports as the member being previewed (spec 22b)', async () => {
    const fetchMock = respondWith('{}');

    setViewAsUser('user-2');
    await apiDownload('/rooms/room-1/export');
    setViewAsUser(null);

    expect(callInit(fetchMock).headers.get('X-View-As')).toBe('user-2');
  });

  it('throws the backend message on a non-2xx, like apiFetch', async () => {
    respondWith(JSON.stringify({ detail: 'Not a member' }), { status: 403 });

    await expect(apiDownload('/rooms/room-1/export')).rejects.toMatchObject({
      status: 403,
      message: 'Not a member',
    });
  });
});

describe('while the Demo is on', () => {
  beforeEach(() => setDemoMode(true));
  afterEach(() => setDemoMode(false));

  it('answers from the in-browser demo backend, with nothing sent over the network', async () => {
    const fetchMock = respondWith('{}');

    await expect(apiFetch('/rooms/demo')).resolves.toMatchObject({ id: 'demo' });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers as the member being previewed unless told to ignore it', async () => {
    setViewAsUser('d3e0c0de-0000-4000-8000-000000000002');
    try {
      await expect(apiFetch('/rooms/demo/characters/mine')).resolves.toHaveLength(1);
      // The Master (not previewing) may write as every Document (D-24).
      await expect(apiFetch('/rooms/demo/characters/mine', { ignoreViewAs: true })).resolves.not.toHaveLength(1);
    } finally {
      setViewAsUser(null);
    }
  });

  it('turns a refused write into an ApiError with the read-only notice', async () => {
    await expect(apiFetch('/rooms', { method: 'POST', json: { name: 'x' } })).rejects.toMatchObject({
      status: 403,
      message: 'La demo è in sola lettura: accedi per creare la tua Stanza.',
    });
  });
});
