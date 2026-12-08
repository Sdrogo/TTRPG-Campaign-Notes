import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Badge, Box, Button, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import {
  ArchiveIcon,
  ArrowRightIcon,
  CaretRightIcon,
  CrownIcon,
  FlaskIcon,
  LinkIcon,
  PlusIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { sortByRecent } from '../../lib/recentRooms';
import type { MyRoom, RoomRole } from '../../types/room';

/** Rows per column before "+ n more" (ticket 85 Decision 4); fewer on a phone, by CSS. */
export const ROWS_PER_ROLE = 5;
/** Rows shown below `sm`: the rest of the first five hide there (`.home-room-row-extra`). */
const ROWS_ON_PHONE = 3;

interface HomeRoomsCardProps {
  rooms: MyRoom[];
  onCreateRoom: () => void;
}

/** One Room: thumbnail, name, game system, Admin badge; the whole row opens its home. */
function RoomRow({ myRoom, extra }: { myRoom: MyRoom; extra: boolean }) {
  const { t } = useTranslation();
  const { room, isAdmin } = myRoom;
  return (
    <Box
      component={Link}
      to={`/rooms/${room.id}`}
      className={extra ? 'home-room-row home-room-row-extra' : 'home-room-row'}
    >
      {room.imageUrl ? (
        <img src={room.imageUrl} alt="" className="home-room-thumb" loading="lazy" />
      ) : (
        <span className="home-room-thumb home-room-thumb-initial" aria-hidden="true">
          {room.name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <Stack gap={0} style={{ minWidth: 0 }}>
        <Text className="home-room-name" truncate>
          {room.name}
        </Text>
        {room.gameSystem && (
          <Text size="sm" c="dimmed" truncate>
            {room.gameSystem}
          </Text>
        )}
      </Stack>
      <span>
        {isAdmin && (
          <Badge color="gray" variant="outline" size="sm">
            {t('roles.admin')}
          </Badge>
        )}
      </span>
      <CaretRightIcon size={16} color="var(--text-muted)" aria-hidden="true" />
    </Box>
  );
}

/** The Rooms of one role, last opened first, at most `ROWS_PER_ROLE`. */
function RoleColumn({ role, rooms }: { role: RoomRole; rooms: MyRoom[] }) {
  const { t } = useTranslation();
  const shown = rooms.slice(0, ROWS_PER_ROLE);
  const hiddenOnPhone = Math.max(0, rooms.length - ROWS_ON_PHONE);
  const hidden = rooms.length - shown.length;
  const headingId = `home-rooms-${role}`;
  const RoleIcon = role === 'master' ? CrownIcon : UsersThreeIcon;
  return (
    <Stack component="section" gap={2} className="home-rooms-column" aria-labelledby={headingId}>
      <Group gap={8} px={8} pb={6} wrap="nowrap">
        <RoleIcon size={16} aria-hidden="true" />
        <Text id={headingId} size="xs" fw={600} tt="uppercase" c="dimmed" className="home-rooms-role">
          {t(`home.rooms.as.${role}`)}
        </Text>
        <Badge variant="outline" color="gray" size="sm" aria-label={t('home.rooms.count', { count: rooms.length })}>
          {rooms.length}
        </Badge>
      </Group>
      {shown.map((myRoom, index) => (
        <RoomRow key={myRoom.room.id} myRoom={myRoom} extra={index >= ROWS_ON_PHONE} />
      ))}
      {hidden > 0 && (
        <Anchor component={Link} to="/rooms" size="sm" c="dimmed" px={8} pt={4} className="home-rooms-more">
          {t('home.rooms.more', { count: hidden })}
        </Anchor>
      )}
      {hiddenOnPhone > 0 && (
        <Anchor component={Link} to="/rooms" size="sm" c="dimmed" px={8} pt={4} className="home-rooms-more-phone">
          {t('home.rooms.more', { count: hiddenOnPhone })}
        </Anchor>
      )}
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
    <Stack gap="md" p="md">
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
  );
}

/**
 * "Le tue Stanze" on the home page (ticket 85_1): the user's Rooms in use,
 * split into "as Master" and "as Player" (side by side when the card is wide
 * enough), last opened first, archived ones only counted; the two ways to
 * start when there is none.
 */
export function HomeRoomsCard({ rooms, onCreateRoom }: HomeRoomsCardProps) {
  const { t } = useTranslation();
  const active = sortByRecent(
    rooms.filter((myRoom) => myRoom.room.status !== 'archived'),
    (myRoom) => myRoom.room.id,
    (myRoom) => myRoom.room.name,
  );
  const archived = rooms.length - active.length;
  const columns = (['master', 'player'] as const)
    .map((role) => ({ role, rooms: active.filter((myRoom) => myRoom.role === role) }))
    .filter((column) => column.rooms.length > 0);

  return (
    <Paper withBorder radius="md" className="home-rooms" aria-labelledby="home-rooms-title" component="section">
      <Group justify="space-between" wrap="nowrap" className="home-rooms-header">
        <Title order={2} fz="h3" id="home-rooms-title">
          {t('home.rooms.title')}
        </Title>
        {rooms.length > 0 && (
          <Anchor component={Link} to="/rooms" size="sm">
            <Group gap={6} wrap="nowrap" component="span">
              {t('home.rooms.all', { n: rooms.length })}
              <ArrowRightIcon size={14} aria-hidden="true" />
            </Group>
          </Anchor>
        )}
      </Group>
      {rooms.length === 0 ? (
        <NoRooms onCreateRoom={onCreateRoom} />
      ) : (
        <Box className="home-rooms-columns" data-columns={columns.length}>
          {columns.map((column) => (
            <RoleColumn key={column.role} role={column.role} rooms={column.rooms} />
          ))}
          {columns.length === 0 && (
            <Text c="dimmed" size="sm" p="md">
              {t('home.rooms.onlyArchived')}
            </Text>
          )}
        </Box>
      )}
      {archived > 0 && (
        <Group gap={8} className="home-rooms-footer" wrap="nowrap">
          <ArchiveIcon size={16} aria-hidden="true" />
          <Text size="sm" c="dimmed" style={{ flex: 1 }}>
            {t('home.rooms.archived', { count: archived })}
          </Text>
          <Anchor component={Link} to="/rooms" size="sm" c="dimmed">
            {t('home.rooms.showArchived')}
          </Anchor>
        </Group>
      )}
      {rooms.length === 0 && (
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
      )}
    </Paper>
  );
}
