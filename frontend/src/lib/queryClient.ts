import { QueryClient } from '@tanstack/react-query';

/**
 * The app's query client. By default a change made offline is held in silence
 * until the connection comes back: here it is sent at once, so it fails and
 * its page says that the server can't be reached (ticket #535). Reads still
 * wait. The saves that wait or retry on their own set their own `networkMode`.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { mutations: { networkMode: 'always' } } });
}
