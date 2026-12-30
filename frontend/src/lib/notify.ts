import { notifications } from '@mantine/notifications';
import i18n from '../i18n';

/** Shows an error toast with the error's message - an `ApiError` carries the backend's `detail`. */
export function notifyError(error: unknown) {
  notifications.show({
    color: 'red',
    message: error instanceof Error ? error.message : String(error),
  });
}

/** Shows a success toast. */
export function notifySuccess(message: string) {
  notifications.show({ color: 'var(--state-success)', message });
}

/** Says that a change made offline waits for the connection; once, however many wait. */
export function notifySentWhenOnline() {
  notifications.show({
    id: 'sent-when-online',
    color: 'var(--state-warning)',
    message: i18n.t('common.sentWhenOnline'),
  });
}
