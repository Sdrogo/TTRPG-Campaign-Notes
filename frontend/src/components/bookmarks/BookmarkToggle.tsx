import { useEffect, useRef, useState } from 'react';
import { Group, Popover, Select, Text } from '@mantine/core';
import { BookmarkSimpleIcon, CheckIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import {
  useAddBookmark,
  useBookmarks,
  useRemoveDocumentBookmark,
  useSaveBookmarkLayout,
} from '../../hooks/useBookmarks';
import { useReadOnly } from '../../hooks/useViewAs';
import { isMasterGroup, moveToGroup } from '../../lib/bookmarks';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { BookmarkGroupModal } from './BookmarkGroupModals';
import type { Bookmarks } from '../../types/bookmark';

/** How long the "Aggiunto ai segnalibri" popover stays without being touched (Decision 7). */
export const ADDED_POPOVER_MS = 4_000;

const NO_GROUP = '';
const NEW_GROUP = '__new__';

/**
 * The bookmark toggle in a Document's heading, on its page and in the split pane (ticket 90
 * Decision 7): filled in the accent color when bookmarked. Adding shows for 4 seconds a small
 * popover to file the new bookmark in a group at once; ignored, it stays ungrouped, at the
 * end. Hidden while the Master views the Room as someone else (read only, Decision 9).
 */
export function BookmarkToggle({ roomId, documentId }: { roomId: string; documentId: string }) {
  const { t } = useTranslation();
  const readOnly = useReadOnly();
  const bookmarks = useBookmarks(roomId, !readOnly);
  const add = useAddBookmark(roomId);
  const remove = useRemoveDocumentBookmark(roomId);
  const [popover, setPopover] = useState(false);
  const [creating, setCreating] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (readOnly || !bookmarks.data) return null;
  const list = bookmarks.data;
  const on = list.bookmarks.some((b) => b.document.id === documentId);
  const label = on ? t('bookmarks.removeToggle') : t('bookmarks.add');

  const startTimer = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPopover(false), ADDED_POPOVER_MS);
  };
  const toggle = () => {
    if (on) {
      setPopover(false);
      remove.mutate(documentId);
      return;
    }
    add.mutate(
      { documentId },
      {
        onSuccess: () => {
          setPopover(true);
          startTimer();
        },
      },
    );
  };

  return (
    <>
      <Popover opened={popover} onChange={setPopover} position="bottom-start" withArrow shadow="md" trapFocus={false}>
        <Popover.Target>
          <LabeledActionIcon
            variant={on ? 'light' : 'default'}
            color={on ? 'accent' : 'gray'}
            size="lg"
            aria-label={label}
            aria-pressed={on}
            loading={add.isPending}
            onClick={toggle}
          >
            <BookmarkSimpleIcon size={20} weight={on ? 'fill' : 'regular'} color={on ? 'var(--accent-primary)' : undefined} />
          </LabeledActionIcon>
        </Popover.Target>
        <Popover.Dropdown
          onMouseEnter={() => window.clearTimeout(timer.current)}
          onMouseLeave={startTimer}
          onFocusCapture={() => window.clearTimeout(timer.current)}
        >
          <AddedPopover
            roomId={roomId}
            documentId={documentId}
            list={list}
            onNewGroup={() => {
              window.clearTimeout(timer.current);
              setPopover(false);
              setCreating(true);
            }}
            onDone={() => setPopover(false)}
          />
        </Popover.Dropdown>
      </Popover>
      <FileIntoNewGroup
        roomId={roomId}
        documentId={documentId}
        opened={creating}
        onClose={() => setCreating(false)}
      />
    </>
  );
}

/** "Aggiunto ai segnalibri · Gruppo: [Nessun gruppo ▾]" (Decision 7). */
function AddedPopover({
  roomId,
  documentId,
  list,
  onNewGroup,
  onDone,
}: {
  roomId: string;
  documentId: string;
  list: Bookmarks;
  onNewGroup: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const saveLayout = useSaveBookmarkLayout(roomId);
  const bookmark = list.bookmarks.find((b) => b.document.id === documentId);
  const options = [
    { value: NO_GROUP, label: t('bookmarks.noGroup') },
    ...list.groups.filter((g) => !isMasterGroup(g)).map((g) => ({ value: g.id, label: g.name })),
    { value: NEW_GROUP, label: t('bookmarks.newGroupEllipsis') },
  ];
  return (
    <Group gap="sm" wrap="nowrap">
      <Group gap={4} wrap="nowrap">
        <CheckIcon size={16} />
        <Text size="sm">{t('bookmarks.added')}</Text>
      </Group>
      <Select
        size="xs"
        w={180}
        label={t('bookmarks.groupLabel')}
        styles={{ root: { display: 'flex', alignItems: 'center', gap: 6 }, label: { marginBottom: 0 } }}
        data={options}
        value={bookmark?.groupId ?? NO_GROUP}
        allowDeselect={false}
        comboboxProps={{ withinPortal: false }}
        onChange={(value) => {
          // Never null: `allowDeselect` is off.
          const choice = value as string;
          if (choice === NEW_GROUP) {
            onNewGroup();
            return;
          }
          if (bookmark) {
            saveLayout.mutate(moveToGroup(list, bookmark.id, choice === NO_GROUP ? null : choice));
            onDone();
          }
        }}
      />
    </Group>
  );
}

/** "+ Nuovo gruppo…" from the popover: the new group, then the bookmark filed in it. */
function FileIntoNewGroup({
  roomId,
  documentId,
  opened,
  onClose,
}: {
  roomId: string;
  documentId: string;
  opened: boolean;
  onClose: () => void;
}) {
  const saveLayout = useSaveBookmarkLayout(roomId);
  return (
    <BookmarkGroupModal
      roomId={roomId}
      opened={opened}
      onClose={onClose}
      onCreated={(groupId, fresh) => {
        // The list the server answered holds the new group (a cached one would not yet).
        const bookmark = fresh.bookmarks.find((b) => b.document.id === documentId);
        if (bookmark) saveLayout.mutate(moveToGroup(fresh, bookmark.id, groupId));
      }}
    />
  );
}
