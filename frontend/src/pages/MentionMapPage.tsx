import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Box, Group, Stack, Text, Title } from '@mantine/core';
import { ActionsMenu } from '../components/ActionsMenu';
import { Crumbs } from '../components/PageHeading';
import { useRoom } from '../hooks/useRooms';
import { useMediaQuery } from '@mantine/hooks';
import { GearIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useDocument } from '../hooks/useDocuments';
import { mentionMapQueryKey, useMentionMap, useSaveMentionCards } from '../hooks/useMentionMap';
import { useMapEvents } from '../hooks/useMapEvents';
import { useBoardAutosave, type SaveState } from '../hooks/useBoardAutosave';
import { useReadOnly } from '../hooks/useViewAs';
import { toMentionBody } from '../lib/maps';
import { FullPageLoader, FullPageMessage, SignInRequired } from '../components/PageState';
import { PageLayout } from '../components/PageLayout';
import { MapBoard } from '../components/maps/MapBoard';
import { SplitToggle } from '../components/maps/SplitToggle';
import { SaveErrorLine } from '../components/maps/SaveErrorLine';
import { useSideDocument } from '../hooks/useSideDocument';
import { MentionMapModal } from '../components/maps/MentionMapModal';
import type { Board, MentionMap } from '../types/map';

/** Mantine's `sm` breakpoint: below it a map is read-only (spec 28 Decision 13). */
const WIDE_ENOUGH = '(min-width: 48em)';

/**
 * `/rooms/:roomId/documents/:documentId/mention-map`: a Document's mention map
 * full page (spec 36 Decision 12). Its creator and the Master move and recolor
 * cards on a screen at least `sm` wide, saved shortly after each change the
 * way a free map is (spec 43: only what changed, laid over whatever arrives
 * meanwhile), and change its depth, copy or delete it from the settings. It
 * follows the Room stream like a free map (spec 52).
 */
export function MentionMapPage() {
  const { t } = useTranslation();
  const { roomId, documentId } = useParams<{ roomId: string; documentId: string }>();
  const { session, loading } = useSession();

  if (!roomId || !documentId) return null;
  if (loading) return <FullPageLoader />;
  if (!session) return <SignInRequired>{t('maps.signInRequired')}</SignInRequired>;
  return <MentionMapContent roomId={roomId} documentId={documentId} />;
}

function MentionMapContent({ roomId, documentId }: { roomId: string; documentId: string }) {
  const { t } = useTranslation();
  const document = useDocument(roomId, documentId, true);
  const live = useMapEvents(roomId, undefined, mentionMapQueryKey(roomId, documentId));
  const map = useMentionMap(roomId, documentId, live.fallback);
  const back = `/rooms/${roomId}/documents/${documentId}`;

  if (document.isPending || map.isPending) return <FullPageLoader />;
  if (live.gone || document.isError || map.isError || !map.data) {
    return (
      <FullPageMessage actionLabel={t('maps.mention.backToDocument')} actionTo={back}>
        {map.isError ? t('maps.mention.loadError') : t('maps.notFound')}
      </FullPageMessage>
    );
  }
  return (
    <MentionMapEditor
      key={map.data.id}
      roomId={roomId}
      documentName={document.data.name}
      map={map.data}
    />
  );
}

function MentionMapEditor({
  roomId,
  documentName,
  map,
}: {
  roomId: string;
  documentName: string;
  map: MentionMap;
}) {
  const { t } = useTranslation();
  const readOnly = useReadOnly();
  const wide = useMediaQuery(WIDE_ENOUGH, true);
  const split = useSideDocument();
  // While the split is open, a click on a card shows its Document there (spec 37).
  const manage = map.canManage && !readOnly;
  const editable = manage && wide;
  const [settingsOpened, setSettingsOpened] = useState(false);
  const room = useRoom(roomId, true);
  const autosave = useBoardAutosave<Board, MentionMap>(
    { groups: map.groups, cards: map.cards, arrows: map.arrows },
    map.revision,
    useSaveMentionCards(roomId, map.documentId),
    toMentionBody,
    (saved) => ({ groups: saved.groups, cards: saved.cards, arrows: saved.arrows }),
    map.documentId,
    map.canManage,
  );
  const { saveState } = autosave;

  const status: Record<SaveState, string | null> = {
    idle: null,
    pending: t('maps.unsaved'),
    saving: t('maps.saving'),
    saved: t('maps.saved'),
    // The error has a line of its own under the title row (ticket #486).
    error: null,
  };

  return (
    <PageLayout allowEmptySide
      backTo={`/rooms/${roomId}/documents/${map.documentId}`}
      backLabel={t('maps.mention.backToDocument')}
      roomId={roomId}
    >
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Stack gap={0} style={{ minWidth: 0 }}>
          {/* Ticket 84 Decision 6: the way up, as on every other Room page. */}
          <Crumbs
            crumbs={[
              ...(room.data ? [{ label: room.data.name, to: `/rooms/${roomId}` }] : []),
              { label: t('documents.title'), to: `/rooms/${roomId}/documents` },
            ]}
          />
          <Title order={1} fz="h2" style={{ fontFamily: 'var(--font-display)' }}>
            {documentName}
          </Title>
          <Text size="sm" c="dimmed">
            {t('maps.mention.title')}
          </Text>
        </Stack>
        <Group gap="xs" wrap="nowrap">
          {status[saveState] && (
            <Text size="sm" c="dimmed" role="status">
              {status[saveState]}
            </Text>
          )}
          <SplitToggle />
          {/* Ticket 84 Decision 8: the same Actions menu as every map page. */}
          <ActionsMenu
            aria-label={t('maps.actions', { name: documentName })}
            groups={[
              {
                key: 'map',
                label: t('actions.groups.map'),
                items: [
                  {
                    key: 'settings',
                    label: t('maps.settings'),
                    description: t('actions.describe.mentionMapSettings'),
                    icon: <GearIcon size={18} />,
                    onClick: () => setSettingsOpened(true),
                    hidden: !manage,
                  },
                ],
              },
            ]}
          />
        </Group>
      </Group>
      {saveState === 'error' && (
        <SaveErrorLine message={autosave.error?.message || t('maps.saveError')} onRetry={autosave.retry} />
      )}
      {manage && !wide && (
        <Text size="sm" c="dimmed">
          {t('maps.readOnlyOnPhone')}
        </Text>
      )}
      {map.documentsLeftOut > 0 && (
        <Text size="sm" c="dimmed">
          {t('maps.mention.leftOut', { number: map.documentsLeftOut })}
        </Text>
      )}
      <Box data-split-anchor>
        <MapBoard
          roomId={roomId}
          board={autosave.value}
          editable={editable}
          isMaster={false}
          documents={[]}
          tags={[]}
          onChange={autosave.change}
          // On a phone a Document opens under the map.
          onSelectDocument={split.open}
          mode="mention"
        />
      </Box>
      {settingsOpened && (
        <MentionMapModal
          roomId={roomId}
          documentId={map.documentId}
          documentName={documentName}
          map={map}
          onClose={() => setSettingsOpened(false)}
        />
      )}
    </PageLayout>
  );
}
