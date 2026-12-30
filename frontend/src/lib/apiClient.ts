import i18n, { currentLanguage } from '../i18n';
import { getSession, refreshSession } from './auth';
import { VIEW_AS_HEADER, viewAsUser } from './viewAs';
import { isDemoMode } from './demo/demoMode';
import { reached, serverErrorMessage } from './requestErrors';

/**
 * A non-2xx response from the backend. `message` is its `detail` when the body
 * is FastAPI's JSON error, else the raw body.
 */
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ApiFetchInit extends Omit<RequestInit, 'body'> {
  json?: unknown;
  // Multipart upload; the browser sets its own Content-Type with the boundary.
  formData?: FormData;
  // Leaves out `X-View-As` while the Master previews a member (spec 22b). For
  // the Room PDF's own job routes (spec 23b): a write refuses that header, and a
  // read with it would answer as the member, whose jobs the Master doesn't own.
  ignoreViewAs?: boolean;
}

/** Sends the request over the network, with the headers `request` describes. */
async function send(path: string, init: ApiFetchInit, retried = false): Promise<Response> {
  const { json, formData, ignoreViewAs, ...rest } = init;
  const session = retried ? await refreshSession() : await getSession();

  const headers = new Headers(rest.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  headers.set('Accept-Language', currentLanguage());
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  const viewAs = ignoreViewAs ? null : viewAsUser();
  if (viewAs) {
    headers.set(VIEW_AS_HEADER, viewAs);
  }
  if (session) {
    headers.set('Authorization', `Bearer ${session.access_token}`);
  }

  const response = await reached(
    fetch(`${import.meta.env.VITE_API_BASE_URL}${path}`, {
      ...rest,
      headers,
      body: json !== undefined ? JSON.stringify(json) : formData,
    }),
  );
  // The token expired on the way (a laptop waking up, a tab left open): ask
  // for a fresh one and try once more.
  if (response.status === 401 && session && !retried) {
    return send(path, init, true);
  }
  return response;
}

/**
 * Sends a request to the backend at `VITE_API_BASE_URL` with the current
 * access token (`lib/auth`) and returns the response once it is known to be 2xx;
 * throws `ApiError` otherwise, or `ConnectionError` when no answer came.
 *
 * Sends the UI's current language as `Accept-Language`, so the backend's
 * error text matches the flag selector rather than the browser's locale.
 * While the Master previews a Room as a member (spec 22b), sends
 * `X-View-As` too, unless `ignoreViewAs` is set.
 *
 * While the Demo is on (spec 45_2), the in-browser demo backend answers
 * instead, and nothing goes over the network.
 */
async function request(path: string, init: ApiFetchInit): Promise<Response> {
  const response = isDemoMode()
    ? (await import('./demo/demoBackend')).demoFetch(
        path,
        init.method ?? 'GET',
        init.ignoreViewAs ? null : viewAsUser(),
      )
    : await send(path, init);

  if (!response.ok) {
    const body = await reached(response.text());
    let message = body;
    try {
      const parsed = JSON.parse(body) as { detail?: string };
      if (parsed.detail) {
        message = parsed.detail;
      }
    } catch {
      // Not JSON (e.g. a plain-text 500) - fall back to the raw body.
    }
    // Spec 72 Decision 6: the proxy's body cap answers 413 with no translated
    // `detail` (the backend never saw the request).
    if (response.status === 413 && message === body) {
      message = i18n.t('common.requestTooLarge');
    }
    // Ticket #535: an unhandled error, whose body is generic and in English.
    if (response.status >= 500 && message === body) {
      message = serverErrorMessage();
    }
    throw new ApiError(response.status, message);
  }
  return response;
}

/**
 * Calls the backend and reads the JSON answer. Pass `json` for a JSON body or
 * `formData` for an upload. Throws `ApiError` on any non-2xx; a 204 resolves
 * to `undefined`.
 */
export async function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const response = await request(path, init);
  if (response.status === 204) {
    return undefined as T;
  }
  return (await reached(response.json())) as T;
}

/**
 * Opens a Server-Sent Events stream (spec 46_4) and returns the response once
 * it is known to be 2xx, its body still to be read; throws `ApiError`
 * otherwise. `fetch`, not `EventSource`, because the stream needs the
 * `Authorization` header. A stream is always the caller's own, so no
 * `X-View-As`. Never called in the Demo, which has no backend to stream from.
 */
export async function apiOpenStream(path: string, signal: AbortSignal): Promise<Response> {
  const response = await send(path, {
    headers: { Accept: 'text/event-stream' },
    ignoreViewAs: true,
    signal,
  });
  if (!response.ok) {
    throw new ApiError(response.status, await response.text());
  }
  return response;
}

/**
 * Calls the backend for a file (the Room export, spec 23) and returns its
 * bytes. Same headers and errors as `apiFetch`, so a preview as a member
 * (spec 22b) downloads what that member sees.
 */
export async function apiDownload(path: string): Promise<Blob> {
  const response = await request(path, { headers: { Accept: '*/*' } });
  return reached(response.blob());
}
