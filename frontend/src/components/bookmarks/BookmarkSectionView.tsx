import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { Box, Button, Group, Menu, Modal, Stack, Text, UnstyledButton } from '@mantine/core';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CaretDownIcon,
  CaretRightIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  StarIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import {
  useDeleteBookmarkGroup,
  useOrderBookmarkGroups,
  useRenameBookmarkGroup,
  type BookmarkMove,
} from '../../hooks/useBookmarks';
import { pointsTo, sectionDropId, stepGroup, type BookmarkSection } from '../../lib/bookmarks';
import { notifyError } from '../../lib/notify';
import type { Bookmarks, BookmarkTarget } from '../../types/bookmark';
import type { Tag } from '../../types/tag';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { BookmarkRow } from './BookmarkRow';
import { GroupNameField } from './GroupNameField';
import { usePanelDialog } from './panelDialogs';

interface BookmarkSectionViewProps {
  roomId: string;
  section: BookmarkSection;
  data: Bookmarks;
  tags: Tag[];
  /** The Document or map on screen, marked in the list. */
  current: BookmarkTarget | null;
  collapsed: boolean;
  onToggle: () => void;
  draggable: boolean;
  reordering: boolean;
  readOnly: boolean;
  onMove: (move: BookmarkMove) => void;
  onNewGroup: (bookmarkId: string) => void;
  onNavigate: () => void;
}

/**
 * One section of the panel: a heading that folds it, with its count of the
 * bookmarks the member sees (hidden ones are never counted, AC12), and its
 * rows. "Spotlighted by the Master" is gold with a star, and can't be
 * renamed, moved or deleted (D-54); a member's own group has a ⋯ menu to
 * rename it, move it up or down and delete it, after a confirmation that
 * says its bookmarks stay, in no group (AC4). The heading is also a drop
 * zone: a row dropped there goes last in the section.
 */
export function BookmarkSectionView({
  roomId,
  section,
  data,
  tags,
  current,
  collapsed,
  onToggle,
  draggable,
  reordering,
  readOnly,
  onMove,
  onNewGroup,
  onNavigate,
}: BookmarkSectionViewProps) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: sectionDropId(section.key), disabled: !draggable });
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  usePanelDialog(deleting);
  const rename = useRenameBookmarkGroup(roomId);
  const order = useOrderBookmarkGroups(roomId);
  const remove = useDeleteBookmarkGroup(roomId);
  const { group } = section;
  const spotlight = section.place.spotlight;
  const name = group ? group.name : t(spotlight ? 'bookmarks.spotlightGroup' : 'bookmarks.ungrouped');
  const count = section.bookmarks.length;

  // The group order after a step up or down; null at either end, where the entry is disabled.
  const upOrder = group && stepGroup(data.groups, group.id, -1);
  const downOrder = group && stepGroup(data.groups, group.id, 1);
  // A failed reorder says so from the hook itself.
  const reorder = (ids: string[]) => order.mutate(ids);

  return (
    <Box component="section" aria-label={name}>
      {renaming && group ? (
        <GroupNameField
          label={t('bookmarks.group.renameLabel')}
          initial={group.name}
          saving={rename.isPending}
          onSave={(newName) =>
            rename.mutate(
              { groupId: group.id, name: newName },
              { onSuccess: () => setRenaming(false), onError: notifyError },
            )
          }
          onCancel={() => setRenaming(false)}
        />
      ) : (
        <Group
          ref={setNodeRef}
          gap={4}
          wrap="nowrap"
          className="bookmarks-heading"
          data-spotlight={spotlight || undefined}
          data-over={isOver || undefined}
        >
          <UnstyledButton
            className="bookmarks-heading-toggle"
            onClick={onToggle}
            aria-expanded={!collapsed}
          >
            {collapsed ? <CaretRightIcon size={14} aria-hidden="true" /> : <CaretDownIcon size={14} aria-hidden="true" />}
            {spotlight && <StarIcon size={14} weight="fill" aria-hidden="true" />}
            <Text component="span" className="bookmarks-heading-name" truncate>
              {name}
            </Text>
            <Text component="span" className="bookmarks-heading-count" aria-label={t('bookmarks.count', { count })}>
              {count}
            </Text>
          </UnstyledButton>
          {group && !readOnly && (
            <Menu
              position="bottom-end"
              shadow="md"
              width={220}
              // No exit animation: it stayed drawn behind the delete confirm,
              // which opens in the same click (QA of #450).
              transitionProps={{ duration: 150, exitDuration: 0 }}
            >
              <Menu.Target>
                <LabeledActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={t('bookmarks.group.actions', { name: group.name })}
                >
                  <DotsThreeIcon size={18} weight="bold" />
                </LabeledActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<PencilSimpleIcon size={16} />} onClick={() => setRenaming(true)}>
                  {t('bookmarks.group.rename')}
                </Menu.Item>
                <Menu.Item
                  leftSection={<ArrowUpIcon size={16} />}
                  disabled={!upOrder}
                  onClick={() => reorder(upOrder!)}
                >
                  {t('bookmarks.moveUp')}
                </Menu.Item>
                <Menu.Item
                  leftSection={<ArrowDownIcon size={16} />}
                  disabled={!downOrder}
                  onClick={() => reorder(downOrder!)}
                >
                  {t('bookmarks.moveDown')}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="danger" leftSection={<TrashIcon size={16} />} onClick={() => setDeleting(true)}>
                  {t('bookmarks.group.delete')}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      )}
      {!collapsed && (
        <Stack gap={2} mt={2}>
          {section.bookmarks.map((bookmark) => (
            <BookmarkRow
              key={bookmark.id}
              roomId={roomId}
              bookmark={bookmark}
              section={section}
              data={data}
              tags={tags}
              current={current !== null && pointsTo(bookmark, current)}
              draggable={draggable}
              reordering={reordering}
              readOnly={readOnly}
              onMove={onMove}
              onNewGroup={onNewGroup}
              onNavigate={onNavigate}
            />
          ))}
        </Stack>
      )}
      {group && deleting && (
        <Modal opened onClose={() => setDeleting(false)} title={t('bookmarks.group.deleteTitle', { name: group.name })} centered>
          <Stack gap="md">
            <Text size="sm">
              {count === 0 ? t('bookmarks.group.deleteEmpty') : t('bookmarks.group.deleteBody', { count })}
            </Text>
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setDeleting(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                color="danger"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(group.id, { onSuccess: () => setDeleting(false), onError: notifyError })
                }
              >
                {t('bookmarks.group.delete')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Box>
  );
}
