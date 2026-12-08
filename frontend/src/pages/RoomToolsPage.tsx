import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Box, Button, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import {
  CopyIcon,
  DownloadSimpleIcon,
  FileArrowUpIcon,
  MagicWandIcon,
  SignOutIcon,
  TagIcon,
  UploadSimpleIcon,
  UserPlusIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useMembers } from '../hooks/useMembers';
import { useRoom } from '../hooks/useRooms';
import { useReadOnly } from '../hooks/useViewAs';
import { FullPageLoader, SectionLoader, SignInRequired } from '../components/PageState';
import { PageLayout } from '../components/PageLayout';
import { PageHeading } from '../components/PageHeading';
import { DuplicateRoomModal } from '../components/DuplicateRoomModal';
import { ExportRoomModal } from '../components/ExportRoomModal';
import { ImportDocumentsModal } from '../components/importing/ImportDocumentsModal';
import { InviteModal } from '../components/InviteModal';
import { LeaveRoomModal } from '../components/LeaveRoomModal';
import { GenerateMentionsModal } from '../components/mentions/GenerateMentionsModal';
import { MapImportModal } from '../components/maps/MapImportModal';
import { canCreateDocuments } from '../lib/roomPermissions';
import { useBackState } from '../lib/backNav';

/**
 * `/rooms/:roomId/tools`: the Room's tools on one page (ticket 84 Decision 9),
 * in four cards: Import, Export, Contents and Room. Each row opens the same
 * dialog its other entry points open, and shows only to whoever may use it.
 */
export function RoomToolsPage() {
  const { t } = useTranslation();
  const { roomId } = useParams<{ roomId: string }>();
  const { session, loading } = useSession();

  if (!roomId) return null;
  if (loading) return <FullPageLoader />;
  if (!session) return <SignInRequired>{t('documents.signInRequired')}</SignInRequired>;
  return <RoomToolsContent roomId={roomId} currentUserId={session.user.id} />;
}

type Dialog = 'importDocuments' | 'importMap' | 'export' | 'mentions' | 'invite' | 'duplicate' | 'leave';

interface ToolRow {
  key: string;
  icon: ReactNode;
  label: string;
  description: string;
  /** The button's own word ("Importa", "Apri"…). */
  button: string;
  onClick?: () => void;
  to?: string;
  danger?: boolean;
  hidden?: boolean;
}

function RoomToolsContent({ roomId, currentUserId }: { roomId: string; currentUserId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const backState = useBackState();
  const room = useRoom(roomId, true);
  const members = useMembers(roomId, true);
  const readOnly = useReadOnly();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);
  const me = members.data?.find((member) => member.userId === currentUserId);
  const writable = Boolean(me) && !readOnly;
  const isMaster = writable && me?.role === 'master';
  const isAdmin = writable && Boolean(me?.isAdmin);
  const canCreate = writable && canCreateDocuments(me, room.data);

  const cards: { key: string; title: string; rows: ToolRow[] }[] = [
    {
      key: 'import',
      title: t('actions.groups.import'),
      rows: [
        {
          key: 'importDocuments',
          icon: <UploadSimpleIcon size={22} />,
          label: t('documentImport.action'),
          description: t('actions.describe.importDocuments'),
          button: t('tools.import'),
          onClick: () => setDialog('importDocuments'),
          hidden: !canCreate,
        },
        {
          key: 'importMap',
          icon: <FileArrowUpIcon size={22} />,
          label: t('maps.import.button'),
          description: t('actions.describe.importGeographicMap'),
          button: t('tools.import'),
          onClick: () => setDialog('importMap'),
          hidden: !canCreate,
        },
      ],
    },
    {
      key: 'export',
      title: t('actions.groups.export'),
      rows: [
        {
          key: 'export',
          icon: <DownloadSimpleIcon size={22} />,
          label: t('export.title'),
          description: t('actions.describe.exportRoom'),
          button: t('tools.export'),
          onClick: () => setDialog('export'),
        },
      ],
    },
    {
      key: 'contents',
      title: t('actions.groups.contents'),
      rows: [
        {
          key: 'mentions',
          icon: <MagicWandIcon size={22} />,
          label: t('mentionSuggestions.action'),
          description: t('actions.describe.generateMentions'),
          button: t('tools.open'),
          onClick: () => setDialog('mentions'),
          hidden: !writable,
        },
        {
          key: 'tags',
          icon: <TagIcon size={22} />,
          label: t('tools.tags'),
          description: t('tools.describe.tags'),
          button: t('tools.open'),
          to: `/rooms/${roomId}/setup`,
          hidden: !isAdmin && !isMaster,
        },
      ],
    },
    {
      key: 'room',
      title: t('actions.groups.room'),
      rows: [
        {
          key: 'invite',
          icon: <UserPlusIcon size={22} />,
          label: t('rooms.invite'),
          description: t('tools.describe.invite'),
          button: t('rooms.invite'),
          onClick: () => setDialog('invite'),
          hidden: !isAdmin,
        },
        {
          key: 'duplicate',
          icon: <CopyIcon size={22} />,
          label: t('rooms.duplicate.action'),
          description: t('tools.describe.duplicate'),
          button: t('rooms.duplicate.action'),
          onClick: () => setDialog('duplicate'),
          hidden: !isMaster,
        },
        {
          key: 'leave',
          icon: <SignOutIcon size={22} />,
          label: t('common.leave'),
          description: t('tools.describe.leave'),
          button: t('common.leave'),
          onClick: () => setDialog('leave'),
          danger: true,
          hidden: !writable,
        },
      ],
    },
  ];
  const shown = cards
    .map((card) => ({ ...card, rows: card.rows.filter((row) => !row.hidden) }))
    .filter((card) => card.rows.length > 0);

  return (
    <PageLayout backTo={`/rooms/${roomId}`} backLabel={t('roomLanding.home')} roomId={roomId} showIndex index={{ current: 'tools' }}>
      <PageHeading
        crumbs={room.data && [{ label: room.data.name, to: `/rooms/${roomId}` }]}
        title={t('tools.title')}
        description={t('tools.description')}
      />
      {(room.isPending || members.isPending) && <SectionLoader />}
      {room.data && members.data && (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          {shown.map((card) => (
            <Paper key={card.key} withBorder radius="md" p="md" component="section" aria-labelledby={`tools-${card.key}`}>
              <Title order={2} fz="h4" id={`tools-${card.key}`} mb="sm">
                {card.title}
              </Title>
              <Stack gap="sm">
                {card.rows.map((row) => (
                  <Group key={row.key} wrap="nowrap" gap="sm" align="center">
                    <Box c={row.danger ? 'danger' : 'dimmed'} style={{ display: 'flex', flexShrink: 0 }} aria-hidden="true">
                      {row.icon}
                    </Box>
                    <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
                      <Text fw={600}>{row.label}</Text>
                      <Text size="sm" c="dimmed">
                        {row.description}
                      </Text>
                    </Stack>
                    {row.to ? (
                      <Button component={Link} to={row.to} state={backState} variant="default" aria-label={row.label}>
                        {row.button}
                      </Button>
                    ) : (
                      <Button
                        variant={row.danger ? 'outline' : 'default'}
                        color={row.danger ? 'danger' : undefined}
                        onClick={row.onClick}
                        aria-label={row.label}
                      >
                        {row.button}
                      </Button>
                    )}
                  </Group>
                ))}
              </Stack>
            </Paper>
          ))}
        </SimpleGrid>
      )}
      {room.data && members.data && (
        <>
          {canCreate && (
            <ImportDocumentsModal opened={dialog === 'importDocuments'} onClose={close} roomId={roomId} />
          )}
          {dialog === 'importMap' && (
            <MapImportModal
              roomId={roomId}
              members={members.data}
              creatorId={currentUserId}
              defaultVisibility={room.data.defaultVisibility}
              onClose={close}
              onImported={(created) => void navigate(`/rooms/${roomId}/maps/${created.id}`)}
            />
          )}
          <ExportRoomModal opened={dialog === 'export'} onClose={close} roomId={roomId} />
          {dialog === 'mentions' && <GenerateMentionsModal roomId={roomId} documentId={null} onClose={close} />}
          {isAdmin && <InviteModal opened={dialog === 'invite'} onClose={close} roomId={roomId} />}
          {isMaster && (
            <DuplicateRoomModal opened={dialog === 'duplicate'} onClose={close} roomId={roomId} roomName={room.data.name} />
          )}
          <LeaveRoomModal
            opened={dialog === 'leave'}
            onClose={close}
            onLeft={() => void navigate('/rooms')}
            roomId={roomId}
            roomName={room.data.name}
            currentUserId={currentUserId}
            isAdmin={isAdmin}
          />
        </>
      )}
    </PageLayout>
  );
}
