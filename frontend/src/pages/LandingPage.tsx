import { lazy, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Anchor, Box, Button, Container, Group, SimpleGrid, Stack, Table, Text, Title, VisuallyHidden } from '@mantine/core';
import {
  ChatsCircleIcon,
  CheckIcon,
  CrownSimpleIcon,
  ExportIcon,
  EyeSlashIcon,
  ListChecksIcon,
  MapTrifoldIcon,
  MinusIcon,
  PlayIcon,
  ScrollIcon,
  SignInIcon,
  SquaresFourIcon,
  TimerIcon,
  UserIcon,
  UsersThreeIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { PublicTopBar } from '../components/PublicTopBar';
import type { TourStepId } from '../lib/demo/tour';

// The live preview carries the Demo's sample data: its own chunk, so the rest
// of the page doesn't wait for it.
const LandingPreview = lazy(() =>
  import('../components/landing/LandingPreview').then((m) => ({ default: m.LandingPreview })),
);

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

/** A reason of a role's column, with its two keys: its bold title and the muted line under it. */
function reason<R extends 'master' | 'player', N extends string>(role: R, name: N) {
  return { name, title: `landing.roles.${role}.${name}.title`, text: `landing.roles.${role}.${name}.text` } as const;
}

const ROLES = [
  {
    key: 'master',
    icon: CrownSimpleIcon,
    reasons: [reason('master', 'secrets'), reason('master', 'viewAs'), reason('master', 'onePlace'), reason('master', 'print')],
  },
  {
    key: 'player',
    icon: UserIcon,
    reasons: [reason('player', 'notes'), reason('player', 'discuss'), reason('player', 'find'), reason('player', 'invite')],
  },
] as const;

const TOOLS = ['doc', 'chat', 'wiki'] as const;

/** One cell of the comparison: yes, no or partly, its word, and an optional line under it. */
type Mark = readonly [
  'y' | 'n' | 'p',
  'yes' | 'no' | 'byHand' | 'perPage' | 'partly' | 'linksByHand' | 'inMargin',
  (
    | 'everyoneReadsAll'
    | 'channelPerSecret'
    | 'notPerParagraph'
    | 'perItem'
    | 'copyPaste'
    | 'rewrite'
    | 'markedRevealed'
    | 'lostScrolling'
    | 'mentionsMaps'
    | 'farFromNotes'
    | 'inCharacter'
    | 'fourStyles'
  )?,
];

// Rows: what a group needs; cells: a shared document, a group chat, a wiki, Ex Libris.
const COMPARISON: readonly {
  row: 'see' | 'reveal' | 'linked' | 'discuss' | 'print';
  cells: readonly [Mark, Mark, Mark, Mark];
}[] = [
  { row: 'see', cells: [['n', 'no', 'everyoneReadsAll'], ['p', 'byHand', 'channelPerSecret'], ['p', 'perPage', 'notPerParagraph'], ['y', 'yes', 'perItem']] },
  { row: 'reveal', cells: [['n', 'no', 'copyPaste'], ['p', 'byHand', 'rewrite'], ['n', 'no'], ['y', 'yes', 'markedRevealed']] },
  { row: 'linked', cells: [['p', 'linksByHand'], ['n', 'no', 'lostScrolling'], ['y', 'yes'], ['y', 'yes', 'mentionsMaps']] },
  { row: 'discuss', cells: [['p', 'inMargin'], ['y', 'yes', 'farFromNotes'], ['p', 'partly'], ['y', 'yes', 'inCharacter']] },
  { row: 'print', cells: [['p', 'partly'], ['n', 'no'], ['n', 'no'], ['y', 'yes', 'fourStyles']] },
];

const MARK_ICONS = { y: CheckIcon, n: XIcon, p: MinusIcon } as const;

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

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Stack component="section" gap="md" aria-labelledby={id}>
      <SectionTitle id={id}>{title}</SectionTitle>
      {children}
    </Stack>
  );
}

/** "Per il Master" and "Per i Player", side by side from 640px, of equal weight. */
function Roles() {
  const { t } = useTranslation();
  return (
    <SimpleGrid type="container" cols={{ base: 1, '640px': 2 }} spacing="xl">
      {ROLES.map(({ key, icon: RoleIcon, reasons }) => (
        <Stack key={key} gap="sm" className="landing-role">
          <Group gap="xs" wrap="nowrap">
            <RoleIcon size={22} color="var(--text-muted)" aria-hidden="true" />
            <Title order={3} fz="h3">
              {t(`landing.roles.${key}.title`)}
            </Title>
          </Group>
          <Text c="dimmed" size="sm">
            {t(`landing.roles.${key}.lead`)}
          </Text>
          <Stack component="ol" gap="sm" p={0} m={0} className="landing-role-list">
            {reasons.map(({ name, title, text }, index) => (
              <Group component="li" key={name} gap="sm" wrap="nowrap" align="baseline">
                <Text className="landing-step-number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </Text>
                {/* The title on its own line: in no language does it run into the text. */}
                <Stack gap={2} style={{ minWidth: 0 }}>
                  <Text size="sm" fw={700}>
                    {t(title)}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {t(text)}
                  </Text>
                </Stack>
              </Group>
            ))}
          </Stack>
        </Stack>
      ))}
    </SimpleGrid>
  );
}

function MarkCell({ mark: [kind, word, note] }: { mark: Mark }) {
  const { t } = useTranslation();
  const MarkIcon = MARK_ICONS[kind];
  return (
    <Stack gap={0}>
      <Group gap={6} wrap="nowrap" className={`landing-mark-${kind}`}>
        <MarkIcon size={14} aria-hidden="true" />
        <Text size="sm" inherit>
          {t(`landing.compare.marks.${word}`)}
        </Text>
      </Group>
      {note && (
        <Text size="xs" c="dimmed">
          {t(`landing.compare.notes.${note}`)}
        </Text>
      )}
    </Stack>
  );
}

/**
 * "Invece di…": a table from `sm`, one card per tool and one for Ex Libris on
 * a phone. Only one of the two is displayed, so a screen reader reads one.
 */
function Comparison() {
  const { t } = useTranslation();
  const appName = t('app.name');
  return (
    <>
      <Box visibleFrom="sm" className="landing-cmp-wrap">
        <Table className="landing-cmp" verticalSpacing="sm" horizontalSpacing="md">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>
                <VisuallyHidden>{t('landing.compare.need')}</VisuallyHidden>
              </Table.Th>
              {TOOLS.map((tool) => (
                <Table.Th key={tool} scope="col">
                  {t(`landing.compare.tools.${tool}`)}
                </Table.Th>
              ))}
              <Table.Th scope="col" className="landing-us">
                <Text ff="var(--font-display)" fw={600} fz="lg" inherit>
                  {appName}
                </Text>
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {COMPARISON.map(({ row, cells }) => (
              <Table.Tr key={row}>
                <Table.Th scope="row">
                  <Text size="sm" fw={500}>
                    {t(`landing.compare.rows.${row}`)}
                  </Text>
                </Table.Th>
                {cells.map((mark, index) => (
                  <Table.Td key={index} className={index === TOOLS.length ? 'landing-us' : undefined}>
                    <MarkCell mark={mark} />
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Box>
      <Stack hiddenFrom="sm" gap="sm" data-testid="landing-compare-cards">
        {TOOLS.map((tool) => (
          <Box key={tool} className="landing-slim">
            <Text size="xs" c="dimmed">
              {t('landing.compare.insteadOf')}
            </Text>
            <Title order={3} fz="h4">
              {t(`landing.compare.tools.${tool}`)}
            </Title>
            <Text size="sm" c="dimmed">
              {t(`landing.compare.cards.${tool}`)}
            </Text>
          </Box>
        ))}
        <Box className="landing-slim landing-us">
          <Title order={3} fz="h4">
            {appName}
          </Title>
          <Text size="sm">{t('landing.compare.cards.us')}</Text>
        </Box>
      </Stack>
    </>
  );
}

function Features() {
  const { t } = useTranslation();
  return (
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
  );
}

/**
 * The live preview's place while its chunk loads: about as tall as the
 * preview (`.landing-preview-loading`), so the page doesn't jump, and named
 * and busy for assistive technology.
 */
export function LandingPreviewLoading() {
  const { t } = useTranslation();
  return (
    <Box
      component="section"
      className="landing-preview landing-preview-loading"
      aria-busy="true"
      aria-label={t('landing.preview.loading')}
    />
  );
}

/**
 * `/` for a visitor (ticket #459, direction A "Archivio"): a hero with the
 * message and "Prova la demo" next to a live preview of the Demo, then who it
 * is for, how it compares with a shared document, a chat and a wiki, what it
 * does (each entry opens the Demo's tour at its step), one way to sign in,
 * and the footer.
 */
export function LandingPage() {
  const { t } = useTranslation();

  return (
    <>
      <PublicTopBar />
      <Container component="main" size="lg" px={{ base: 'md', sm: 'xl' }} py="xl">
        <Stack gap="xl">
          <Box component="section" className="landing-hero landing-hero-split" aria-labelledby="landing-title">
            <Stack gap="md" style={{ minWidth: 0 }}>
              <Title order={1} id="landing-title" className="landing-hero-title">
                {t('landing.tagline')}
              </Title>
              <Text c="dimmed" fz="lg" maw={520}>
                {t('landing.intro')}
              </Text>
              <Group gap="sm">
                {/* A plain link: entering the Demo is a full page load (spec 45_2). */}
                {/* Large text (20px bold): the accent's 3:1 is enough for it (WCAG 1.4.3). */}
                <Button component="a" href="/demo" size="lg" fw={700} leftSection={<PlayIcon size={18} />}>
                  {t('landing.tryDemo')}
                </Button>
                <Text size="sm" c="dimmed">
                  {t('landing.demoNote')}
                </Text>
              </Group>
            </Stack>
            <Stack gap={6} style={{ minWidth: 0 }}>
              <Suspense fallback={<LandingPreviewLoading />}>
                <LandingPreview />
              </Suspense>
              <Text size="xs" c="dimmed">
                {t('landing.preview.hint')}
              </Text>
            </Stack>
          </Box>

          <Section id="landing-roles" title={t('landing.roles.title')}>
            <Roles />
          </Section>
          <Section id="landing-compare" title={t('landing.compare.title')}>
            <Comparison />
          </Section>
          <Section id="landing-features" title={t('landing.featuresTitle')}>
            <Features />
          </Section>

          {/* The page's one sign-in call besides the top bar (AC10). */}
          <Group component="section" className="landing-slim" gap="md" wrap="wrap" aria-labelledby="landing-start">
            <Stack gap={0} className="landing-cta-text">
              <Title order={2} fz="h3" id="landing-start">
                {t('landing.cta.title')}
              </Title>
              <Text c="dimmed" size="sm">
                {t('landing.cta.text')}
              </Text>
            </Stack>
            <Button
              component={Link}
              to="/login"
              size="lg"
              fw={700}
              leftSection={<SignInIcon size={18} />}
              className="landing-cta-button"
            >
              {t('landing.cta.button')}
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
