import { MutationCache, onlineManager, QueryClient } from '@tanstack/react-query';
import { notifySentWhenOnline } from './notify';

/**
 * Mutation options for a change whose text leaves the page as it is sent (an
 * autosave, a field that closes at once): failing offline would lose it, so it
 * waits for the connection, and the user is told. Changes with the same
 * `scope` are sent one at a time, in order, so the last one wins.
 */
export function waitForConnection(scope: string) {
  return { networkMode: 'online', meta: { saysItWaits: true }, scope: { id: scope } } as const;
}

/**
 * The app's query client. By default a change made offline is held in silence
 * until the connection comes back: here it is sent at once, so it fails and
 * its page says that the server can't be reached (ticket #535). Reads still
 * wait. The saves that wait or retry on their own set their own `networkMode`.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { mutations: { networkMode: 'always' } },
    mutationCache: new MutationCache({
      onMutate: (_variables, mutation) => {
        if (mutation.meta?.saysItWaits && !onlineManager.isOnline()) notifySentWhenOnline();
      },
    }),
  });
}
