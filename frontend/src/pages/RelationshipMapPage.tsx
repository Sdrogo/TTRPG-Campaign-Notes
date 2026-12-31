import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Badge, Box, Button, Group, Modal, Paper, Stack, Text, Title, Tooltip } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  DownloadSimpleIcon,
  GearIcon,
  MapTrifoldIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../hooks/useSession';
import { useDocuments } from '../hooks/useDocuments';
import { useDeleteMap, useMap, useSaveBoard, useUpdateMap } from '../hooks/useMaps';
import { useExportMap, useGeoMap, useSaveGeo, useSetLabelSize } from '../hooks/useGeoMap';
import { useMapEvents } from '../hooks/useMapEvents';
import { useMembers } from '../hooks/useMembers';
import { useTags } from '../hooks/useTags';
import { useReadOnly } from '../hooks/useViewAs';
import { FullPageLoader, FullPageMessage, SignInRequired } from '../components/PageState';
import { SplitToggle } from '../components/maps/SplitToggle';
import { SaveErrorLine } from '../components/maps/SaveErrorLine';
import { PageLayout } from '../components/PageLayout';
import { VisibilityBadge } from '../components/VisibilityBadge';
import { ActionsMenu, type ActionItem } from '../components/ActionsMenu';
import { BookmarkButton } from '../components/bookmarks/BookmarkButton';
import { SpotlightButton } from '../components/bookmarks/SpotlightButton';
import { Crumbs } from '../components/PageHeading';
import { useRoom } from '../hooks/useRooms';
import { MapBoard } from '../components/maps/MapBoard';
import { MapLegendDialog } from '../components/maps/MapLegendDialog';
import { legendOf } from '../components/maps/MapLegend';
import { isPlaceSide, parsePlaceSide, placeSide, useSideDocument } from '../hooks/useSideDocument';
import { MapFormModal } from '../components/maps/MapFormModal';
import { GeographicBoard } from '../components/maps/GeographicBoard';
import { GeoMapDialog } from '../components/maps/GeoMapDialog';
import { PlaceSidePane } from '../components/maps/PlaceSidePane';
import { BottomSheet } from '../components/maps/BottomSheet';
import { DocumentSidePane } from '../components/documents/DocumentSidePane';
import type { GeoBoard, GeoMapDetail } from '../types/geoMap';
import type { Board, RelationshipMap, RelationshipMapDetail } from '../types/map';
import { toBoardBody } from '../lib/maps';
import { setOwnLabelSize } from '../lib/geoLabelSize';
import { placeOfDocument, toGeoBody, type GeoItemRef } from '../lib/geoMaps';
import { notifyError } from '../lib/notify';
import { ApiError } from '../lib/apiClient';
import { useBoardHistory } from '../hooks/useBoardHistory';
import { useBoardAutosave, type SaveState } from '../hooks/useBoardAutosave';

export { SAVE_DELAY_MS } from '../hooks/useBoardAutosave';

/** Mantine's `sm` breakpoint: below it a map is read-only (Decision 13). */
const WIDE_ENOUGH = '(min-width: 48em)';

/**
 * `/rooms/:roomId/maps/:mapId`: one map, full page: a free board (spec 28)
 * or a geographic map (spec 38). Its creator and the Master edit it on a
 * screen at least `sm` wide, and so does every member who sees it once it is
 * unlocked (spec 42); it saves itself shortly after each change and says so.
 */
export function RelationshipMapPage() {
  const { t } = useTranslation();
  const { roomId, mapId } = useParams<{ roomId: string; mapId: string }>();
  const { session, loading } = useSession();

  if (!roomId || !mapId) return null;
  if (loading) return <FullPageLoader />;
  if (!session) return <SignInRequired>{t('maps.signInRequired')}</SignInRequired>;
  return <MapContent roomId={roomId} mapId={mapId} currentUserId={session.user.id} />;
}

/** Whether a read failed because the map is gone or now hidden from the viewer. */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function MapContent({
  roomId,
  mapId,
  currentUserId,
}: {
  roomId: string;
  mapId: string;
  currentUserId: string;
}) {
  // Read again on the Room stream's events (spec 52), every few seconds
  // while it is down: a free map's board comes with the map, a geographic
  // map's content from `.../geo`.
  const live = useMapEvents(roomId, mapId);
  const map = useMap(roomId, mapId, true, live.fallback);
  const geographic = map.data?.kind === 'geographic';
  const geo = useGeoMap(roomId, mapId, geographic, live.fallback);

  // A refresh that fails keeps the map drawn: only a first read that fails,
  // a deleted map or one now hidden from the viewer (404) shows the error.
  if (live.gone || (map.isError && (!map.data || isNotFound(map.error)))) {
    return <MapNotFound roomId={roomId} />;
  }
  if (geographic && geo.isError && !geo.data) return <MapNotFound roomId={roomId} />;
  if (!map.data || (geographic && !geo.data)) return <FullPageLoader />;
  if (geographic) {
    return <GeoMapEditor key={map.data.id} roomId={roomId} map={geo.data!} currentUserId={currentUserId} />;
  }
  return <MapEditor key={map.data.id} roomId={roomId} map={map.data} currentUserId={currentUserId} />;
}

function MapNotFound({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  return (
    <FullPageMessage actionLabel={t('maps.backToMaps')} actionTo={`/rooms/${roomId}/maps`}>
      {t('maps.notFound')}
    </FullPageMessage>
  );
}

/** Who looks at the map, and whether they may change it here. */
function useMapAccess(roomId: string, map: RelationshipMap, currentUserId: string) {
  const readOnly = useReadOnly();
  const wide = useMediaQuery(WIDE_ENOUGH, true);
  const split = useSideDocument();
  const members = useMembers(roomId, true);
  const me = members.data?.find((member) => member.userId === currentUserId);
  return {
    readOnly,
    wide,
    split,
    members,
    isMaster: me?.role === 'master' && !readOnly,
    editable: map.canEdit && !readOnly && wide,
    // Settings, deletion and a geographic map's plane stay with its creator and the Master (spec 42 Decision 5).
    manages: map.canManage && !readOnly,
  };
}

function MapEditor({
  roomId,
  map,
  currentUserId,
}: {
  roomId: string;
  map: RelationshipMapDetail;
  currentUserId: string;
}) {
  const access = useMapAccess(roomId, map, currentUserId);
  const documents = useDocuments(roomId, access.editable);
  const tags = useTags(roomId, access.editable);
  const autosave = useBoardAutosave<Board, RelationshipMapDetail>(
    { groups: map.groups, cards: map.cards, arrows: map.arrows },
    map.revision,
    useSaveBoard(roomId, map.id),
    toBoardBody,
    (saved) => ({ groups: saved.groups, cards: saved.cards, arrows: saved.arrows }),
    map.id,
    map.canEdit,
  );
  const { change, history } = useBoardHistory(autosave.value, autosave.change);
  const [legendOpened, setLegendOpened] = useState(false);

  return (
    <MapChrome roomId={roomId} map={map} access={access} autosave={autosave}>
      <MapBoard
        roomId={roomId}
        board={autosave.value}
        editable={access.editable}
        isMaster={access.isMaster}
        documents={documents.data ?? []}
        tags={tags.data ?? []}
        onChange={change}
        history={history}
        // A click on a Document's name shows it beside the map, opening the pane (spec 62b), or under it on a phone.
        onSelectDocument={access.split.open}
        legend={{
          ...legendOf(map),
          // The legend is edited where the board is (spec 68 Decision 16: not on a phone).
          onEdit: access.editable ? () => setLegendOpened(true) : undefined,
          compact: !access.wide,
        }}
      />
      {legendOpened && (
        <MapLegendDialog
          roomId={roomId}
          mapId={map.id}
          meanings={map.colorLegend}
          preset={map.legendPreset}
          colored={autosave.value.arrows}
          isMaster={access.isMaster}
          onClose={() => setLegendOpened(false)}
        />
      )}
    </MapChrome>
  );
}

/** A geographic map (spec 38): its plane, and a "Map" dialog for its size and background. */
function GeoMapEditor({
  roomId,
  map,
  currentUserId,
}: {
  roomId: string;
  map: GeoMapDetail;
  currentUserId: string;
}) {
  const { t } = useTranslation();
  const access = useMapAccess(roomId, map, currentUserId);
  const documents = useDocuments(roomId, access.editable);
  // The Tag filter is for everyone who sees the map (Decision 8).
  const tags = useTags(roomId, true);
  const autosave = useBoardAutosave<GeoBoard, GeoMapDetail>(
    { areas: map.areas, pins: map.pins, links: map.links },
    map.revision,
    useSaveGeo(roomId, map.id),
    toGeoBody,
    (saved) => ({ areas: saved.areas, pins: saved.pins, links: saved.links }),
    map.id,
    map.canEdit,
  );
  const [planeOpened, setPlaneOpened] = useState(false);
  const [legendOpened, setLegendOpened] = useState(false);
  // The map over the whole window (ticket #542); not kept across visits.
  const [fullScreen, setFullScreen] = useState(false);
  const exportMap = useExportMap(roomId, map.id, map.name);
  const setLabelSize = useSetLabelSize(roomId, map.id);
  const { split } = access;
  const board = autosave.value;
  // What the pane shows on the map: a plain place (spec 50) or a Document's place.
  const pickedPlace = parsePlaceSide(split.sideId);
  const paneItem = pickedPlace ?? (split.sideId ? placeOfDocument(board, split.sideId) : null);
  const openPlace = (ref: GeoItemRef) => split.open(placeSide(ref));
  // On a phone the open place is in a sheet over the map's bottom (ticket
  // #544), not in the lower half of the page: the board is told how much of
  // the screen it covers, and keeps the place in view above it.
  const phone = !access.wide;
  const [sheetHeight, setSheetHeight] = useState(0);
  const placePane = pickedPlace && (
    <PlaceSidePane
      board={board}
      place={pickedPlace}
      meanings={map.colorLegend}
      // A linked Document's place opens the Document, a plain one opens here.
      onPick={(item, ref) => (item.documentId ? split.open(item.documentId) : openPlace(ref))}
      onClose={split.close}
    />
  );
  // A Document's place: its Document, as beside the map. A place value that names no place shows nothing.
  const sheetDocumentId = split.sideId && !isPlaceSide(split.sideId) ? split.sideId : null;

  return (
    <MapChrome
      roomId={roomId}
      map={map}
      access={access}
      autosave={autosave}
      inlineDescription
      compactOnPhone
      fullScreen={fullScreen}
      renderSide={() => placePane}
      actions={[
        {
          key: 'export',
          label: t('maps.geo.export'),
          icon: <DownloadSimpleIcon size={18} />,
          disabled: exportMap.isPending,
          onClick: () => exportMap.mutate(undefined, { onError: (error) => notifyError(error) }),
        },
        {
          key: 'plane',
          label: t('maps.geo.planeTitle'),
          icon: <MapTrifoldIcon size={18} />,
          onClick: () => setPlaneOpened(true),
          hidden: !access.manages,
        },
      ]}
    >
      <GeographicBoard
        roomId={roomId}
        mapId={map.id}
        labelSize={map.labelSize}
        // The map's size for its names is a setting of the map: its managers only (ticket #543, D-35).
        onLabelSizeForAll={
          access.manages
            ? (size) =>
                setLabelSize.mutate(size, {
                  // The manager follows the map again: their choice is now everyone's.
                  onSuccess: () => setOwnLabelSize(map.id, null),
                  onError: (error) => notifyError(error),
                })
            : undefined
        }
        labelSizeSaving={setLabelSize.isPending}
        board={autosave.value}
        planeWidth={map.planeWidth}
        planeHeight={map.planeHeight}
        backgroundUrl={map.backgroundUrl}
        areaLabels={map.areaLabels}
        editable={access.editable}
        isMaster={access.isMaster}
        documents={documents.data ?? []}
        tags={tags.data ?? []}
        onChange={autosave.change}
        // A click on a Document's place opens it beside the map (spec 38b), or under it on a phone.
        onSelectDocument={access.split.open}
        // A plain place opens there too (spec 50).
        onSelectPlace={openPlace}
        paneItem={paneItem}
        // On a phone: the strip's phone form and the list in a sheet (ticket #544).
        phone={phone}
        sheetHeight={sheetHeight}
        fullScreen={{ on: fullScreen, onToggle: () => setFullScreen((on) => !on), name: map.name }}
        // Over the whole window; a place's sheet on a phone lies over it.
        height={fullScreen ? '100dvh' : undefined}
        // Full screen hides the heading, where a failed save is told (ticket #486).
        notice={
          fullScreen && autosave.saveState === 'error' ? (
            <Paper withBorder radius="md" px="sm" py={6} shadow="md">
              <SaveErrorLine message={autosave.error?.message || t('maps.saveError')} onRetry={autosave.retry} />
            </Paper>
          ) : undefined
        }
        legend={{
          ...legendOf(map),
          // Edited where the map is edited (spec 77b Decision 5: read-only on a phone).
          onEdit: access.editable ? () => setLegendOpened(true) : undefined,
          compact: !access.wide,
        }}
      />
      {phone && (placePane || sheetDocumentId) && (
        // A plain place is as tall as what it says, a Document half the screen and taller when dragged.
        <BottomSheet
          key={placePane ? 'place' : 'document'}
          size={placePane ? 'content' : 'half'}
          expandable={!placePane}
          onHeight={setSheetHeight}
        >
          {placePane || <DocumentSidePane roomId={roomId} documentId={sheetDocumentId} onClose={split.close} />}
        </BottomSheet>
      )}
      {planeOpened && <GeoMapDialog roomId={roomId} map={map} onClose={() => setPlaneOpened(false)} />}
      {legendOpened && (
        <MapLegendDialog
          roomId={roomId}
          mapId={map.id}
          meanings={map.colorLegend}
          preset={map.legendPreset}
          colored={board.areas}
          kind="areas"
          isMaster={access.isMaster}
          onClose={() => setLegendOpened(false)}
        />
      )}
    </MapChrome>
  );
}

/**
 * What every map page has around its board: the name, description and
 * visibility, the save status, and a ⋮ menu with the split toggle, the map's
 * own `actions` and, for whoever manages the map, its settings and deletion.
 * A geographic map has its description on the name's line, so its board is
 * taller, and in full screen none of this heading (ticket #542). On a phone
 * its heading is one row (ticket #544): the name, the bookmark, the
 * spotlight and the actions as an icon, with no description, no badges and
 * the "sola lettura" sentence first in the actions' menu, so the map takes
 * the screen; the place open on it is in the page's own sheet.
 */
function MapChrome({
  roomId,
  map,
  access,
  autosave,
  actions,
  renderSide,
  inlineDescription = false,
  compactOnPhone = false,
  fullScreen = false,
  children,
}: {
  roomId: string;
  map: RelationshipMap;
  access: ReturnType<typeof useMapAccess>;
  autosave: { saveState: SaveState; retry: () => void; error: Error | null };
  /** The map's own actions, first in its Actions menu (ticket 84 Decision 8). */
  actions?: ActionItem[];
  /** What the split shows for a geographic map's place (spec 50). */
  renderSide?: (sideId: string) => ReactNode | null;
  /** The description beside the name, on one line cut short, on a screen wide enough (ticket #542). */
  inlineDescription?: boolean;
  /**
   * A geographic map on a phone (ticket #544): the one-row heading, and the
   * open place left to the page's bottom sheet instead of the lower half.
   */
  compactOnPhone?: boolean;
  /** The map is over the whole window: no heading, and the page under it gives way (ticket #542). */
  fullScreen?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { readOnly, wide, members } = access;
  const updateMap = useUpdateMap(roomId, map.id);
  const deleteMap = useDeleteMap(roomId, map.id);
  const [settingsOpened, setSettingsOpened] = useState(false);
  const [deleteOpened, setDeleteOpened] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(false);
  const { saveState } = autosave;
  const { manages } = access;
  const room = useRoom(roomId, true);
  const descriptionInline = inlineDescription && wide;
  const compact = compactOnPhone && !wide;
  // A phone is read-only (spec 38 Decision 12): said to whoever could edit the map elsewhere.
  const readOnlyHere = map.canEdit && !readOnly && !wide;

  const status: Record<SaveState, string | null> = {
    idle: null,
    pending: t('maps.unsaved'),
    saving: t('maps.saving'),
    saved: t('maps.saved'),
    // The error has a line of its own under the title row (ticket #486).
    error: null,
  };

  return (
    <PageLayout
      allowEmptySide
      renderSide={renderSide}
      fullScreen={fullScreen}
      ownPhonePane={compactOnPhone}
      backTo={`/rooms/${roomId}/maps`}
      backLabel={t('maps.backToMaps')}
      roomId={roomId}
    >
      {/* One line (two on a phone): the name, cut short if long, and the
          actions in a ⋮ menu beside it; under it the description, cut to two lines until a
          tap opens it in full (and another closes it). */}
      {!fullScreen && (
        // With the description on the name's line the board starts 12 px under the heading (ticket #542).
        <Stack gap={4} mb={descriptionInline ? -4 : undefined}>
          {/* Ticket 84 Decision 6: the way up, as on every other Room page. */}
          <Crumbs
            crumbs={[
              ...(room.data ? [{ label: room.data.name, to: `/rooms/${roomId}` }] : []),
              { label: t('maps.title'), to: `/rooms/${roomId}/maps` },
            ]}
          />
          {/* On a phone the name takes the whole first row and the buttons,
              badges and menu follow on a row of their own, as on a Document's
              page: beside the bookmark and the star it kept only a few letters
              (ticket #467 QA). */}
          <Group gap="xs" wrap={wide || compact ? 'nowrap' : 'wrap'} align="center">
            <Title
              order={1}
              fz="h2"
              lineClamp={1}
              title={map.name}
              style={{
                fontFamily: 'var(--font-display)',
                minWidth: 0,
                // The compact heading keeps the name beside the buttons, cut short.
                flex: wide ? '0 1 auto' : compact ? '1 1 auto' : '1 1 100%',
              }}
            >
              {map.name}
            </Title>
            {/* Ticket #467: as beside a Document's name, none under "View as". */}
            {!readOnly && (
              <Group gap={2} wrap="nowrap" style={{ flexShrink: 0 }}>
                <BookmarkButton roomId={roomId} mapId={map.id} size="md" />
                {/* `isMaster` needs `me`, so the members have loaded. */}
                {access.isMaster && (
                  <SpotlightButton roomId={roomId} mapId={map.id} name={map.name} members={members.data!} size="md" />
                )}
              </Group>
            )}
            {!compact && <VisibilityBadge visibility={map.visibility} compact={!wide} />}
            {map.playersCanEdit && !compact && (
              <Badge variant="light" color="gray" size="sm" style={{ flexShrink: 0 }}>
                {t('maps.unlockedBadge')}
              </Badge>
            )}
            {descriptionInline && map.description && (
              // Cut short on one line; whole in the tooltip, by pointer or keyboard.
              <Tooltip
                label={map.description}
                multiline
                maw={420}
                withArrow
                events={{ hover: true, focus: true, touch: true }}
              >
                <Text
                  fz={15}
                  c="dimmed"
                  truncate
                  tabIndex={0}
                  pl={12}
                  style={{ flex: '1 1 0', minWidth: 0, borderLeft: '1px solid var(--border-default)' }}
                >
                  {map.description}
                </Text>
              </Tooltip>
            )}
            <Group gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
              {status[saveState] && (
                <Text size="sm" c="dimmed" role="status">
                  {status[saveState]}
                </Text>
              )}
              <SplitToggle />
              <ActionsMenu
                aria-label={t('maps.actions', { name: map.name })}
                iconOnly={compact}
                // In the compact heading the sentence has no line of its own (ticket #544).
                note={compact && readOnlyHere ? t('maps.readOnlyOnPhone') : undefined}
                groups={[
                  {
                    key: 'map',
                    label: t('actions.groups.map'),
                    items: [
                      ...(actions ?? []),
                      {
                        key: 'settings',
                        label: t('maps.settings'),
                        icon: <GearIcon size={18} />,
                        onClick: () => setSettingsOpened(true),
                        hidden: !manages,
                      },
                    ],
                  },
                  {
                    key: 'danger',
                    items: [
                      {
                        key: 'delete',
                        label: t('maps.delete'),
                        icon: <TrashIcon size={18} />,
                        onClick: () => setDeleteOpened(true),
                        danger: true,
                        hidden: !manages,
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
          {map.description && !descriptionInline && !compact && (
            <Text
              size="sm"
              c="dimmed"
              lineClamp={descriptionOpen ? undefined : 2}
              role="button"
              tabIndex={0}
              aria-expanded={descriptionOpen}
              onClick={() => setDescriptionOpen((open) => !open)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setDescriptionOpen((open) => !open);
                }
              }}
              style={{ whiteSpace: 'pre-line', cursor: 'pointer' }}
            >
              {map.description}
            </Text>
          )}
        </Stack>
      )}
      {readOnlyHere && !compact && !fullScreen && (
        <Text size="sm" c="dimmed">
          {t('maps.readOnlyOnPhone')}
        </Text>
      )}
      <Box data-split-anchor data-tour="map">
        {children}
      </Box>
      {settingsOpened && (
        <MapFormModal
          title={t('maps.settings')}
          initialValues={{
            name: map.name,
            description: map.description,
            visibility: map.visibility,
            selectiveUserIds: map.selectiveUserIds ?? [],
            playersCanEdit: map.playersCanEdit,
          }}
          members={members.data ?? []}
          creatorId={map.createdBy}
          submitLabel={t('common.save')}
          submitting={updateMap.isPending}
          error={updateMap.error?.message ?? null}
          onClose={() => {
            updateMap.reset();
            setSettingsOpened(false);
          }}
          onSubmit={(values) => updateMap.mutate(values, { onSuccess: () => setSettingsOpened(false) })}
        />
      )}
      <Modal
        opened={deleteOpened}
        onClose={() => setDeleteOpened(false)}
        title={t('maps.deleteConfirmTitle')}
        centered
      >
        <Stack gap="sm">
          <Text>{t('maps.deleteConfirmBody', { name: map.name })}</Text>
          {deleteMap.error && <Text c="red">{deleteMap.error.message}</Text>}
          <Group justify="flex-end">
            <Button variant="subtle" color="gray" onClick={() => setDeleteOpened(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              color="danger"
              loading={deleteMap.isPending}
              onClick={() =>
                deleteMap.mutate(undefined, {
                  onSuccess: () => void navigate(`/rooms/${roomId}/maps`),
                })
              }
            >
              {t('common.delete')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </PageLayout>
  );
}
