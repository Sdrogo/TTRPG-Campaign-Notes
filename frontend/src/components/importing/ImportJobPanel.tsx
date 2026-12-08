import { Alert, Anchor, Button, Group, Loader, Progress, Stack, Text } from '@mantine/core';
import { TrailLink } from '../TrailLink';
import { useTranslation } from 'react-i18next';
import { isActiveImportJob, type ImportJob } from '../../lib/documentImport';
import { glossaryEntryHref } from '../../lib/glossary';
import { sectionHref } from '../../lib/landing';
import { sectionName } from '../../lib/landingText';

interface ImportJobPanelProps {
  roomId: string;
  /** The job being followed; undefined until its first read. */
  job: ImportJob | undefined;
  /** Goes back to the first step for more files, once the job is over. */
  onNew: () => void;
}

/**
 * Where the import is (spec 27 Decision 9): running in the background (the
 * dialog can be closed meanwhile), done with the Documents it created or
 * replaced, the maps it created (spec 40) and the Sections of the Room home it
 * wrote (spec 56) and its Glossary entries (spec 79c) as links, and every
 * image, map, Section or entry it skipped, or
 * failed. While its images arrive in blocks it shows how far they got, and at
 * the end how many came across (spec 59).
 */
export function ImportJobPanel({ roomId, job, onNew }: ImportJobPanelProps) {
  const { t } = useTranslation();

  if (job === undefined || isActiveImportJob(job)) {
    return (
      <Stack gap="xs" role="status">
        <Group gap="sm" wrap="nowrap">
          <Loader size="sm" />
          <Text size="sm" fw={500}>
            {t('documentImport.running')}
          </Text>
        </Group>
        {job?.progress?.total ? (
          <>
            <Text size="xs" c="dimmed">
              {t('documentImport.imagesProgress', {
                done: job.progress.done,
                total: job.progress.total,
              })}
            </Text>
            <Progress
              value={(100 * job.progress.done) / job.progress.total}
              size="sm"
              aria-label={t('documentImport.imagesProgressLabel')}
            />
            <Text size="xs" c="dimmed">
              {t('documentImport.imagesProgressHint')}
            </Text>
          </>
        ) : (
          <Text size="xs" c="dimmed">
            {t('documentImport.runningHint')}
          </Text>
        )}
      </Stack>
    );
  }

  if (job.status === 'failed' || job.result === null) {
    return (
      <Stack gap="sm">
        <Alert color="danger" role="alert">
          {t('documentImport.failed')}
        </Alert>
        <Button variant="light" onClick={onNew}>
          {t('documentImport.another')}
        </Button>
      </Stack>
    );
  }

  const {
    created,
    replaced,
    skipped,
    maps,
    skippedMaps,
    sections,
    skippedSections,
    glossary,
    skippedGlossary,
    images,
  } = job.result;
  const documentLinks = (documents: { id: string; name: string }[]) => (
    <Stack gap={2}>
      {documents.map((document) => (
        <Anchor
          key={document.id}
          component={TrailLink}
          to={`/rooms/${roomId}/documents/${document.id}`}
          size="sm"
          style={{ overflowWrap: 'anywhere' }}
        >
          {document.name}
        </Anchor>
      ))}
    </Stack>
  );

  return (
    <Stack gap="sm" role="status">
      <Text size="sm" fw={500}>
        {t('documentImport.done')}
      </Text>
      {images !== null && images.total > 0 && (
        <Text size="xs" c="dimmed">
          {t('documentImport.imagesImported', { stored: images.stored, total: images.total })}
        </Text>
      )}
      {created.length > 0 && (
        <>
          <Text size="xs" c="dimmed">
            {t('documentImport.created', { count: created.length })}
          </Text>
          {documentLinks(created)}
        </>
      )}
      {replaced.length > 0 && (
        <>
          <Text size="xs" c="dimmed">
            {t('documentImport.replaced', { count: replaced.length })}
          </Text>
          {documentLinks(replaced)}
        </>
      )}
      {skipped.length > 0 && (
        <>
          <Text size="xs" c="yellow">
            {t('documentImport.skippedTitle', { count: skipped.length })}
          </Text>
          <Stack gap={2}>
            {skipped.map((item) => (
              <Text key={`${item.documentId}-${item.url}`} size="xs" c="dimmed">
                {t('documentImport.skipped', {
                  document: item.documentName,
                  reason: t(`documentImport.skipReason.${item.reason}`),
                })}
              </Text>
            ))}
          </Stack>
        </>
      )}
      {maps.length > 0 && (
        <>
          <Text size="xs" c="dimmed">
            {t('documentImport.maps.created', { count: maps.length })}
          </Text>
          <Stack gap={2}>
            {maps.map((map) => (
              <Anchor
                key={map.id}
                component={TrailLink}
                to={`/rooms/${roomId}/maps/${map.id}`}
                size="sm"
                style={{ overflowWrap: 'anywhere' }}
              >
                {map.name}
              </Anchor>
            ))}
          </Stack>
        </>
      )}
      {skippedMaps.length > 0 && (
        <>
          <Text size="xs" c="yellow">
            {t('documentImport.maps.skippedTitle', { count: skippedMaps.length })}
          </Text>
          <Stack gap={2}>
            {skippedMaps.map((item, index) => (
              <Text key={`${item.name}-${index}`} size="xs" c="dimmed">
                {t('documentImport.skipped', {
                  document: item.name || t('documentImport.maps.unnamed'),
                  reason: t(`documentImport.maps.skipReason.${item.reason}`),
                })}
              </Text>
            ))}
          </Stack>
        </>
      )}
      {sections.length > 0 && (
        <>
          <Text size="xs" c="dimmed">
            {t('documentImport.sections.written', { count: sections.length })}
          </Text>
          <Stack gap={2}>
            {sections.map((section) => (
              <Anchor
                key={section.id}
                component={TrailLink}
                to={sectionHref(roomId, section)}
                size="sm"
                style={{ overflowWrap: 'anywhere' }}
              >
                {sectionName(section)}
              </Anchor>
            ))}
          </Stack>
        </>
      )}
      {skippedSections.length > 0 && (
        <>
          <Text size="xs" c="yellow">
            {t('documentImport.sections.skippedTitle', { count: skippedSections.length })}
          </Text>
          <Stack gap={2}>
            {skippedSections.map((item, index) => (
              <Text key={`${item.kind}-${index}`} size="xs" c="dimmed">
                {t('documentImport.skipped', {
                  document: sectionName(item),
                  reason: t(`documentImport.sections.skipReason.${item.reason}`),
                })}
              </Text>
            ))}
          </Stack>
        </>
      )}
      {glossary.length > 0 && (
        <>
          <Text size="xs" c="dimmed">
            {t('documentImport.glossary.written')}
          </Text>
          <Stack gap={2}>
            {glossary.map((entry) => (
              <Anchor
                key={entry.id}
                component={TrailLink}
                to={glossaryEntryHref(roomId, entry.id)}
                size="sm"
                style={{ overflowWrap: 'anywhere' }}
              >
                {entry.term}
              </Anchor>
            ))}
          </Stack>
        </>
      )}
      {skippedGlossary.length > 0 && (
        <>
          <Text size="xs" c="yellow">
            {t('documentImport.glossary.skippedTitle')}
          </Text>
          <Stack gap={2}>
            {skippedGlossary.map((item, index) => (
              <Text key={`${item.term}-${index}`} size="xs" c="dimmed">
                {t('documentImport.skipped', {
                  document: item.term,
                  reason: t(`documentImport.glossary.skipReason.${item.reason}`),
                })}
              </Text>
            ))}
          </Stack>
        </>
      )}
      <Button variant="light" onClick={onNew}>
        {t('documentImport.another')}
      </Button>
    </Stack>
  );
}
