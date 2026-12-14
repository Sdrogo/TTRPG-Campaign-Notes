import { useState } from 'react';
import { useHotkeys } from '@mantine/hooks';
import { BookmarksSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { bookmarksShortcutLabel } from '../../lib/search';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { BookmarksPanel } from './BookmarksPanel';

/**
 * The top bar's bookmarks button (ticket #450, the design's placement A),
 * next to Search on every Room page: it opens the member's quick access list
 * from the right (AC2); its icon is filled and in the accent while the list is open.
 * `Ctrl B` (`⌘ B` on macOS) opens or closes it too, but not while a text
 * field or an editor has focus, where it is the Markdown editor's bold.
 */
export function BookmarksButton({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  // The default ignored tags (inputs, text areas, selects) and content
  // editables keep their own Ctrl B.
  useHotkeys([['mod+B', () => setOpened((open) => !open)]]);
  const label = t('bookmarks.openWithShortcut', { shortcut: bookmarksShortcutLabel() });

  return (
    <>
      <LabeledActionIcon
        data-tour="bookmarks"
        variant="subtle"
        color="gray"
        size="lg"
        onClick={() => setOpened((open) => !open)}
        aria-label={label}
        aria-expanded={opened}
        aria-keyshortcuts="Control+B Meta+B"
      >
        <BookmarksSimpleIcon
          size={24}
          weight={opened ? 'fill' : 'regular'}
          color={opened ? 'var(--accent-primary)' : undefined}
        />
      </LabeledActionIcon>
      <BookmarksPanel roomId={roomId} opened={opened} onClose={() => setOpened(false)} />
    </>
  );
}
