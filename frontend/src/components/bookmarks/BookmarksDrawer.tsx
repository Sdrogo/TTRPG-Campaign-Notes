import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Link, useMatch, useNavigate } from 'react-router-dom';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  ColorSwatch,
  Divider,
  Drawer,
  Group,
  Image,
  Loader,
  Menu,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  ArrowDownIcon,
  ArrowSquareOutIcon,
  ArrowUpIcon,
  BookmarkSimpleIcon,
  CaretDownIcon,
  CaretRightIcon,
  DotsSixVerticalIcon,
  DotsThreeVerticalIcon,
  FileTextIcon,
  FolderSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  StarIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import {
  useAddBookmark,
  useBookmarks,
  useGroupName,
  useMarkBookmarksSeen,
  useRemoveBookmark,
  useSaveBookmarkLayout,
  useUpdateBookmarkGroup,
} from '../../hooks/useBookmarks';
import { SPLIT_QUERY, useSideDocument } from '../../hooks/useSideDocument';
import { useTags } from '../../hooks/useTags';
import { useBackState } from '../../lib/backNav';
import {
  bookmarksIn,
  dropLayout,
  isMasterGroup,
  moveToGroup,
  moveWithin,
  reorderGroups,
  ungroupedOf,
  UNGROUPED,
} from '../../lib/bookmarks';
import { colorValue } from '../../lib/maps';
import type { Bookmark, BookmarkGroup, Bookmarks } from '../../types/bookmark';
import type { Tag } from '../../types/tag';
import { BookmarkGroupModal, DeleteBookmarkGroupModal } from './BookmarkGroupModals';

/** The prefix of a group heading's drag id, beside the bookmarks' own ids. */
const GROUP_DRAG = 'group:';

interface BookmarksDrawerProps {
  roomId: string;
  opened: boolean;
  onClose: () => void;
}

/**
 * The bookmarks panel (ticket 90 Decisions 3-5): a right-anchored drawer, 360px wide from
 * `sm` and full screen on a phone, with the ungrouped bookmarks first and then each group,
 * folded or not. Bookmarks and groups move by drag and drop (mouse, a long press on a phone,
 * or the keyboard), or with "Sposta in…" and "Sposta su / giù" in each bookmark's menu;
 * every change is saved at once. The "Nuovo" marks of the Master's highlights show for
 * this opening and are then cleared (Decision 12). Read only while the Master views the
 * Room as a Player (Decision 9).
 */
export function BookmarksDrawer({ roomId, opened, onClose }: BookmarksDrawerProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)', false, { getInitialValueInEffect: false });
  const bookmarks = useBookmarks(roomId);
  const tags = useTags(roomId, opened);
  const seen = useMarkBookmarksSeen(roomId);
  const add = useAddBookmark(roomId);
  const [creating, setCreating] = useState(false);
  // The "Nuovo" ones of this opening: kept while the panel is open, though cleared on the server.
  const [newIds, setNewIds] = useState<ReadonlySet<string>>(new Set());
  const wasOpened = useRef(false);
  const match = useMatch('/rooms/:roomId/documents/:documentId');
  const currentId = match?.params.documentId ?? null;

  const { refetch } = bookmarks;
  const { mutate: markSeen } = seen;
  const data = bookmarks.data;
  useEffect(() => {
    if (opened && !wasOpened.current) {
      wasOpened.current = true;
      // Decision 11: read afresh on every opening.
      void refetch().then(({ data: fresh }) => {
        const fresher = fresh?.bookmarks.filter((b) => b.isNew).map((b) => b.id) ?? [];
        setNewIds(new Set(fresher));
        if (fresher.length > 0 && !fresh?.readOnly) markSeen();
      });
    }
    if (!opened) wasOpened.current = false;
  }, [opened, refetch, markSeen]);

  const readOnly = data?.readOnly ?? false;
  const canAddCurrent =
    !readOnly && currentId !== null && data !== undefined && !data.bookmarks.some((b) => b.document.id === currentId);

  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size={phone ? '100%' : 360}
      title={t('bookmarks.title')}
      overlayProps={{ backgroundOpacity: 0.3 }}
      closeButtonProps={{ 'aria-label': t('common.close') }}
      styles={{ title: { fontFamily: 'var(--font-display)', fontSize: 'var(--mantine-font-size-xl)' } }}
    >
      <Stack gap="sm">
        {!readOnly && (
          <Group gap="xs">
            {canAddCurrent && (
              <Button
                size="xs"
                variant="light"
                leftSection={<BookmarkSimpleIcon size={16} />}
                loading={add.isPending}
                onClick={() => add.mutate({ documentId: currentId })}
              >
                {t('bookmarks.addCurrent')}
              </Button>
            )}
            <Button size="xs" variant="subtle" leftSection={<PlusIcon size={16} />} onClick={() => setCreating(true)}>
              {t('bookmarks.newGroup')}
            </Button>
          </Group>
        )}
        {readOnly && (
          <Text size="xs" c="dimmed">
            {t('bookmarks.readOnly')}
          </Text>
        )}
        {data === undefined ? (
          bookmarks.isPending ? <Loader size="sm" /> : null
        ) : (
          <BookmarkList
            roomId={roomId}
            list={data}
            tags={tags.data ?? []}
            currentId={currentId}
            newIds={newIds}
            onOpen={onClose}
          />
        )}
      </Stack>
      <BookmarkGroupModal roomId={roomId} opened={creating} onClose={() => setCreating(false)} />
    </Drawer>
  );
}

interface BookmarkListProps {
  roomId: string;
  list: Bookmarks;
  tags: Tag[];
  currentId: string | null;
  newIds: ReadonlySet<string>;
  onOpen: () => void;
}

/** The ungrouped bookmarks, then the groups, inside one drag and drop area. */
function BookmarkList({ roomId, list, tags, currentId, newIds, onOpen }: BookmarkListProps) {
  const { t } = useTranslation();
  const saveLayout = useSaveBookmarkLayout(roomId);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ungrouped = ungroupedOf(list);
  // The master group hides itself when empty (Decision 12).
  const groups = list.groups.filter((g) => !isMasterGroup(g) || bookmarksIn(list, g.id).length > 0);

  if (list.bookmarks.length === 0 && list.groups.every(isMasterGroup)) {
    return (
      <Group gap="xs" wrap="nowrap" align="flex-start" py="sm">
        <BookmarkSimpleIcon size={20} style={{ flexShrink: 0 }} />
        <Text size="sm" c="dimmed">
          {t('bookmarks.empty')}
        </Text>
      </Group>
    );
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId.startsWith(GROUP_DRAG)) {
      const ids = list.groups.map((g) => g.id);
      const from = ids.indexOf(activeId.slice(GROUP_DRAG.length));
      const overGroup = overId.startsWith(GROUP_DRAG)
        ? overId.slice(GROUP_DRAG.length)
        : list.bookmarks.find((b) => b.id === overId)?.groupId ?? overId;
      const to = ids.indexOf(overGroup);
      if (from < 0 || to < 0 || from === to) return;
      saveLayout.mutate(reorderGroups(list, arrayMove(ids, from, to)));
      return;
    }
    const target = overId.startsWith(GROUP_DRAG) ? overId.slice(GROUP_DRAG.length) : overId;
    const layout = dropLayout(list, activeId, target);
    if (layout) saveLayout.mutate(layout);
  };

  const row = (bookmark: Bookmark) => (
    <BookmarkRow
      key={bookmark.id}
      roomId={roomId}
      list={list}
      bookmark={bookmark}
      tags={tags}
      current={bookmark.document.id === currentId}
      isNew={newIds.has(bookmark.id) || bookmark.isNew}
      onOpen={onOpen}
    />
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{ screenReaderInstructions: { draggable: t('roomLanding.edit.dragInstructions') } }}
    >
      <Container id={UNGROUPED} ids={ungrouped.map((b) => b.id)}>
        {ungrouped.map(row)}
      </Container>
      <SortableContext items={groups.map((g) => `${GROUP_DRAG}${g.id}`)} strategy={verticalListSortingStrategy}>
        {groups.map((group) => (
          <GroupSection key={group.id} roomId={roomId} list={list} group={group} readOnly={list.readOnly}>
            {bookmarksIn(list, group.id).map(row)}
          </GroupSection>
        ))}
      </SortableContext>
    </DndContext>
  );
}

/** A drop area for one container's bookmarks, so an empty group still takes a drop. */
function Container({ id, ids, children }: { id: string; ids: string[]; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id });
  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      <Stack ref={setNodeRef} gap={2} mih={ids.length === 0 ? 8 : undefined}>
        {children}
      </Stack>
    </SortableContext>
  );
}

function sortableStyle(transform: { x: number; y: number } | null, transition: string | undefined, dragging: boolean): CSSProperties {
  return {
    transform: transform ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)` : undefined,
    transition,
    zIndex: dragging ? 5 : undefined,
    position: 'relative',
    opacity: dragging ? 0.85 : undefined,
  };
}

interface GroupSectionProps {
  roomId: string;
  list: Bookmarks;
  group: BookmarkGroup;
  readOnly: boolean;
  children: ReactNode;
}

/**
 * One group: a heading with its grip, a caret that folds it (remembered on the server),
 * its color dot (★ for the master group), name, count and ⋮ (Rinomina, Elimina gruppo),
 * then its bookmarks unless folded.
 */
function GroupSection({ roomId, list, group, readOnly, children }: GroupSectionProps) {
  const { t } = useTranslation();
  const groupName = useGroupName();
  const name = groupName(group);
  const update = useUpdateBookmarkGroup(roomId);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const count = bookmarksIn(list, group.id).length;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: `${GROUP_DRAG}${group.id}`,
    disabled: readOnly,
  });
  const master = isMasterGroup(group);
  return (
    <Box ref={setNodeRef} style={sortableStyle(transform, transition, isDragging)}>
      <Divider my={6} />
      <Group gap={4} wrap="nowrap" data-testid={`bookmark-group-${group.id}`}>
        {!readOnly && (
          <ActionIcon
            ref={setActivatorNodeRef}
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t('bookmarks.dragGroup', { name })}
            style={{ cursor: 'grab', touchAction: 'none' }}
            {...attributes}
            {...listeners}
          >
            <DotsSixVerticalIcon size={16} weight="bold" />
          </ActionIcon>
        )}
        <UnstyledButton
          onClick={() => update.mutate({ groupId: group.id, collapsed: !group.collapsed })}
          disabled={readOnly}
          aria-expanded={!group.collapsed}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Group gap={6} wrap="nowrap">
            {group.collapsed ? <CaretRightIcon size={14} /> : <CaretDownIcon size={14} />}
            {master ? (
              <StarIcon size={14} weight="fill" color="var(--palette-gold)" aria-hidden />
            ) : group.color ? (
              <ColorSwatch color={colorValue(group.color)} size={10} withShadow={false} aria-hidden />
            ) : (
              <FolderSimpleIcon size={14} aria-hidden />
            )}
            <Text size="xs" fw={700} tt="uppercase" truncate style={{ letterSpacing: '0.05em' }}>
              {name}
            </Text>
            <Text size="xs" c="dimmed">
              {count}
            </Text>
          </Group>
        </UnstyledButton>
        {!readOnly && !master && (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray" size="sm" aria-label={t('bookmarks.groupActions', { name })}>
                <DotsThreeVerticalIcon size={18} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<PencilSimpleIcon size={16} />} onClick={() => setEditing(true)}>
                {t('bookmarks.rename')}
              </Menu.Item>
              <Menu.Item color="red" leftSection={<TrashIcon size={16} />} onClick={() => setDeleting(true)}>
                {t('bookmarks.deleteGroup')}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      {!group.collapsed && (
        <Box pl="xs" mt={2}>
          <Container id={group.id} ids={bookmarksIn(list, group.id).map((b) => b.id)}>
            {children}
          </Container>
        </Box>
      )}
      {editing && <BookmarkGroupModal roomId={roomId} group={group} opened onClose={() => setEditing(false)} />}
      {deleting && (
        <DeleteBookmarkGroupModal roomId={roomId} group={group} opened onClose={() => setDeleting(false)} />
      )}
    </Box>
  );
}

interface BookmarkRowProps {
  roomId: string;
  list: Bookmarks;
  bookmark: Bookmark;
  tags: Tag[];
  current: boolean;
  isNew: boolean;
  onOpen: () => void;
}

/**
 * One bookmark (Decision 4): grip, a 32px thumbnail, the name and a muted line (its subtitle,
 * else its Tags), "Nuovo" for a fresh highlight, and a ⋮: "Apri accanto" where the page can
 * split, "Sposta in…", "Sposta su / giù" and "Rimuovi segnalibri". A click opens the
 * Document with the back trail and closes the panel; Ctrl or a middle click opens a new tab.
 */
function BookmarkRow({ roomId, list, bookmark, tags, current, isNew, onOpen }: BookmarkRowProps) {
  const { t } = useTranslation();
  const groupName = useGroupName();
  const backState = useBackState();
  const navigate = useNavigate();
  const wide = useMediaQuery(SPLIT_QUERY, true);
  const side = useSideDocument();
  const remove = useRemoveBookmark(roomId);
  const saveLayout = useSaveBookmarkLayout(roomId);
  const readOnly = list.readOnly;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: bookmark.id,
    disabled: readOnly,
  });
  const doc = bookmark.document;
  const href = `/rooms/${roomId}/documents/${doc.id}`;
  const tagNames = doc.tagIds
    .map((id) => tags.find((tag) => tag.id === id)?.name)
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ');
  const line = doc.subtitle || tagNames;
  const siblings = bookmark.groupId === null ? ungroupedOf(list) : bookmarksIn(list, bookmark.groupId);
  const index = siblings.findIndex((b) => b.id === bookmark.id);
  const master = list.groups.find((g) => g.id === bookmark.groupId && isMasterGroup(g));

  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onOpen();
    void navigate(href, { state: backState });
  };

  return (
    <Group
      ref={setNodeRef}
      gap={6}
      wrap="nowrap"
      className="bookmark-row"
      data-current={current || undefined}
      style={sortableStyle(transform, transition, isDragging)}
    >
      {!readOnly && (
        <ActionIcon
          ref={setActivatorNodeRef}
          variant="subtle"
          color="gray"
          size="sm"
          aria-label={t('bookmarks.drag', { name: doc.name })}
          style={{ cursor: 'grab', touchAction: 'none', flexShrink: 0 }}
          {...attributes}
          {...listeners}
        >
          <DotsSixVerticalIcon size={16} weight="bold" />
        </ActionIcon>
      )}
      <UnstyledButton
        component={Link}
        to={href}
        state={backState}
        onClick={onClick}
        aria-current={current ? 'page' : undefined}
        className="bookmark-row-link"
        style={{ flex: 1, minWidth: 0 }}
      >
        <Group gap="sm" wrap="nowrap">
          <Box className="bookmark-thumb" aria-hidden>
            {doc.imageUrl ? (
              <Image src={doc.imageUrl} alt="" w={32} h={32} radius="sm" fit="cover" />
            ) : (
              <FileTextIcon size={18} />
            )}
          </Box>
          <Stack gap={0} style={{ minWidth: 0 }}>
            <Group gap={6} wrap="nowrap">
              <Text size="sm" fw={600} truncate>
                {doc.name}
              </Text>
              {isNew && (
                <Badge size="xs" color="accent" variant="filled" style={{ flexShrink: 0 }}>
                  {t('bookmarks.new')}
                </Badge>
              )}
            </Group>
            {line && (
              <Text size="xs" c="dimmed" truncate>
                {line}
              </Text>
            )}
          </Stack>
        </Group>
      </UnstyledButton>
      {(!readOnly || wide) && (
        <Menu position="bottom-end" withinPortal>
          <Menu.Target>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              className="bookmark-row-menu"
              aria-label={t('bookmarks.itemActions', { name: doc.name })}
            >
              <DotsThreeVerticalIcon size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            {wide && (
              <Menu.Item
                leftSection={<ArrowSquareOutIcon size={16} />}
                onClick={() => {
                  side.open(doc.id);
                  onOpen();
                }}
              >
                {t('bookmarks.openBeside')}
              </Menu.Item>
            )}
            {!readOnly && (
              <>
                <Menu.Label>{t('bookmarks.moveTo')}</Menu.Label>
                {bookmark.groupId !== null && (
                  <Menu.Item
                    leftSection={<XIcon size={16} />}
                    onClick={() => saveLayout.mutate(moveToGroup(list, bookmark.id, null))}
                  >
                    {t('bookmarks.noGroup')}
                  </Menu.Item>
                )}
                {list.groups
                  .filter((g) => g.id !== bookmark.groupId && !isMasterGroup(g))
                  .map((g) => (
                    <Menu.Item
                      key={g.id}
                      leftSection={
                        g.color ? (
                          <ColorSwatch color={colorValue(g.color)} size={10} withShadow={false} />
                        ) : (
                          <FolderSimpleIcon size={16} />
                        )
                      }
                      onClick={() => saveLayout.mutate(moveToGroup(list, bookmark.id, g.id))}
                    >
                      {groupName(g)}
                    </Menu.Item>
                  ))}
                <Menu.Divider />
                <Menu.Item
                  leftSection={<ArrowUpIcon size={16} />}
                  disabled={index <= 0}
                  onClick={() => saveLayout.mutate(moveWithin(list, bookmark.id, -1))}
                >
                  {t('bookmarks.moveUp')}
                </Menu.Item>
                <Menu.Item
                  leftSection={<ArrowDownIcon size={16} />}
                  disabled={index >= siblings.length - 1}
                  onClick={() => saveLayout.mutate(moveWithin(list, bookmark.id, 1))}
                >
                  {t('bookmarks.moveDown')}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<TrashIcon size={16} />} onClick={() => remove.mutate(bookmark.id)}>
                  {master ? t('bookmarks.unfollow') : t('bookmarks.remove')}
                </Menu.Item>
              </>
            )}
          </Menu.Dropdown>
        </Menu>
      )}
    </Group>
  );
}
