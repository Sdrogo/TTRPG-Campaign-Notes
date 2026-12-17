import { useCallback, useState } from 'react';
import { Alert, Button, Drawer, Group, Skeleton, Stack, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ArrowsDownUpIcon, BookmarksSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useBookmarkEvents, useBookmarks } from '../../hooks/useBookmarks';
import { useTags } from '../../hooks/useTags';
import { useReadOnly } from '../../hooks/useViewAs';
import { EmptyState } from '../EmptyState';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { BookmarkList } from './BookmarkList';
import { PanelDialogsContext } from './panelDialogs';

interface BookmarksPanelProps {
  roomId: string;
  opened: boolean;
  onClose: () => void;
}

/**
 * The member's quick access list (ticket #450, design v1): a drawer from the
 * right, 340px wide, the whole screen on a phone. It closes with ×, Esc, a
 * click outside or by opening a Document from it. "Riordina" (↕), shown once
 * there are bookmarks, turns the
 * rows into large drag handles, the way to reorder on a touch screen, until
 * "Fatto". While the Master previews the Room as a member it shows nothing to
 * change (spec 22b), and the backend sends an empty list anyway.
 */
export function BookmarksPanel({ roomId, opened, onClose }: BookmarksPanelProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const readOnly = useReadOnly();
  const [reordering, setReordering] = useState(false);
  // Dialogs open inside the panel: Escape closes those, not the panel.
  const [dialogs, setDialogs] = useState(0);
  const reportDialog = useCallback((change: 1 | -1) => setDialogs((count) => count + change), []);
  // The same cached list the content reads: "Riordina" only once there is
  // something to reorder (not while loading, on an error or when empty).
  const bookmarks = useBookmarks(roomId, opened);
  const canReorder = !readOnly && (bookmarks.data?.bookmarks.length ?? 0) > 0;
  const close = () => {
    setReordering(false);
    onClose();
  };

  return (
    <Drawer.Root
      opened={opened}
      onClose={close}
      closeOnEscape={dialogs === 0}
      position="right"
      size={phone ? '100%' : 340}
    >
      <Drawer.Overlay />
      <Drawer.Content aria-label={t('bookmarks.title')}>
        <Drawer.Header className="bookmarks-header">
          <Group gap="xs" wrap="nowrap" style={{ flex: 1 }}>
            <BookmarksSimpleIcon size={22} aria-hidden="true" />
            <Title order={2} fz="h4" style={{ fontFamily: 'var(--font-display)' }}>
              {t('bookmarks.title')}
            </Title>
          </Group>
          {(reordering || canReorder) &&
            (reordering ? (
              <Button size="compact-sm" onClick={() => setReordering(false)}>
                {t('bookmarks.done')}
              </Button>
            ) : (
              <LabeledActionIcon
                variant="subtle"
                color="gray"
                size="md"
                aria-label={t('bookmarks.reorder')}
                onClick={() => setReordering(true)}
              >
                <ArrowsDownUpIcon size={18} />
              </LabeledActionIcon>
            ))}
          <Drawer.CloseButton aria-label={t('common.close')} />
        </Drawer.Header>
        <Drawer.Body px="xs">
          {opened && (
            <PanelDialogsContext.Provider value={reportDialog}>
              <PanelContent roomId={roomId} reordering={reordering} readOnly={readOnly} onNavigate={close} />
            </PanelDialogsContext.Provider>
          )}
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  );
}

/**
 * The list itself, mounted only while the panel is open: it reads the list
 * then (and again on every Room stream event that may change it, AC13).
 */
function PanelContent({
  roomId,
  reordering,
  readOnly,
  onNavigate,
}: {
  roomId: string;
  reordering: boolean;
  readOnly: boolean;
  onNavigate: () => void;
}) {
  const { t } = useTranslation();
  const bookmarks = useBookmarks(roomId, true);
  const tags = useTags(roomId, true);
  useBookmarkEvents(roomId);

  if (bookmarks.isPending) {
    return (
      <Stack gap="xs" p="xs" aria-busy="true" aria-label={t('bookmarks.loading')}>
        <Skeleton height={14} width="50%" />
        <Skeleton height={36} />
        <Skeleton height={36} />
        <Skeleton height={36} />
      </Stack>
    );
  }
  if (bookmarks.isError) {
    return (
      <Alert color="danger" variant="light" m="xs">
        <Stack gap="xs" align="flex-start">
          <Text size="sm">{t('bookmarks.loadFailed')}</Text>
          <Button variant="default" size="compact-sm" onClick={() => void bookmarks.refetch()}>
            {t('bookmarks.retry')}
          </Button>
        </Stack>
      </Alert>
    );
  }
  const data = bookmarks.data;
  // AC12: the same text whether or not hidden bookmarks exist.
  if (data.bookmarks.length === 0 && data.groups.length === 0) {
    return (
      <Stack p="xs">
        <EmptyState icon={<BookmarksSimpleIcon size={28} weight="duotone" />}>
          <Text component="span" fw={600} c="var(--text-primary)" display="block">
            {t('bookmarks.empty')}
          </Text>
          {t('bookmarks.emptyHintWithMaps')}
        </EmptyState>
      </Stack>
    );
  }
  return (
    <BookmarkList
      roomId={roomId}
      data={data}
      tags={tags.data ?? []}
      reordering={reordering}
      readOnly={readOnly}
      onNavigate={onNavigate}
    />
  );
}
