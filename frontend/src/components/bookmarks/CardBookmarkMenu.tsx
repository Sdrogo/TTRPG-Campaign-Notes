import { useState } from 'react';
import { ActionIcon, Box, Menu } from '@mantine/core';
import { BookmarkSimpleIcon, DotsThreeVerticalIcon, StarIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useAddBookmark, useBookmarks, useRemoveDocumentBookmark } from '../../hooks/useBookmarks';
import { useMembers } from '../../hooks/useMembers';
import { useReadOnly } from '../../hooks/useViewAs';
import { HighlightModal } from './HighlightModal';

/**
 * The small filled bookmark on a bookmarked Document's card (ticket 90 Decision 7, Q5).
 * Uses the Room's cached bookmarks, so it changes as soon as the toggle does.
 */
export function CardBookmarkMark({ roomId, documentId }: { roomId: string; documentId: string }) {
  const { t } = useTranslation();
  const bookmarks = useBookmarks(roomId);
  if (!bookmarks.data?.bookmarks.some((b) => b.document.id === documentId)) return null;
  return (
    <Box
      component="span"
      role="img"
      aria-label={t('bookmarks.bookmarked')}
      title={t('bookmarks.bookmarked')}
      style={{ display: 'inline-flex', color: 'var(--accent-primary)' }}
    >
      <BookmarkSimpleIcon size={18} weight="fill" />
    </Box>
  );
}

/**
 * The card's ⋮ (Decision 7): "Aggiungi ai segnalibri" or "Rimuovi dai segnalibri", and for
 * the Master "Metti in evidenza…" (Decision 12). Sits above the card's link. Nothing while
 * the Master views the Room as someone else (read only).
 */
export function CardBookmarkMenu({
  roomId,
  documentId,
  documentName,
  canHighlight,
}: {
  roomId: string;
  documentId: string;
  documentName: string;
  canHighlight: boolean;
}) {
  const { t } = useTranslation();
  const readOnly = useReadOnly();
  const bookmarks = useBookmarks(roomId, !readOnly);
  const add = useAddBookmark(roomId);
  const remove = useRemoveDocumentBookmark(roomId);
  const [highlighting, setHighlighting] = useState(false);
  const members = useMembers(roomId, highlighting);
  if (readOnly || !bookmarks.data) return null;
  const on = bookmarks.data.bookmarks.some((b) => b.document.id === documentId);
  return (
    <>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="md"
            aria-label={t('bookmarks.cardActions', { name: documentName })}
            style={{ position: 'relative', zIndex: 2 }}
          >
            <DotsThreeVerticalIcon size={20} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item
            leftSection={<BookmarkSimpleIcon size={16} weight={on ? 'fill' : 'regular'} />}
            onClick={() => (on ? remove.mutate(documentId) : add.mutate({ documentId }))}
          >
            {on ? t('bookmarks.removeToggle') : t('bookmarks.add')}
          </Menu.Item>
          {canHighlight && (
            <Menu.Item leftSection={<StarIcon size={16} />} onClick={() => setHighlighting(true)}>
              {t('bookmarks.highlight.action')}
            </Menu.Item>
          )}
        </Menu.Dropdown>
      </Menu>
      {highlighting && (
        <HighlightModal
          roomId={roomId}
          documentId={documentId}
          documentName={documentName}
          members={members.data ?? []}
          onClose={() => setHighlighting(false)}
        />
      )}
    </>
  );
}
