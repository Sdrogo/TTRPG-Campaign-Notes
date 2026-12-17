import { useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Stack, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { PlusIcon } from '@phosphor-icons/react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCreateBookmarkGroup, useMoveBookmark, type BookmarkMove } from '../../hooks/useBookmarks';
import { bookmarkSections, dropTarget } from '../../lib/bookmarks';
import { notifyError } from '../../lib/notify';
import type { Bookmarks, BookmarkTarget } from '../../types/bookmark';
import type { Tag } from '../../types/tag';
import { BookmarkSectionView } from './BookmarkSectionView';
import { GroupNameField } from './GroupNameField';

interface BookmarkListProps {
  roomId: string;
  data: Bookmarks;
  tags: Tag[];
  /** "Riordina" is on: large handles, rows don't open their Document. */
  reordering: boolean;
  /** The Master's preview as a member (spec 22b): nothing to change. */
  readOnly: boolean;
  /** A row was opened: the panel closes. */
  onNavigate: () => void;
}

/**
 * The panel's sections (spotlight, the member's groups, no group) in one
 * drag area (ticket #450, AC3, AC4): a row dragged by its handle drops on
 * another row, in that row's place, or on a section's heading, last in it.
 * With a mouse the handles always drag; on a touch screen they show only in
 * "Riordina", where a long press starts the drag so a swipe still scrolls.
 * Every move is also in each row's ⋯ menu, for the keyboard and screen
 * readers. "Nuovo gruppo" closes the list.
 */
export function BookmarkList({ roomId, data, tags, reordering, readOnly, onNavigate }: BookmarkListProps) {
  const { t } = useTranslation();
  // The Document or map on screen (#467): its row is marked. A mention map's page has a `documentId` too.
  const params = useParams<{ documentId?: string; mapId?: string }>();
  const current: BookmarkTarget | null = params.mapId
    ? { kind: 'map', id: params.mapId }
    : params.documentId
      ? { kind: 'document', id: params.documentId }
      : null;
  const touch = useMediaQuery('(pointer: coarse)', false, { getInitialValueInEffect: false });
  const move = useMoveBookmark(roomId);
  const createGroup = useCreateBookmarkGroup(roomId);
  // The new group field: open from the list's end, or from a row's "Nuovo gruppo…" to move it there.
  const [creating, setCreating] = useState<{ bookmarkId: string | null } | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const sections = bookmarkSections(data);
  const draggable = !readOnly && (reordering || !touch);
  const shownIds = sections
    .filter((section) => !collapsed.has(section.key))
    .flatMap((section) => section.bookmarks.map((bookmark) => bookmark.id));

  // A failed move says so from the hook itself (every one of a queue).
  const moveBookmark = (change: BookmarkMove) => move.mutate(change);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const target = over && dropTarget(data, String(active.id), String(over.id));
    if (target) moveBookmark({ bookmarkId: String(active.id), ...target });
  };
  const toggle = (key: string) =>
    setCollapsed((keys) => {
      const next = new Set(keys);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const create = (name: string) => {
    const before = new Set(data.groups.map((group) => group.id));
    const bookmarkId = creating?.bookmarkId ?? null;
    createGroup.mutate(name, {
      onSuccess: (list) => {
        setCreating(null);
        const added = list.groups.find((group) => !before.has(group.id));
        if (bookmarkId && added) {
          moveBookmark({ bookmarkId, place: { groupId: added.id, spotlight: false }, beforeId: null });
        }
      },
      onError: notifyError,
    });
  };

  return (
    <Stack gap="sm">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{ screenReaderInstructions: { draggable: t('bookmarks.dragInstructions') } }}
      >
        <SortableContext items={shownIds} strategy={verticalListSortingStrategy}>
          {sections.map((section) => (
            <BookmarkSectionView
              key={section.key}
              roomId={roomId}
              section={section}
              data={data}
              tags={tags}
              current={current}
              collapsed={collapsed.has(section.key)}
              onToggle={() => toggle(section.key)}
              draggable={draggable}
              reordering={reordering}
              readOnly={readOnly}
              onMove={moveBookmark}
              onNewGroup={(bookmarkId) => setCreating({ bookmarkId })}
              onNavigate={onNavigate}
            />
          ))}
        </SortableContext>
      </DndContext>
      {!readOnly &&
        (creating ? (
          <GroupNameField
            label={t('bookmarks.newGroupName')}
            initial=""
            saving={createGroup.isPending}
            onSave={create}
            onCancel={() => setCreating(null)}
          />
        ) : (
          <UnstyledButton className="bookmarks-new-group" onClick={() => setCreating({ bookmarkId: null })}>
            <PlusIcon size={16} aria-hidden="true" />
            {t('bookmarks.newGroup')}
          </UnstyledButton>
        ))}
    </Stack>
  );
}
