import { ActionIcon, Box, Group, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { EyeSlashIcon, XIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { MarkdownText } from '../mentions/MarkdownText';
import { placeConnections, placeName, placeSubtitle, findItem, type GeoItemRef } from '../../lib/geoMaps';
import type { GeoArea, GeoBoard, GeoPin } from '../../types/geoMap';
import type { ColorMeanings } from '../../types/map';
import { GeoPlaceSign } from './GeoPlaceSign';

/** The sign of an area or pin: the legend's sample, or the marker of a Document's or a plain place. */
function signOf(item: GeoArea | GeoPin) {
  return <GeoPlaceSign shape={'points' in item ? 'area' : item.documentId ? 'document' : 'place'} color={item.color} />;
}

/**
 * A geographic map's plain area or pin opened beside the map (spec 50
 * Decision 3), or in the phone's sheet (ticket #544): the header a
 * Document's pane has; a line with the place's sign in its color and what it
 * is ("Luogo sulla mappa", "Area sulla mappa" with what the legend says of
 * its color); the area's subtitle; the note as Markdown; and "Collegamenti",
 * a row per link with the other end's sign, its name and the link's label. A
 * click on one opens it here instead, as `onPick` decides. "Nessuna nota"
 * only when there is nothing else: no subtitle, no note and no link.
 *
 * It reads `board`, the map as the viewer received it: a link whose other
 * end they don't see is not in it.
 */
export function PlaceSidePane({
  board,
  place,
  meanings,
  onPick,
  onClose,
}: {
  board: GeoBoard;
  place: GeoItemRef;
  /** What the map's area colors mean (its legend, spec 77b), for an area's line. */
  meanings?: ColorMeanings;
  onPick: (item: GeoArea | GeoPin, ref: GeoItemRef) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const item = findItem(board, place);
  const subtitle = item && 'points' in item ? placeSubtitle(item) : null;
  const connections = item ? placeConnections(board, place) : [];
  const meaning = item && 'points' in item ? meanings?.[item.color] : undefined;

  return (
    <Box
      component="aside"
      aria-label={t('maps.geo.placePane')}
      style={{ position: 'sticky', top: 0, maxHeight: 'var(--split-pane-max-height, 100dvh)', overflowY: 'auto' }}
    >
      <Group
        justify="space-between"
        wrap="nowrap"
        py={6}
        px="xs"
        mb="sm"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 3,
          // The phone's sheet has its own color (`BottomSheet`).
          background: 'var(--pane-bg, var(--bg-base))',
          borderBottom: '1px solid var(--border-default)',
        }}
      >
        <Text fw={600} truncate c={item ? undefined : 'dimmed'} style={{ fontFamily: 'var(--font-display)' }}>
          {item ? placeName(item) : t('maps.geo.placeNotFound')}
        </Text>
        <Tooltip label={t('documents.open.close')}>
          <ActionIcon variant="subtle" aria-label={t('documents.open.close')} onClick={onClose}>
            <XIcon size={20} />
          </ActionIcon>
        </Tooltip>
      </Group>
      {item && (
        <Stack gap="sm" px="xs" pb="md">
          <Group gap={8} wrap="nowrap" c="var(--text-muted)" fz={15}>
            {signOf(item)}
            <Text span inherit>
              {'points' in item
                ? meaning
                  ? t('maps.geo.placeKind.areaMeaning', { meaning })
                  : t('maps.geo.placeKind.area')
                : t('maps.geo.placeKind.place')}
            </Text>
          </Group>
          {subtitle && <Text c="dimmed">{subtitle}</Text>}
          {item.note && <MarkdownText text={item.note} style={{ overflowWrap: 'anywhere' }} />}
          {!subtitle && !item.note && connections.length === 0 && <Text c="dimmed">{t('maps.geo.noNote')}</Text>}
          {connections.length > 0 && (
            <Stack gap={0}>
              <Text component="h3" fw={600} fz="md" m={0} mb={4}>
                {t('maps.geo.connections')}
              </Text>
              {connections.map((connection) => (
                <UnstyledButton
                  key={connection.linkId}
                  onClick={() => onPick(connection.item, connection.ref)}
                  py={8}
                  // A touch target on a phone.
                  mih={40}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: '1px solid var(--border-default)' }}
                >
                  {signOf(connection.item)}
                  <Text component="span" c="var(--accent-primary)" fw={500} fz={15}>
                    {placeName(connection.item)}
                  </Text>
                  {connection.label && (
                    <Text component="span" c="var(--text-muted)" fz={14} fs="italic">
                      {connection.label}
                    </Text>
                  )}
                  {/* Only a Master's board holds a Master-only place: the mark the list gives it. */}
                  {connection.item.masterOnly && (
                    <EyeSlashIcon
                      size={14}
                      role="img"
                      aria-label={t('maps.geo.masterOnly')}
                      color="var(--text-muted)"
                      style={{ flex: 'none', marginLeft: 'auto' }}
                    />
                  )}
                </UnstyledButton>
              ))}
            </Stack>
          )}
        </Stack>
      )}
    </Box>
  );
}
