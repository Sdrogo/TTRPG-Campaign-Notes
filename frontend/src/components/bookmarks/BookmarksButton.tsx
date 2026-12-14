import { useState } from 'react';
import { Badge, Box, Button, Indicator } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { BookmarkSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useBookmarks } from '../../hooks/useBookmarks';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { BookmarksDrawer } from './BookmarksDrawer';

/**
 * The "Segnalibri" button of the Room's top bar, beside "Cerca" (ticket 90 Decision 3,
 * variant A): a button with the count from `md`, an icon below. A dot shows while a
 * Document the Master put in evidence is still "Nuovo" (Decision 12). `Alt+B` opens the
 * panel from anywhere in the Room (not `Ctrl+B`, which is bold in the editor).
 */
export function BookmarksButton({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const bookmarks = useBookmarks(roomId);
  const count = bookmarks.data?.bookmarks.length ?? 0;
  const fresh = bookmarks.data?.bookmarks.some((b) => b.isNew) ?? false;
  const open = () => setOpened(true);
  useHotkeys([['alt+B', open]], []);
  const label = fresh ? t('bookmarks.openWithNew') : t('bookmarks.open');

  return (
    <>
      <Indicator disabled={!fresh} color="accent" size={9} offset={4} visibleFrom="md">
        <Button
          visibleFrom="md"
          data-tour="bookmarks"
          variant="default"
          size="sm"
          onClick={open}
          leftSection={<BookmarkSimpleIcon size={18} />}
          rightSection={
            count > 0 ? (
              <Badge size="sm" variant="light" color="accent" aria-label={t('bookmarks.countLabel', { count })}>
                {count}
              </Badge>
            ) : undefined
          }
          aria-keyshortcuts="Alt+B"
          aria-label={fresh ? label : undefined}
        >
          {t('bookmarks.open')}
        </Button>
      </Indicator>
      <Box hiddenFrom="md" pos="relative">
        <Indicator disabled={!fresh} color="accent" size={8} offset={6}>
          <LabeledActionIcon
            data-tour="bookmarks"
            variant="subtle"
            color="gray"
            size="lg"
            onClick={open}
            aria-label={label}
            aria-keyshortcuts="Alt+B"
          >
            <BookmarkSimpleIcon size={24} />
          </LabeledActionIcon>
        </Indicator>
      </Box>
      <BookmarksDrawer roomId={roomId} opened={opened} onClose={() => setOpened(false)} />
    </>
  );
}
