import { useEffect } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Alert, Anchor, Group, Image, Paper, Stack, Text, Title } from '@mantine/core';
import { ArrowLeftIcon, WarningIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { FullPageLoader } from '../components/PageState';
import { PublicTopBar } from '../components/PublicTopBar';
import { SignInButtons } from '../components/SignInButtons';
import { isSafeNextPath, savePendingNext } from '../lib/pendingInvite';

/**
 * `/login` (ticket 85_3): the sign-in page every "Accedi" leads to. It keeps
 * `?next=` for the return from the provider, shows the error the backend
 * reports with `?signInError=1`, and sends a signed-in user straight on.
 */
export function LoginPage() {
  const { t } = useTranslation();
  const { session, loading } = useSession();
  const [params] = useSearchParams();
  const next = params.get('next');
  const failed = params.has('signInError');

  // Saved now (or cleared), since the provider brings the browser back to `/`.
  useEffect(() => {
    savePendingNext(next);
  }, [next]);

  if (loading) {
    return <FullPageLoader />;
  }
  if (session) {
    return <Navigate to={isSafeNextPath(next) ? next : '/'} replace />;
  }

  return (
    <>
      <PublicTopBar withSignIn={false} />
      <Stack component="main" align="center" px="md" py={{ base: 'xl', sm: 56 }}>
        <Paper withBorder radius="md" p="xl" w="100%" maw={420} className="login-panel">
          <Stack gap="md" align="stretch">
            <Stack gap={6} align="center" ta="center">
              <Image src="/favicon.svg" alt="" w={48} h={48} />
              <Title order={1} fz="h2">
                {t('login.title')}
              </Title>
              <Text c="dimmed" size="sm">
                {t('login.intro')}
              </Text>
            </Stack>
            {failed && (
              <Alert color="red" role="alert" icon={<WarningIcon size={18} />}>
                {t('auth.signInFailed')}
              </Alert>
            )}
            <SignInButtons fullWidth />
            <Group justify="space-between" pt="sm" className="login-panel-footer">
              <Anchor component={Link} to="/" size="sm" c="dimmed">
                <Group gap={6} wrap="nowrap" component="span">
                  <ArrowLeftIcon size={14} aria-hidden="true" />
                  {t('login.backHome')}
                </Group>
              </Anchor>
              <Anchor component={Link} to="/privacy" size="sm" c="dimmed">
                {t('auth.privacy')}
              </Anchor>
            </Group>
          </Stack>
        </Paper>
      </Stack>
    </>
  );
}
