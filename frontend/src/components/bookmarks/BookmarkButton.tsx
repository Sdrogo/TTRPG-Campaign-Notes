import { BookmarkSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useAddBookmark, useBookmarkEvents, useBookmarks, useRemoveBookmark } from '../../hooks/useBookmarks';
import { pointsTo, targetOf } from '../../lib/bookmarks';
import { notifyError } from '../../lib/notify';
import type { BookmarkTargetProps } from '../../types/bookmark';
import { LabeledActionIcon } from '../LabeledActionIcon';

type BookmarkButtonProps = BookmarkTargetProps & {
  roomId: string;
  /** `xs` on a list card, `lg` beside the Document's name, `md` beside a map's. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
};

/**
 * Adds the Document, or the map (`mapId`, ticket #467), to the member's bookmarks or takes it out (ticket #450,
 * AC1): filled and in the accent while it is bookmarked, a spotlighted one
 * included. It reads the member's list, so a change made elsewhere (another
 * tab, a spotlight) shows here too. Hidden while the Master previews the
 * Room as a member (spec 22b): the caller leaves it out then.
 */
export function BookmarkButton({ roomId, size = 'lg', ...props }: BookmarkButtonProps) {
  const { t } = useTranslation();
  const bookmarks = useBookmarks(roomId, true);
  useBookmarkEvents(roomId);
  const add = useAddBookmark(roomId);
  const remove = useRemoveBookmark(roomId);
  const target = targetOf(props);
  const bookmark = bookmarks.data?.bookmarks.find((candidate) => pointsTo(candidate, target));
  const on = Boolean(bookmark);

  return (
    <LabeledActionIcon
      variant="subtle"
      color="gray"
      size={size}
      aria-label={t(on ? 'bookmarks.remove' : 'bookmarks.add')}
      disabled={!bookmarks.isSuccess}
      loading={add.isPending || remove.isPending}
      onClick={() =>
        bookmark
          ? remove.mutate(bookmark.id, { onError: notifyError })
          : add.mutate(target, { onError: notifyError })
      }
    >
      <BookmarkSimpleIcon
        size={size === 'xs' ? 16 : 22}
        weight={on ? 'fill' : 'regular'}
        // The accent itself, as in the design (not Mantine's pale accent text).
        color={on ? 'var(--accent-primary)' : undefined}
      />
    </LabeledActionIcon>
  );
}
