import { useState } from 'react';
import { Button, Group, Modal, Radio, Stack, TextInput } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import {
  useCreateBookmarkGroup,
  useDeleteBookmarkGroup,
  useUpdateBookmarkGroup,
} from '../../hooks/useBookmarks';
import { MapColorPicker } from '../maps/MapColorPicker';
import type { BookmarkGroup, Bookmarks } from '../../types/bookmark';
import type { MapColor } from '../../types/map';

/** A group name's longest (Decision 6), as the backend checks it. */
export const GROUP_NAME_MAX = 60;

interface BookmarkGroupModalProps {
  roomId: string;
  /** The group to rename and recolor; a new group when left out. */
  group?: BookmarkGroup;
  opened: boolean;
  onClose: () => void;
  /**
   * Called with the new group's id and the list the server answered once created (the add
   * popover files the bookmark there).
   */
  onCreated?: (groupId: string, list: Bookmarks) => void;
}

/**
 * Creates or edits a bookmark group (Decision 6): a name of at most 60 characters, unique for
 * the member in the Room whatever the case (the backend answers 409), and an optional color
 * from the map palette, drawn in the member's own palette (spec 78); "default" is no color.
 */
export function BookmarkGroupModal({ roomId, group, opened, onClose, onCreated }: BookmarkGroupModalProps) {
  const { t } = useTranslation();
  const create = useCreateBookmarkGroup(roomId);
  const update = useUpdateBookmarkGroup(roomId);
  const [name, setName] = useState(group?.name ?? '');
  const [color, setColor] = useState<MapColor>(group?.color ?? 'default');
  const pending = create.isPending || update.isPending;
  const trimmed = name.trim();

  const close = () => {
    setName(group?.name ?? '');
    setColor(group?.color ?? 'default');
    onClose();
  };
  const submit = () => {
    const chosen = color === 'default' ? null : color;
    if (group) {
      update.mutate({ groupId: group.id, name: trimmed, color: chosen }, { onSuccess: close });
    } else {
      create.mutate(
        { name: trimmed, color: chosen },
        {
          onSuccess: (list) => {
            const made = list.groups.find((g) => g.kind === 'custom' && g.name.toLowerCase() === trimmed.toLowerCase());
            if (made) onCreated?.(made.id, list);
            close();
          },
        },
      );
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={group ? t('bookmarks.renameTitle') : t('bookmarks.newGroup')}
      centered
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (trimmed) submit();
        }}
      >
        <Stack gap="md">
          <TextInput
            label={t('bookmarks.groupName')}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            maxLength={GROUP_NAME_MAX}
            required
            data-autofocus
          />
          <MapColorPicker value={color} onChange={setColor} />
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={pending} disabled={!trimmed}>
              {group ? t('common.save') : t('bookmarks.create')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/**
 * "Elimina gruppo" (Decision 6): its bookmarks move to "Nessun gruppo" (the default) or go
 * with it.
 */
export function DeleteBookmarkGroupModal({
  roomId,
  group,
  opened,
  onClose,
}: {
  roomId: string;
  group: BookmarkGroup;
  opened: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteBookmarkGroup(roomId);
  const [choice, setChoice] = useState<'keep' | 'remove'>('keep');
  return (
    <Modal opened={opened} onClose={onClose} title={t('bookmarks.deleteGroupTitle', { name: group.name })} centered>
      <Stack gap="md">
        <Radio.Group value={choice} onChange={(value) => setChoice(value === 'remove' ? 'remove' : 'keep')}>
          <Stack gap={6}>
            <Radio value="keep" label={t('bookmarks.deleteGroupKeep')} />
            <Radio value="remove" label={t('bookmarks.deleteGroupRemove')} />
          </Stack>
        </Radio.Group>
        <Group justify="flex-end">
          <Button variant="subtle" color="gray" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate({ groupId: group.id, removeBookmarks: choice === 'remove' }, { onSuccess: onClose })
            }
          >
            {t('bookmarks.deleteGroup')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
