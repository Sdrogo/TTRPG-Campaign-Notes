import { useTranslation } from 'react-i18next';
import { FullPageLoader, FullPageMessage } from '../components/PageState';
import { useSession } from '../hooks/useSession';

/**
 * The page for an address no route knows (ticket #551): a message instead of
 * an empty screen, with a way back to My Rooms for a signed-in user and to
 * the home page for a visitor. It asks the backend nothing, so it says the
 * same whoever opens it.
 */
export function NotFoundPage() {
  const { t } = useTranslation();
  const { session, loading } = useSession();

  // The way back depends on the session: wait for it rather than swap buttons.
  if (loading) {
    return <FullPageLoader />;
  }

  return (
    <FullPageMessage
      title={t('notFound.title')}
      actionLabel={session ? t('common.backToMyRooms') : t('notFound.backHome')}
      actionTo={session ? '/rooms' : '/'}
    >
      {t('notFound.message')}
    </FullPageMessage>
  );
}
