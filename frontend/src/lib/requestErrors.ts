import i18n from '../i18n';

/** The server never answered, or the connection dropped halfway: nobody knows whether it did what was asked. */
export class ConnectionError extends Error {
  constructor() {
    super(i18n.t('common.serverUnreachable'));
  }
}

/**
 * Waits for a step of a request (`fetch`, or reading its body) and turns the
 * browser's own untranslated network error into a `ConnectionError`. A request
 * the app cancelled rejects with an `AbortError` and is passed on as it is.
 */
export async function reached<T>(step: Promise<T>): Promise<T> {
  try {
    return await step;
  } catch (error) {
    // `fetch` rejects with a TypeError ("Failed to fetch") for any network failure.
    throw error instanceof TypeError ? new ConnectionError() : error;
  }
}

/** What to show for a 5xx that brings no translated text of its own. */
export function serverErrorMessage(): string {
  return i18n.t('common.serverError');
}
