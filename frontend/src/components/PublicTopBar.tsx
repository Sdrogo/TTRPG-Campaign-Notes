import { Link } from 'react-router-dom';
import { Box, Button, Group, Image, Title, UnstyledButton } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { LanguageSelector } from './LanguageSelector';

interface PublicTopBarProps {
  /** Whether to offer "Accedi" (not on the sign-in page itself). */
  withSignIn?: boolean;
}

/**
 * The bar a visitor without a session sees (spec 45_1): logo and name (to the
 * landing page), language, and "Accedi" to the sign-in page (ticket 85).
 */
export function PublicTopBar({ withSignIn = true }: PublicTopBarProps) {
  const { t } = useTranslation();
  return (
    <Box component="header" px={{ base: 'sm', sm: 'lg', lg: 'xl' }} py="sm" className="landing-topbar">
      <Group justify="space-between" wrap="nowrap">
        <UnstyledButton component={Link} to="/" aria-label={t('app.name')}>
          <Group gap="xs" wrap="nowrap">
            <Image src="/favicon.svg" alt="" w={32} h={32} />
            <Title order={3} component="span" lineClamp={1}>
              {t('app.name')}
            </Title>
          </Group>
        </UnstyledButton>
        <Group gap="xs" wrap="nowrap">
          <LanguageSelector />
          {withSignIn && (
            <Button component={Link} to="/login" variant="default" size="sm">
              {t('landing.signIn')}
            </Button>
          )}
        </Group>
      </Group>
    </Box>
  );
}
