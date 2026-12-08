import { Link } from 'react-router-dom';
import { Anchor, Box, Button, Container, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import {
  ChatsCircleIcon,
  ExportIcon,
  EyeSlashIcon,
  ListChecksIcon,
  MapTrifoldIcon,
  PlayIcon,
  ScrollIcon,
  SignInIcon,
  SquaresFourIcon,
  TimerIcon,
  UsersThreeIcon,
  type Icon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { PublicTopBar } from '../components/PublicTopBar';
import type { TourStepId } from '../lib/demo/tour';

// `tour`: the step of the Demo's tour that shows the feature (spec 45_3).
const FEATURES: readonly {
  key: 'rooms' | 'sections' | 'documents' | 'visibility' | 'comments' | 'maps' | 'session' | 'clocks' | 'export';
  icon: Icon;
  tour: TourStepId;
}[] = [
  { key: 'rooms', icon: UsersThreeIcon, tour: 'roomLanding' },
  { key: 'documents', icon: ScrollIcon, tour: 'document' },
  { key: 'visibility', icon: EyeSlashIcon, tour: 'visibility' },
  { key: 'comments', icon: ChatsCircleIcon, tour: 'comments' },
  { key: 'maps', icon: MapTrifoldIcon, tour: 'freeMap' },
  { key: 'session', icon: ListChecksIcon, tour: 'sessionZero' },
  { key: 'sections', icon: SquaresFourIcon, tour: 'sections' },
  { key: 'clocks', icon: TimerIcon, tour: 'clocks' },
  { key: 'export', icon: ExportIcon, tour: 'alsoThere' },
];

const STEPS = ['create', 'invite', 'write'] as const;

/** A section title with a fine rule running to the right edge. */
function SectionTitle({ id, children }: { id: string; children: string }) {
  return (
    <Group gap="sm" wrap="nowrap" className="landing-section-title">
      <Title order={2} fz="h4" id={id}>
        {children}
      </Title>
      <Box className="landing-rule" aria-hidden="true" />
    </Group>
  );
}

/**
 * `/` for a visitor (spec 45_1, shortened by ticket 85_2): what Ex Libris is,
 * the Demo, a compact grid of what it does (each entry opens the Demo's tour
 * at its step), how to start, and the way to the sign-in page.
 */
export function LandingPage() {
  const { t } = useTranslation();

  return (
    <>
      <PublicTopBar />
      <Container component="main" size="lg" px={{ base: 'md', sm: 'xl' }} py="xl">
        <Stack gap="xl">
          <Stack component="section" gap="md" className="landing-hero" aria-labelledby="landing-title">
            <Title order={1} id="landing-title" className="landing-hero-title">
              {t('landing.tagline')}
            </Title>
            <Text c="dimmed" maw={620}>
              {t('landing.intro')}
            </Text>
            <Group gap="sm">
              {/* A plain link: entering the Demo is a full page load (spec 45_2). */}
              <Button component="a" href="/demo" leftSection={<PlayIcon size={16} />}>
                {t('landing.tryDemo')}
              </Button>
              <Button component={Link} to="/login" variant="default" leftSection={<SignInIcon size={16} />}>
                {t('landing.signIn')}
              </Button>
            </Group>
          </Stack>

          <Stack component="section" gap="sm" aria-labelledby="landing-features">
            <SectionTitle id="landing-features">{t('landing.featuresTitle')}</SectionTitle>
            <SimpleGrid type="container" cols={{ base: 2, '640px': 3 }} spacing={4} verticalSpacing={4}>
              {FEATURES.map(({ key, icon: FeatureIcon, tour }) => (
                <Anchor
                  key={key}
                  href={`/demo?step=${tour}`}
                  underline="never"
                  c="inherit"
                  className="landing-feature"
                  aria-label={`${t(`landing.features.${key}.title`)}: ${t('landing.seeInDemo')}`}
                >
                  <FeatureIcon size={22} color="var(--text-muted)" aria-hidden="true" />
                  <Stack gap={0} style={{ minWidth: 0 }}>
                    <Text fw={600} ff="var(--font-display)" fz="md">
                      {t(`landing.features.${key}.title`)}
                    </Text>
                    <Text size="sm" c="dimmed" className="landing-feature-text">
                      {t(`landing.features.${key}.short`)}
                    </Text>
                  </Stack>
                </Anchor>
              ))}
            </SimpleGrid>
          </Stack>

          <Stack component="section" gap="sm" aria-labelledby="landing-steps">
            <SectionTitle id="landing-steps">{t('landing.stepsTitle')}</SectionTitle>
            <SimpleGrid component="ol" type="container" cols={{ base: 1, '640px': 3 }} spacing="md" p={0} m={0} className="landing-step-list">
              {STEPS.map((step, index) => (
                <Group component="li" key={step} gap="sm" wrap="nowrap" align="baseline">
                  <Text className="landing-step-number" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </Text>
                  <Text size="sm">{t(`landing.steps.${step}`)}</Text>
                </Group>
              ))}
            </SimpleGrid>
          </Stack>

          <Group className="landing-slim" gap="md" wrap="wrap">
            <SignInIcon size={18} color="var(--text-muted)" aria-hidden="true" />
            <Text c="dimmed" size="sm" style={{ flex: 1 }}>
              {t('landing.readyToStart')}
            </Text>
            <Button component={Link} to="/login" size="xs">
              {t('landing.signIn')}
            </Button>
          </Group>

          {/* The privacy notice is readable before signing in (spec 31_3). */}
          <Group component="footer" justify="space-between" className="landing-footer">
            <Text size="sm" c="dimmed">
              {t('app.name')}
            </Text>
            <Anchor component={Link} to="/privacy" size="sm" c="dimmed">
              {t('auth.privacy')}
            </Anchor>
          </Group>
        </Stack>
      </Container>
    </>
  );
}
