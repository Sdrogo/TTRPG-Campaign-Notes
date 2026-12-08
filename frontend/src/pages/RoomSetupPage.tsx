import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Button, Grid, Paper, Stack, Tabs, Text, Title } from '@mantine/core';
import { DownloadSimpleIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useMembers } from '../hooks/useMembers';
import { useMainItems } from '../hooks/useMainItems';
import { useTags } from '../hooks/useTags';
import { useRoom } from '../hooks/useRooms';
import { FullPageLoader, FullPageMessage, SignInRequired, SectionLoader } from '../components/PageState';
import { ExportRoomModal } from '../components/ExportRoomModal';
import { PageLayout } from '../components/PageLayout';
import { MemberManagement } from '../components/setup/MemberManagement';
import { TagsSection } from '../components/setup/TagsSection';
import { DeleteRoomSection } from '../components/setup/DeleteRoomSection';
import { DefaultVisibilitySection } from '../components/setup/DefaultVisibilitySection';
import { RoomNameSection } from '../components/setup/RoomNameSection';
import { RoomImageSection } from '../components/setup/RoomImageSection';
import { VisibilityHistory } from '../components/setup/VisibilityHistory';
import { PageHeading } from '../components/PageHeading';

/**
 * `/rooms/:roomId/setup` (spec 11): the Room's setup, reachable only by an
 * Administrator or the Master of that Room - everyone else gets a message
 * instead (the backend enforces the same on every write). Two tabs: Settings,
 * for Administrators only, holds the member management that used to be its
 * own page, the Room's image (spec 26), its default visibility (spec 22), the one Tags section
 * (spec 25c: the Grouping that orders the Documents page and every Tag, to
 * create, rename and delete) and the Room's deletion (spec 13); History, for both, the visibility history (spec 22).
 */
export function RoomSetupPage() {
  const { t } = useTranslation();
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { session, loading: sessionLoading } = useSession();
  const signedIn = Boolean(session) && Boolean(roomId);
  const members = useMembers(roomId ?? '', signedIn);
  const currentMember = members.data?.find((m) => m.userId === session?.user.id);
  const isAdmin = currentMember?.isAdmin ?? false;
  const isMaster = currentMember?.role === 'master';
  const tags = useTags(roomId ?? '', isAdmin);
  const mainItems = useMainItems(roomId ?? '', isAdmin);
  const room = useRoom(roomId ?? '', isAdmin);
  const [exportOpened, setExportOpened] = useState(false);

  if (!roomId) {
    return null;
  }

  if (sessionLoading) {
    return <FullPageLoader />;
  }

  if (!session) {
    return <SignInRequired>{t('setup.signInRequired')}</SignInRequired>;
  }

  if (members.isError) {
    return (
      <FullPageMessage actionLabel={t('common.backToMyRooms')} actionTo="/rooms">
        {t('setup.loadError')}
      </FullPageMessage>
    );
  }

  if (!members.data) {
    return <FullPageLoader />;
  }

  if (!isAdmin && !isMaster) {
    return (
      <FullPageMessage actionLabel={t('common.backToMyRooms')} actionTo="/rooms">
        {t('setup.adminOnly')}
      </FullPageMessage>
    );
  }

  return (
    <PageLayout backTo={`/rooms/${roomId}`} backLabel={t('roomLanding.home')} roomId={roomId} showIndex>
      <PageHeading
        crumbs={room.data && [{ label: room.data.name, to: `/rooms/${roomId}` }]}
        title={t('setup.title')}
        actions={
          <Button
            variant="default"
            leftSection={<DownloadSimpleIcon size={18} />}
            onClick={() => setExportOpened(true)}
          >
            {t('export.action')}
          </Button>
        }
      />
      <ExportRoomModal
        opened={exportOpened}
        onClose={() => setExportOpened(false)}
        roomId={roomId}
      />

      <Tabs defaultValue={isAdmin ? 'settings' : 'history'} keepMounted={false}>
        <Tabs.List mb="lg">
          {isAdmin && <Tabs.Tab value="settings">{t('setup.tabs.settings')}</Tabs.Tab>}
          <Tabs.Tab value="history">{t('setup.tabs.history')}</Tabs.Tab>
        </Tabs.List>
        {isAdmin && (
          <Tabs.Panel value="settings">
            <Stack gap="md">
              {/* Members beside the Room image and default visibility from `lg`, stacked below. */}
              <Grid gap="md" align="stretch">
                <Grid.Col span={{ base: 12, lg: 6 }}>
                  <Paper withBorder radius="md" p="md" h="100%">
                    <Stack gap="sm">
                      <Title order={2} fz="h3" style={{ fontFamily: 'var(--font-display)' }}>
                        {t('members.title')}
                      </Title>
                      <MemberManagement
                        roomId={roomId}
                        members={members.data}
                        currentUserId={session.user.id}
                        onLeft={() => navigate('/rooms')}
                      />
                    </Stack>
                  </Paper>
                </Grid.Col>

                {room.data && (
                  <Grid.Col span={{ base: 12, lg: 6 }}>
                    <Paper withBorder radius="md" p="md" h="100%">
                      <Stack gap="lg">
                        <RoomNameSection key={room.data.name} roomId={roomId} name={room.data.name} />
                        <RoomImageSection roomId={roomId} imageUrl={room.data.imageUrl} />
                        <DefaultVisibilitySection roomId={roomId} value={room.data.defaultVisibility} />
                      </Stack>
                    </Paper>
                  </Grid.Col>
                )}
              </Grid>

              {(tags.isLoading || mainItems.isLoading || room.isLoading) && <SectionLoader />}
              {(tags.isError || mainItems.isError || room.isError) && (
                <Text c="red">{t('setup.loadError')}</Text>
              )}
              {tags.data && mainItems.data && room.data && (
                <TagsSection
                  roomId={roomId}
                  tags={tags.data}
                  items={mainItems.data}
                />
              )}

              {room.data && (
                <DeleteRoomSection
                  roomId={roomId}
                  roomName={room.data.name}
                  onDeleted={() => navigate('/rooms')}
                />
              )}
            </Stack>
          </Tabs.Panel>
        )}
        <Tabs.Panel value="history">
          <VisibilityHistory roomId={roomId} members={members.data} />
        </Tabs.Panel>
      </Tabs>
    </PageLayout>
  );
}

/** Keeps old `/rooms/:roomId/members` links working now that setup replaced that page. */
export function RoomMembersRedirect() {
  const { roomId } = useParams<{ roomId: string }>();
  return <Navigate to={`/rooms/${roomId}/setup`} replace />;
}
