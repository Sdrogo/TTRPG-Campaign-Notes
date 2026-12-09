import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Button, Container, Group, Stack, Text } from '@mantine/core';
import { FlaskIcon, PlayIcon, PlusIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { AppHeader } from '../components/AppHeader';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { PageHeading } from '../components/PageHeading';
import { SectionLoader } from '../components/PageState';
import { HomeRooms } from '../components/home/HomeRooms';
import { useAccount } from '../hooks/useAccount';
import { useMyRooms } from '../hooks/useRooms';

interface SignedInHomeProps {
  /** The signed-in user, so each Room card can offer Leave. */
  userId: string;
}

/**
 * `/` once signed in (ticket 85_1, variant B): a greeting, "Crea Stanza", the
 * user's Rooms as the usual Room cards in "as Master" and "as Player" groups,
 * and one line pointing to the Demo. The feature list and the steps are for
 * visitors only.
 */
export function SignedInHome({ userId }: SignedInHomeProps) {
  const { t } = useTranslation();
  const [createOpened, setCreateOpened] = useState(false);
  const account = useAccount(true);
  const myRooms = useMyRooms(true);
  const name = account.data?.displayName;

  return (
    <>
      <AppHeader />
      <Container component="main" size="xl" w="100%" px={{ base: 'sm', sm: 'lg', lg: 'xl' }} py="lg">
        <Stack gap="lg">
          <PageHeading
            title={name ? t('home.greeting', { name }) : t('home.greetingNoName')}
            description={t('home.subtitle')}
            actions={
              <Group gap="xs" wrap="nowrap">
                {/* A plain link: entering the Demo is a full page load (spec 45_2). */}
                <Button component="a" href="/demo" variant="subtle" color="gray" leftSection={<PlayIcon size={16} />} visibleFrom="sm">
                  {t('landing.tryDemo')}
                </Button>
                <Button leftSection={<PlusIcon size={18} />} onClick={() => setCreateOpened(true)}>
                  {t('rooms.create')}
                </Button>
              </Group>
            }
          />

          {myRooms.isLoading && <SectionLoader />}
          {myRooms.isError && <Text c="red">{t('rooms.loadError')}</Text>}
          {myRooms.data && (
            <HomeRooms rooms={myRooms.data} currentUserId={userId} onCreateRoom={() => setCreateOpened(true)} />
          )}

          {myRooms.data && myRooms.data.length > 0 && (
            <Group gap="md" wrap="wrap" className="landing-slim">
              <FlaskIcon size={18} color="var(--text-muted)" aria-hidden="true" />
              <Text c="dimmed" size="sm" style={{ flex: 1, minWidth: 200 }}>
                {t('home.demoLine')}
              </Text>
              <Button component="a" href="/demo" size="xs" variant="default">
                {t('home.openDemo')}
              </Button>
            </Group>
          )}

          <Group component="footer" justify="space-between" className="landing-footer" mt="xl">
            <Text size="sm" c="dimmed">
              {t('app.name')}
            </Text>
            <Anchor component={Link} to="/privacy" size="sm" c="dimmed">
              {t('auth.privacy')}
            </Anchor>
          </Group>
        </Stack>
        <CreateRoomModal opened={createOpened} onClose={() => setCreateOpened(false)} />
      </Container>
    </>
  );
}
