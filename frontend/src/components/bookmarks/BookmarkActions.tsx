import { useState, type ReactNode } from 'react';
import { Divider, Drawer, Menu, Stack, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookmarkSimpleIcon,
  DotsThreeIcon,
  FolderSimpleIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useRemoveBookmark, type BookmarkMove } from '../../hooks/useBookmarks';
import { placeKey, stepMove, UNGROUPED, type BookmarkSection } from '../../lib/bookmarks';
import { notifyError } from '../../lib/notify';
import type { Bookmark, BookmarkPlace, Bookmarks } from '../../types/bookmark';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { usePanelDialog } from './panelDialogs';

interface BookmarkActionsProps {
  roomId: string;
  bookmark: Bookmark;
  section: BookmarkSection;
  data: Bookmarks;
  onMove: (move: BookmarkMove) => void;
  onNewGroup: (bookmarkId: string) => void;
}

interface Action {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}

/**
 * A bookmark's ⋯ menu (ticket #450): everything a drag does, for the
 * keyboard and screen readers (the design's accessibility point): move it up
 * or down in its place, into another group or out of every group, into a new
 * group, or remove it. On a phone the same entries open in a sheet from the
 * bottom.
 */
export function BookmarkActions({ roomId, bookmark, section, data, onMove, onNewGroup }: BookmarkActionsProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const [sheet, setSheet] = useState(false);
  usePanelDialog(sheet);
  const remove = useRemoveBookmark(roomId);
  const up = stepMove(section.bookmarks, bookmark.id, -1);
  const down = stepMove(section.bookmarks, bookmark.id, 1);
  const moveTo = (place: BookmarkPlace) => onMove({ bookmarkId: bookmark.id, place, beforeId: null });
  const here = placeKey(section.place);

  const steps: Action[] = [
    { key: 'up', label: t('bookmarks.moveUp'), icon: <ArrowUpIcon size={16} />, disabled: !up, onClick: () => onMove({ bookmarkId: bookmark.id, place: section.place, beforeId: up!.beforeId }) },
    { key: 'down', label: t('bookmarks.moveDown'), icon: <ArrowDownIcon size={16} />, disabled: !down, onClick: () => onMove({ bookmarkId: bookmark.id, place: section.place, beforeId: down!.beforeId }) },
  ];
  const groups: Action[] = [
    ...data.groups
      .filter((group) => placeKey({ groupId: group.id, spotlight: false }) !== here)
      .map((group) => ({
        key: group.id,
        label: group.name,
        icon: <FolderSimpleIcon size={16} />,
        onClick: () => moveTo({ groupId: group.id, spotlight: false }),
      })),
    ...(here === placeKey(UNGROUPED)
      ? []
      : [{ key: 'ungrouped', label: t('bookmarks.ungrouped'), icon: <FolderSimpleIcon size={16} />, onClick: () => moveTo(UNGROUPED) }]),
    { key: 'new', label: t('bookmarks.newGroupEllipsis'), icon: <PlusIcon size={16} />, onClick: () => onNewGroup(bookmark.id) },
  ];
  const removal: Action = {
    key: 'remove',
    label: t('bookmarks.remove'),
    icon: <BookmarkSimpleIcon size={16} />,
    danger: true,
    onClick: () => remove.mutate(bookmark.id, { onError: notifyError }),
  };
  const label = t('bookmarks.rowActions', { name: bookmark.name });
  const trigger = (onClick?: () => void) => (
    <LabeledActionIcon variant="subtle" color="gray" size="sm" aria-label={label} onClick={onClick}>
      <DotsThreeIcon size={18} weight="bold" />
    </LabeledActionIcon>
  );

  if (phone) {
    const run = (action: Action) => () => {
      setSheet(false);
      action.onClick();
    };
    const item = (action: Action) => (
      <UnstyledButton
        key={action.key}
        className="bookmark-sheet-item"
        data-danger={action.danger || undefined}
        disabled={action.disabled}
        onClick={run(action)}
      >
        {action.icon}
        {action.label}
      </UnstyledButton>
    );
    return (
      <>
        {trigger(() => setSheet(true))}
        {/* A short sheet as tall as its entries, over the panel (design 05-phone). */}
        <Drawer
          opened={sheet}
          onClose={() => setSheet(false)}
          position="bottom"
          size="auto"
          title={bookmark.name}
          classNames={{ content: 'bookmark-sheet' }}
        >
          <div className="bookmark-sheet-grip" aria-hidden="true" />
          <Stack gap={2}>
            {steps.map(item)}
            <Text size="xs" c="dimmed" tt="uppercase" mt="xs">
              {t('bookmarks.moveToGroup')}
            </Text>
            {groups.map(item)}
            <Divider my="xs" />
            {item(removal)}
          </Stack>
        </Drawer>
      </>
    );
  }

  const menuItem = (action: Action) => (
    <Menu.Item
      key={action.key}
      leftSection={action.icon}
      disabled={action.disabled}
      color={action.danger ? 'danger' : undefined}
      onClick={action.onClick}
    >
      {action.label}
    </Menu.Item>
  );
  return (
    <Menu position="bottom-end" shadow="md" width={240}>
      <Menu.Target>{trigger()}</Menu.Target>
      <Menu.Dropdown>
        {steps.map(menuItem)}
        <Menu.Divider />
        <Menu.Label>{t('bookmarks.moveToGroup')}</Menu.Label>
        {groups.map(menuItem)}
        <Menu.Divider />
        {menuItem(removal)}
      </Menu.Dropdown>
    </Menu>
  );
}
