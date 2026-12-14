import { useState } from 'react';
import { Anchor, Button, Checkbox, Divider, Group, Loader, Modal, Radio, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useAddHighlight, useDocumentHighlight, useRemoveHighlight } from '../../hooks/useBookmarks';
import { notifyError, notifySuccess } from '../../lib/notify';
import { memberDisplayName } from '../../lib/members';
import type { Member } from '../../types/member';

interface HighlightModalProps {
  roomId: string;
  documentId: string;
  documentName: string;
  /** Every member of the Room; the Players are offered. */
  members: Member[];
  onClose: () => void;
}

/**
 * The Master's "Metti in evidenza" (ticket 90 Decision 12): to every Player who sees the
 * Document ("Tutti i giocatori", the default) or to the ones picked, where a Player who
 * can't see it is shown greyed out. It lists for whom it is in evidence now, with "Togli
 * evidenza" for each or for all. What a Player then does with the bookmark is never shown.
 * Mounted only while open.
 */
export function HighlightModal({ roomId, documentId, documentName, members, onClose }: HighlightModalProps) {
  const { t } = useTranslation();
  const state = useDocumentHighlight(roomId, documentId, true);
  const add = useAddHighlight(roomId, documentId);
  const remove = useRemoveHighlight(roomId, documentId);
  const [mode, setMode] = useState<'all' | 'chosen'>('all');
  const [chosen, setChosen] = useState<string[]>([]);
  const players = members.filter((m) => m.role === 'player');
  const eligible = new Set(state.data?.eligibleUserIds ?? []);
  const highlighted = players.filter((p) => state.data?.highlightedUserIds.includes(p.userId));

  const submit = () =>
    add.mutate(mode === 'all' ? null : chosen, {
      onSuccess: () => {
        notifySuccess(t('bookmarks.highlight.done'));
        onClose();
      },
      onError: notifyError,
    });

  return (
    <Modal opened onClose={onClose} title={t('bookmarks.highlight.title', { name: documentName })} centered>
      {state.isPending ? (
        <Loader size="sm" />
      ) : (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {t('bookmarks.highlight.intro')}
          </Text>
          {eligible.size === 0 ? (
            <Text size="sm">{t('bookmarks.highlight.noPlayers')}</Text>
          ) : (
            <Radio.Group value={mode} onChange={(value) => setMode(value === 'chosen' ? 'chosen' : 'all')}>
              <Stack gap={6}>
                <Radio value="all" label={t('bookmarks.highlight.all')} />
                <Radio value="chosen" label={t('bookmarks.highlight.choose')} />
              </Stack>
            </Radio.Group>
          )}
          {mode === 'chosen' && eligible.size > 0 && (
            <Checkbox.Group value={chosen} onChange={setChosen} aria-label={t('bookmarks.highlight.choose')}>
              <Stack gap={6} pl="lg">
                {players.map((player) => (
                  <Checkbox
                    key={player.userId}
                    value={player.userId}
                    disabled={!eligible.has(player.userId)}
                    label={memberDisplayName(player)}
                    description={eligible.has(player.userId) ? undefined : t('bookmarks.highlight.cannotSee')}
                  />
                ))}
              </Stack>
            </Checkbox.Group>
          )}
          <Divider />
          {highlighted.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t('bookmarks.highlight.none')}
            </Text>
          ) : (
            <Stack gap={4}>
              <Text size="sm">
                {t('bookmarks.highlight.currentFor', { names: highlighted.map(memberDisplayName).join(', ') })}
              </Text>
              <Group gap="sm">
                {highlighted.map((player) => (
                  <Anchor
                    key={player.userId}
                    component="button"
                    type="button"
                    size="xs"
                    onClick={() => remove.mutate(player.userId, { onError: notifyError })}
                  >
                    {t('bookmarks.highlight.removeFor', { name: memberDisplayName(player) })}
                  </Anchor>
                ))}
                {highlighted.length > 1 && (
                  <Anchor
                    component="button"
                    type="button"
                    size="xs"
                    c="red"
                    onClick={() => remove.mutate(null, { onError: notifyError })}
                  >
                    {t('bookmarks.highlight.removeAll')}
                  </Anchor>
                )}
              </Group>
            </Stack>
          )}
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={add.isPending}
              disabled={eligible.size === 0 || (mode === 'chosen' && chosen.length === 0)}
              onClick={submit}
            >
              {t('bookmarks.highlight.submit')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
