import { useState } from 'react';
import { Button, Checkbox, Group, Loader, Modal, SegmentedControl, Stack, Text } from '@mantine/core';
import { EyeSlashIcon, InfoIcon, StarIcon } from '@phosphor-icons/react';
import { Trans, useTranslation } from 'react-i18next';
import { useDocuments } from '../../hooks/useDocuments';
import { useSpotlight, useSpotlightPlayers } from '../../hooks/useBookmarks';
import { targetOf } from '../../lib/bookmarks';
import { displayNameFor, findMember } from '../../lib/members';
import { notifyError, notifySuccess } from '../../lib/notify';
import type { BookmarkTargetProps } from '../../types/bookmark';
import type { Member } from '../../types/member';
import { UserAvatar } from '../UserAvatar';

type SpotlightModalProps = BookmarkTargetProps & {
  roomId: string;
  /** The Document's or map's name. */
  name: string;
  /** Every member of the Room, for the Players' names. */
  members: Member[];
  onClose: () => void;
};

/**
 * The Master's "Metti in evidenza" dialog (ticket #450, UC-38, AC6): for
 * every Player, or the ones checked, the Document goes into their
 * "Spotlighted by the Master" group. Each row names the Player and their
 * Character; a Player who can't see the Document yet is marked "non lo vede
 * ancora", with a note that it waits for them and reveals nothing before
 * (AC15). It never shows what a Player did with an earlier spotlight
 * (AC10). Spotlighting again is always allowed (AC9). A map (`mapId`,
 * ticket #467) works the same way, with its own waiting note. Mounted only
 * while open.
 */
export function SpotlightModal({ roomId, name, members, onClose, ...props }: SpotlightModalProps) {
  const { t } = useTranslation();
  const target = targetOf(props);
  const players = useSpotlightPlayers(roomId, target, true);
  const documents = useDocuments(roomId, true);
  const spotlight = useSpotlight(roomId, target);
  const [mode, setMode] = useState<'all' | 'choose'>('all');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const list = players.data ?? [];
  const targets = mode === 'all' ? list : list.filter((player) => chosen.has(player.userId));
  const waiting = targets.filter((player) => !player.seesDocument);
  const character = (userId: string) =>
    documents.data?.find((document) => document.playedBy === userId)?.name;

  const toggle = (userId: string) =>
    setChosen((ids) => {
      const next = new Set(ids);
      if (!next.delete(userId)) next.add(userId);
      return next;
    });
  const confirm = () =>
    spotlight.mutate(mode === 'all' ? null : targets.map((player) => player.userId), {
      onSuccess: (userIds) => {
        notifySuccess(t('bookmarks.spotlight.done', { count: userIds.length }));
        onClose();
      },
      onError: notifyError,
    });

  return (
    <Modal opened onClose={onClose} title={t('bookmarks.spotlight.title')} centered>
      <Stack gap="md">
        <Text size="sm">
          {/* The group's name in the spotlight gold, as in the design (04-spotlight-master). */}
          <Trans
            i18nKey="bookmarks.spotlight.intro"
            values={{ name }}
            components={{ gold: <span className="spotlight-group-name" /> }}
          />
        </Text>
        {players.isPending ? (
          <Loader color="accent" size="sm" aria-label={t('bookmarks.loading')} />
        ) : players.isError ? (
          <Text size="sm" c="red">
            {t('bookmarks.spotlight.loadFailed')}
          </Text>
        ) : list.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('bookmarks.spotlight.noPlayers')}
          </Text>
        ) : (
          <>
            <SegmentedControl
              fullWidth
              value={mode}
              onChange={(value) => setMode(value as 'all' | 'choose')}
              data={[
                { value: 'all', label: t('bookmarks.spotlight.all') },
                { value: 'choose', label: t('bookmarks.spotlight.choose') },
              ]}
            />
            <Stack gap={0} className="spotlight-players">
              {list.map((player) => {
                const playerName = displayNameFor(members, player.userId);
                const role = character(player.userId);
                return (
                  <Group key={player.userId} gap="sm" wrap="nowrap" className="spotlight-player">
                    <Checkbox
                      aria-label={playerName}
                      checked={mode === 'all' || chosen.has(player.userId)}
                      disabled={mode === 'all'}
                      onChange={() => toggle(player.userId)}
                    />
                    <UserAvatar user={findMember(members, player.userId)} size={26} />
                    <Text size="sm" style={{ flex: 1, minWidth: 0 }} truncate>
                      {playerName}
                    </Text>
                    {player.seesDocument ? (
                      role && (
                        <Text size="xs" c="dimmed" truncate>
                          {role}
                        </Text>
                      )
                    ) : (
                      <Group gap={4} wrap="nowrap">
                        <EyeSlashIcon size={14} aria-hidden="true" />
                        <Text size="xs" c="dimmed">
                          {t('bookmarks.spotlight.notYet')}
                        </Text>
                      </Group>
                    )}
                  </Group>
                );
              })}
            </Stack>
            {waiting.length > 0 && (
              <Group gap="xs" wrap="nowrap" align="flex-start" className="spotlight-waiting">
                <InfoIcon size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                <Text size="xs">
                  {t(target.kind === 'map' ? 'bookmarks.spotlight.waitingMap' : 'bookmarks.spotlight.waiting', {
                    count: waiting.length,
                    names: waiting.map((player) => displayNameFor(members, player.userId)).join(', '),
                  })}
                </Text>
              </Group>
            )}
          </>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            leftSection={<StarIcon size={16} weight="fill" aria-hidden="true" />}
            disabled={targets.length === 0}
            loading={spotlight.isPending}
            onClick={confirm}
          >
            {t('bookmarks.spotlight.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
