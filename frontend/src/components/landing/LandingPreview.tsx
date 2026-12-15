import { useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { ActionIcon, Badge, Box, Button, Group, Image, SegmentedControl, Stack, Text, Tooltip } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ArrowCounterClockwiseIcon, EyeIcon, GraphIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { VisibilityBadge } from '../VisibilityBadge';
import { RevealedBadge } from '../RevealedBadge';
import { MarkdownText } from '../mentions/MarkdownText';
import { DocumentMentionsContext } from '../../hooks/useDocumentMentions';
import { currentLanguage } from '../../i18n';
import { demoData, type DemoNote } from '../../lib/demo/demoData';
import { landingPreview } from '../../lib/demo/landingPreview';

// The description's first two blocks (its opening paragraph and the list of
// ties): enough to read as the real Document without making the hero tall.
const DESCRIPTION_BLOCKS: [number, number] = [0, 2];

/** Below this width "Ricomincia" is an icon, so it stays on the switch's row. */
const PHONE = '(max-width: 48em)';

/**
 * A live piece of the Demo on the landing page (ticket #459): the Document
 * layout of the sample Room's "Hoshino Mirai", seen as the Master or as one
 * of the two Players, with the Master's Reveal. It only reads `demoData`:
 * no request, and the Demo stays off. A remount (a reload) starts over.
 */
export function LandingPreview() {
  const { t } = useTranslation();
  const language = currentLanguage();
  const preview = useMemo(() => landingPreview(demoData(language)), [language]);
  const { document, master, players, sharedNotes, secretNote } = preview;
  const [viewer, setViewer] = useState(master.id);
  const [revealed, setRevealed] = useState(false);
  const secretTitle = useRef<HTMLParagraphElement>(null);
  const phone = useMediaQuery(PHONE, false, { getInitialValueInEffect: false });

  const asMaster = viewer === master.id;
  const reveal = () => {
    setRevealed(true);
    // The Reveal button goes away: keep the keyboard on the Note it revealed.
    secretTitle.current?.focus();
  };
  const reset = () => {
    setViewer(master.id);
    setRevealed(false);
  };

  const names = { master: master.name, player: players[0].name, note: secretNote.title };
  let status: string;
  if (asMaster) {
    status = revealed
      ? t('landing.preview.status.masterRevealed', names)
      : t('landing.preview.status.master', names);
  } else {
    const player = players.find((p) => p.id === viewer)!.name;
    if (revealed) {
      status = t('landing.preview.status.playerRevealed', { ...names, player, revealed: t('reveal.revealed') });
    } else if (viewer === players[0].id) {
      status = t('landing.preview.status.player', { ...names, shared: sharedNotes[0].title });
    } else {
      status = t('landing.preview.status.playerSame', { ...names, player, other: players[0].name });
    }
  }

  // The preview's titles are styled text, not headings: the page's outline
  // is its own sections, not the sample Document's (ticket #459 review).
  const noteHeading = (note: DemoNote, extra: ReactNode, ref?: Ref<HTMLParagraphElement>) => (
    <Group gap="xs" wrap="wrap">
      <Text ref={ref} tabIndex={ref ? -1 : undefined} fz="h4" fw={700} lh={1.3} className="landing-preview-heading">
        {note.title}
      </Text>
      {extra}
    </Group>
  );

  const restart = t('landing.preview.restart');

  return (
    <Box
      component="section"
      className="landing-preview"
      aria-label={t('landing.preview.label', { name: document.name })}
    >
      <Group className="landing-preview-bar" gap="xs" wrap="wrap">
        <Text size="sm" c="dimmed" id="landing-preview-as" visibleFrom="xs">
          {t('demo.viewAs')}
        </Text>
        <SegmentedControl
          size="xs"
          aria-labelledby="landing-preview-as"
          value={viewer}
          onChange={setViewer}
          data={[
            { value: master.id, label: t('roles.master') },
            ...players.map((player) => ({ value: player.id, label: player.name })),
          ]}
        />
        {phone ? (
          <Tooltip label={restart}>
            <ActionIcon size="lg" variant="subtle" color="gray" onClick={reset} aria-label={restart} ml="auto">
              <ArrowCounterClockwiseIcon size={18} aria-hidden="true" />
            </ActionIcon>
          </Tooltip>
        ) : (
          <Button
            size="xs"
            variant="subtle"
            color="gray"
            leftSection={<ArrowCounterClockwiseIcon size={14} aria-hidden="true" />}
            onClick={reset}
            ml="auto"
          >
            {restart}
          </Button>
        )}
      </Group>

      <DocumentMentionsContext value={preview.mentions}>
        <Box className="landing-preview-doc">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Text className="landing-preview-kicker" size="xs" c="dimmed" tt="uppercase" fw={600}>
                {preview.roomName} › {t('documents.title')}
              </Text>
              <Text fz="h2" fw={700} lh={1.2} className="landing-preview-heading">
                {document.name}
              </Text>
              <Text c="dimmed" ff="var(--font-display)" fz="lg">
                {document.subtitle}
              </Text>
            </Stack>
            <VisibilityBadge visibility={document.visibility} size="sm" />
          </Group>
          <Box className="landing-preview-cols">
            <Stack gap="sm" style={{ minWidth: 0 }}>
              <Group gap={8}>
                {preview.tagNames.map((name) => (
                  <Text key={name} size="sm" c="var(--accent-primary)">
                    #{name}
                  </Text>
                ))}
              </Group>
              <MarkdownText text={document.description} blocks={DESCRIPTION_BLOCKS} linked={false} fz="sm" />
              <Box className="landing-preview-rule" />
              {sharedNotes.map((note) => (
                <Stack key={note.id} gap={4}>
                  {noteHeading(
                    note,
                    <>
                      {asMaster && <VisibilityBadge visibility={note.visibility} size="xs" />}
                      {note.relational_link && (
                        <Badge size="xs" variant="light" color="gray" leftSection={<GraphIcon size={14} aria-hidden="true" />}>
                          {t('notes.relationalLink')}
                        </Badge>
                      )}
                    </>,
                  )}
                  <MarkdownText text={note.description} linked={false} fz="sm" />
                </Stack>
              ))}
              {(asMaster || revealed) && (
                <Stack
                  gap={4}
                  className={asMaster ? undefined : 'landing-preview-revealed'}
                  data-testid="landing-preview-secret"
                >
                  {noteHeading(
                    secretNote,
                    asMaster ? (
                      <>
                        <VisibilityBadge visibility={revealed ? 'room' : secretNote.visibility} size="xs" />
                        {!revealed && (
                          <Button
                            size="compact-xs"
                            color="orange"
                            variant="light"
                            onClick={reveal}
                            aria-label={t('reveal.actionLabel', { name: secretNote.title })}
                          >
                            {t('reveal.action')}
                          </Button>
                        )}
                      </>
                    ) : (
                      <RevealedBadge size="xs" />
                    ),
                    secretTitle,
                  )}
                  <MarkdownText text={secretNote.description} linked={false} fz="sm" />
                </Stack>
              )}
            </Stack>
            <Image src={document.image} alt="" className="landing-preview-portrait" />
          </Box>
        </Box>
      </DocumentMentionsContext>

      <Group className="landing-preview-caption" gap="xs" wrap="nowrap">
        <EyeIcon size={16} color="var(--text-muted)" aria-hidden="true" style={{ flexShrink: 0 }} />
        <Text size="sm" c="dimmed" role="status" aria-live="polite">
          {status}
        </Text>
      </Group>
    </Box>
  );
}
