import { Box, Group, Text, UnstyledButton } from '@mantine/core';
import { Link } from 'react-router-dom';
import { GraphIcon, MapTrifoldIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import type { BookmarkMove } from '../../hooks/useBookmarks';
import type { BookmarkSection } from '../../lib/bookmarks';
import { useBackState } from '../../lib/backNav';
import { bookmarkHref } from '../../lib/bookmarks';
import type { Bookmark, Bookmarks } from '../../types/bookmark';
import type { Tag } from '../../types/tag';
import { DragHandle, SortableItem } from '../landing/Sortable';
import { BookmarkActions } from './BookmarkActions';

interface BookmarkRowProps {
  roomId: string;
  bookmark: Bookmark;
  section: BookmarkSection;
  data: Bookmarks;
  tags: Tag[];
  /** Its Document or map is the one on screen: marked in red. */
  current: boolean;
  draggable: boolean;
  reordering: boolean;
  readOnly: boolean;
  onMove: (move: BookmarkMove) => void;
  onNewGroup: (bookmarkId: string) => void;
  onNavigate: () => void;
}

/**
 * One bookmark of the panel (the design's v1): its drag handle, the
 * Document's favourite image when it has one (no placeholder) or a map's icon
 * as on the Maps page (ticket #467), its name cut to one line, the gold dot
 * of a spotlight not opened yet, its first Tag and its ⋯ menu. A click opens
 * the Document or the map and closes the panel, except in "Riordina", where
 * the row only moves.
 */
export function BookmarkRow({
  roomId,
  bookmark,
  section,
  data,
  tags,
  current,
  draggable,
  reordering,
  readOnly,
  onMove,
  onNewGroup,
  onNavigate,
}: BookmarkRowProps) {
  const { t } = useTranslation();
  const backState = useBackState();
  const tag = bookmark.tagIds.map((id) => tags.find((candidate) => candidate.id === id)).find(Boolean);
  const content = (
    <>
      {bookmark.map ? (
        <span className="bookmark-thumb bookmark-map-icon" data-kind={bookmark.map.kind} aria-hidden="true">
          {bookmark.map.kind === 'geographic' ? (
            <MapTrifoldIcon size={18} weight="duotone" />
          ) : (
            <GraphIcon size={18} weight="duotone" />
          )}
        </span>
      ) : (
        bookmark.imageUrl && <img src={bookmark.imageUrl} alt="" className="bookmark-thumb" />
      )}
      <Text component="span" size="sm" truncate className="bookmark-name" fw={current ? 600 : undefined}>
        {bookmark.name}
      </Text>
      {bookmark.isNew && (
        <Box
          component="span"
          role="img"
          className="bookmark-new-dot"
          aria-label={t('bookmarks.isNew')}
          title={t('bookmarks.isNew')}
        />
      )}
      {tag && (
        <Text component="span" size="xs" c="dimmed" className="bookmark-tag" truncate>
          {tag.name}
        </Text>
      )}
    </>
  );

  return (
    <SortableItem id={bookmark.id} disabled={!draggable}>
      {({ ref, style, dragging }) => (
        <Group
          ref={ref}
          style={style}
          gap={4}
          wrap="nowrap"
          className="bookmark-row"
          data-current={current || undefined}
          data-dragging={dragging || undefined}
          data-reordering={reordering || undefined}
        >
          {draggable && <DragHandle label={t('bookmarks.drag', { name: bookmark.name })} size={reordering ? 'md' : 'xs'} />}
          {reordering ? (
            <Group gap="xs" wrap="nowrap" className="bookmark-link">
              {content}
            </Group>
          ) : (
            <UnstyledButton
              component={Link}
              to={bookmarkHref(roomId, bookmark)}
              state={backState}
              onClick={onNavigate}
              className="bookmark-link"
              aria-current={current ? 'page' : undefined}
            >
              {content}
            </UnstyledButton>
          )}
          {!readOnly && !reordering && (
            <BookmarkActions
              roomId={roomId}
              bookmark={bookmark}
              section={section}
              data={data}
              onMove={onMove}
              onNewGroup={onNewGroup}
            />
          )}
        </Group>
      )}
    </SortableItem>
  );
}
