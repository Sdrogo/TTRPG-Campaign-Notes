import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Badge, Box, Button, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { ArchiveIcon, ArrowRightIcon, CrownIcon, FlaskIcon, LinkIcon, PlusIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { RoomCard } from '../RoomCard';
import { ROOM_COLUMNS } from '../../pages/RoomsPage';
import { sortByRecent } from '../../lib/recentRooms';
import type { MyRoom, RoomRole } from '../../types/room';

/** Room cards per role before "All Rooms" (ticket 85 Decision 4, variant B). */
export const CARDS_PER_ROLE = 6;

interface HomeRoomsProps {
  rooms: MyRoom[];
  currentUserId: string;
  onCreateRoom: () => void;
}

interface RoleGroupProps {
  role: RoomRole;
  rooms: MyRoom[];
  /** Every Room of the user, for "All Rooms (n)". */
  total: number;
  currentUserId: string;
}

/** One role's Rooms as the usual Room cards, last opened first, at most `CARDS_PER_ROLE`. */
function RoleGroup({ role, rooms, total, currentUserId }: RoleGroupProps) {
  const { t } = useTranslation();
  const headingId = `home-rooms-${role}`;
  const RoleIcon = role === 'master' ? CrownIcon : UsersThreeIcon;
  return (
    <Stack component="section" gap="sm" aria-labelledby={headingId}>
      <Group gap="xs" wrap="nowrap">
        <RoleIcon size={20} aria-hidden="true" />
        <Title order={2} fz="h4" id={headingId}>
          {t(`home.rooms.as.${role}`)}
        </Title>
        <Badge variant="outline" color="gray" size="sm" aria-label={t('home.rooms.count', { count: rooms.length })}>
          {rooms.length}
        </Badge>
        <Box className="landing-rule" aria-hidden="true" />
        {rooms.length > CARDS_PER_ROLE && (
          <Anchor component={Link} to="/rooms" size="sm" c="dimmed">
            <Group gap={6} wrap="nowrap" component="span">
              {t('home.rooms.all', { n: total })}
              <ArrowRightIcon size={14} aria-hidden="true" />
            </Group>
          </Anchor>
        )}
      </Group>
      <SimpleGrid type="container" cols={ROOM_COLUMNS} spacing="lg">
        {rooms.slice(0, CARDS_PER_ROLE).map((myRoom) => (
          <RoomCard key={myRoom.room.id} myRoom={myRoom} currentUserId={currentUserId} />
        ))}
      </SimpleGrid>
    </Stack>
  );
}

/** What a user with no Room can do: create one, or join with the Master's link (Decision 7). */
function NoRooms({ onCreateRoom }: { onCreateRoom: () => void }) {
  const { t } = useTranslation();
  const choice = (icon: ReactNode, title: string, text: string, action: ReactNode) => (
    <Paper withBorder radius="md" p="md" className="home-rooms-choice">
      <Stack gap="xs" align="flex-start">
        <Group gap={8} wrap="nowrap">
          {icon}
          <Title order={3} fz="h4">
            {title}
          </Title>
        </Group>
        <Text size="sm" c="dimmed">
          {text}
        </Text>
        {action}
      </Stack>
    </Paper>
  );
  return (
    <Paper withBorder radius="md" component="section" aria-labelledby="home-rooms-title">
      <Stack gap="md" p="md">
        <Title order={2} fz="h3" id="home-rooms-title">
          {t('home.rooms.title')}
        </Title>
        <Text c="dimmed">{t('home.rooms.emptyLead')}</Text>
        <SimpleGrid type="container" cols={{ base: 1, '560px': 2 }} spacing="md">
          {choice(
            <CrownIcon size={20} aria-hidden="true" />,
            t('home.rooms.emptyMasterTitle'),
            t('home.rooms.emptyMasterText'),
            <Button size="xs" leftSection={<PlusIcon size={14} />} onClick={onCreateRoom}>
              {t('rooms.create')}
            </Button>,
          )}
          {choice(
            <UsersThreeIcon size={20} aria-hidden="true" />,
            t('home.rooms.emptyPlayerTitle'),
            t('home.rooms.emptyPlayerText'),
            <Badge variant="outline" color="gray" leftSection={<LinkIcon size={12} />}>
              {t('home.rooms.emptyPlayerHint')}
            </Badge>,
          )}
        </SimpleGrid>
      </Stack>
      <Group gap={8} className="home-rooms-footer" wrap="wrap">
        <FlaskIcon size={16} aria-hidden="true" />
        <Text size="sm" c="dimmed" style={{ flex: 1 }}>
          {t('home.rooms.emptyDemo')}
        </Text>
        {/* A plain link: entering the Demo is a full page load (spec 45_2). */}
        <Button component="a" href="/demo" size="xs" variant="default">
          {t('home.demoGuided')}
        </Button>
      </Group>
    </Paper>
  );
}

/**
 * The user's Rooms on the home page (ticket 85_1, variant B chosen on
 * 2026-12-09): the Room cards of My Rooms, unchanged, in two groups "as
 * Master" and "as Player", last opened first, archived ones only counted;
 * the two ways to start when there is none.
 */
export function HomeRooms({ rooms, currentUserId, onCreateRoom }: HomeRoomsProps) {
  const { t } = useTranslation();
  if (rooms.length === 0) return <NoRooms onCreateRoom={onCreateRoom} />;

  const active = sortByRecent(
    rooms.filter((myRoom) => myRoom.room.status !== 'archived'),
    (myRoom) => myRoom.room.id,
    (myRoom) => myRoom.room.name,
  );
  const archived = rooms.length - active.length;
  const groups = (['master', 'player'] as const)
    .map((role) => ({ role, rooms: active.filter((myRoom) => myRoom.role === role) }))
    .filter((group) => group.rooms.length > 0);

  return (
    <Stack gap="xl">
      {groups.map((group) => (
        <RoleGroup
          key={group.role}
          role={group.role}
          rooms={group.rooms}
          total={rooms.length}
          currentUserId={currentUserId}
        />
      ))}
      {groups.length === 0 && <Text c="dimmed">{t('home.rooms.onlyArchived')}</Text>}
      {archived > 0 && (
        <Group gap={8} wrap="nowrap" className="landing-slim">
          <ArchiveIcon size={16} color="var(--text-muted)" aria-hidden="true" />
          <Text size="sm" c="dimmed" style={{ flex: 1 }}>
            {t('home.rooms.archived', { count: archived })}
          </Text>
          <Anchor component={Link} to="/rooms" size="sm" c="dimmed">
            {t('home.rooms.showArchived')}
          </Anchor>
        </Group>
      )}
    </Stack>
  );
}
