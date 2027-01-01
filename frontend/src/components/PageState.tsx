import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button, Center, Loader, Stack, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { loginPath } from '../lib/pendingInvite';

// Full-viewport placeholders shared by every routed page: loading, and a
// message with an optional way out (sign in, go back, ...).

/** A centered spinner while a page's session or data loads. */
export function FullPageLoader() {
  return (
    <Stack component="main" align="center" justify="center" style={{ minHeight: '100svh' }}>
      <Loader color="accent" />
    </Stack>
  );
}

/**
 * A spinner for data still loading inside a page that is already drawn (a
 * Room's Documents, its maps, the setup's Tags...): centered in the page's
 * width with room above and below, like the full-page one, instead of sitting
 * in the top-left corner under the heading (spec 57c, product owner 2026-11-02).
 */
export function SectionLoader() {
  return (
    <Center py={48} w="100%">
      <Loader color="accent" />
    </Center>
  );
}

interface FullPageMessageProps {
  children: ReactNode;
  /** The page's `h1`, above the message, for a page that is nothing but this message. */
  title?: string;
  actionLabel?: string;
  actionTo?: string;
}

/**
 * A centered message, under the page's heading when `title` is given, with a
 * link out when `actionLabel` and `actionTo` are given.
 */
export function FullPageMessage({ children, title, actionLabel, actionTo }: FullPageMessageProps) {
  return (
    <Stack component="main" align="center" justify="center" gap="md" p="md" style={{ minHeight: '100svh' }}>
      {title && (
        <Title order={1} ta="center">
          {title}
        </Title>
      )}
      <Text ta="center">{children}</Text>
      {actionLabel && actionTo && (
        <Button component={Link} to={actionTo}>
          {actionLabel}
        </Button>
      )}
    </Stack>
  );
}

/**
 * The message for a signed-out visitor, with a link to the sign-in page that
 * comes back here afterwards (ticket 85 Decision 13).
 */
export function SignInRequired({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  return (
    <FullPageMessage actionLabel={t('common.goToLogin')} actionTo={loginPath(`${pathname}${search}`)}>
      {children}
    </FullPageMessage>
  );
}
