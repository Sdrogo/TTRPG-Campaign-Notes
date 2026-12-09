import { Button, Divider, Grid, Group, Text, TextInput } from '@mantine/core';
import { Link } from 'react-router-dom';
import { ChartBarIcon, EnvelopeSimpleIcon, SignOutIcon } from '@phosphor-icons/react';
import { useSession } from '../hooks/useSession';
import { isDemoMode } from '../lib/demo/demoMode';
import {
  useAccount,
  useImportAvatar,
  useRemoveAvatar,
  useSignOut,
  useUpdateProfile,
  useUploadAvatar,
} from '../hooks/useAccount';
import { toProfilePatch } from '../lib/profile';
import { notifyError, notifySuccess } from '../lib/notify';
import { FullPageLoader, FullPageMessage, SignInRequired } from '../components/PageState';
import { PageLayout } from '../components/PageLayout';
import { AccountSection } from '../components/account/AccountSection';
import { AvatarEditor, type AvatarAction } from '../components/account/AvatarEditor';
import { ProfileForm } from '../components/account/ProfileForm';
import { FriendsSection } from '../components/account/FriendsSection';
import { RoomInvitationsSection } from '../components/account/RoomInvitationsSection';
import { RevealsSection } from '../components/account/RevealsSection';
import { SpeechSection } from '../components/account/SpeechSection';
import { GlossarySection } from '../components/account/GlossarySection';
import { ColorPaletteSection } from '../components/account/ColorPaletteSection';
import { DocumentLayoutSection } from '../components/account/DocumentLayoutSection';
import { ApiKeysSection } from '../components/account/ApiKeysSection';
import { PrivacySection } from '../components/account/PrivacySection';
import type { AccountProfile } from '../types/profile';
import { useTranslation } from 'react-i18next';
import { PageHeading } from '../components/PageHeading';

/**
 * `/account`: the signed-in user's profile (name, pronouns, description,
 * avatar), their Friends and Room invitations from Friends (spec 18), what
 * the Master revealed to them (spec 22), the read-aloud voice (spec 30),
 * sign-out, and their personal data: download and account deletion (spec 31).
 */
export function AccountPage() {
  const { t } = useTranslation();
  const { session, loading: sessionLoading } = useSession();

  if (sessionLoading) {
    return <FullPageLoader />;
  }

  if (!session) {
    return <SignInRequired>{t('account.signInRequired')}</SignInRequired>;
  }

  // The Demo's user has no account to manage (spec 45_2).
  if (isDemoMode()) {
    return (
      <FullPageMessage actionLabel={t('common.backToMyRooms')} actionTo="/rooms">
        {t('demo.accountNotice')}
      </FullPageMessage>
    );
  }

  return <AccountLoader />;
}

function AccountLoader() {
  const { t } = useTranslation();
  const account = useAccount(true);

  if (account.isLoading) {
    return <FullPageLoader />;
  }

  if (account.isError || !account.data) {
    return (
      <FullPageMessage actionLabel={t('common.backToMyRooms')} actionTo="/rooms">
        {t('account.loadError')}
      </FullPageMessage>
    );
  }

  return <AccountContent profile={account.data} />;
}

function AccountContent({ profile }: { profile: AccountProfile }) {
  const { t } = useTranslation();
  const updateProfile = useUpdateProfile();
  const uploadAvatar = useUploadAvatar();
  const importAvatar = useImportAvatar();
  const removeAvatar = useRemoveAvatar();
  const signOut = useSignOut();

  const avatarPending: AvatarAction | null = uploadAvatar.isPending
    ? 'upload'
    : importAvatar.isPending
      ? 'import'
      : removeAvatar.isPending
        ? 'remove'
        : null;

  return (
    <PageLayout backTo="/rooms" backLabel={t('common.myRooms')}>
      <PageHeading title={t('account.title')} description={t('account.subtitle')} />

      {/* Invitations waiting for an answer come first; the section is only
          there while some are. */}
      <RoomInvitationsSection />
      <RevealsSection />

      {/* Full-width cards like the Document page; on wide screens the
          avatar sits beside the form and the email beside sign-out, so the
          fields don't stretch across the whole card. */}
      <AccountSection title={t('account.profile.title')} description={t('account.profile.description')}>
        <Grid gap={{ base: 'md', md: 'xl' }}>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <AvatarEditor
              user={profile}
              pending={avatarPending}
              onUpload={(file) => uploadAvatar.mutate(file, { onError: notifyError })}
              onImportUrl={(url) => importAvatar.mutate(url, { onError: notifyError })}
              onRemove={() => removeAvatar.mutate(undefined, { onError: notifyError })}
            />
            <Divider hiddenFrom="md" mt="md" />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 8 }}>
            <ProfileForm
              profile={profile}
              saving={updateProfile.isPending}
              onSubmit={(values, onDone) =>
                updateProfile.mutate(toProfilePatch(values), {
                  onSuccess: (saved) => {
                    onDone(saved);
                    notifySuccess(t('account.profile.saved'));
                  },
                  onError: notifyError,
                })
              }
            />
          </Grid.Col>
        </Grid>
      </AccountSection>

      <FriendsSection />

      <SpeechSection />
      <GlossarySection />

      <ColorPaletteSection value={profile.colorPalette} />
      <DocumentLayoutSection value={profile.documentLayout} />
      <ApiKeysSection />

      <AccountSection title={t('account.access.title')}>
        <Grid gap={{ base: 'md', md: 'xl' }} align="flex-end">
          <Grid.Col span={{ base: 12, md: 8, lg: 9 }}>
            <TextInput
              label={t('account.access.email')}
              description={t('account.access.emailDescription')}
              value={profile.email ?? ''}
              placeholder={t('account.access.noEmail')}
              leftSection={<EnvelopeSimpleIcon size={18} aria-hidden="true" />}
              readOnly
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4, lg: 3 }}>
            <Group justify="space-between" wrap="nowrap" gap="sm">
              <Text size="sm" c="dimmed">
                {t('account.access.signOutDescription')}
              </Text>
              <Button
                variant="outline"
                color="gray"
                leftSection={<SignOutIcon size={18} />}
                loading={signOut.isPending}
                onClick={() => signOut.mutate(undefined, { onError: notifyError })}
                style={{ flexShrink: 0 }}
              >
                {t('account.access.signOut')}
              </Button>
            </Group>
          </Grid.Col>
        </Grid>
      </AccountSection>

      {profile.appAdmin && (
        <AccountSection title={t('account.admin.title')} description={t('account.admin.description')}>
          <Group>
            <Button component={Link} to="/admin" variant="light" leftSection={<ChartBarIcon size={18} />}>
              {t('account.admin.open')}
            </Button>
          </Group>
        </AccountSection>
      )}

      <PrivacySection />
    </PageLayout>
  );
}
