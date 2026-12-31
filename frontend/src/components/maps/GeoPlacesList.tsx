import { useEffect, useId, useRef, useState } from 'react';
import { Box, CloseButton, Group, Text, TextInput } from '@mantine/core';
import { EyeSlashIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { searchPlaces, type GeoPlace } from '../../lib/geoPlaces';
import { GeoPlaceSign } from './GeoPlaceSign';

export interface GeoPlacesListProps {
  /** The map's places as the viewer sees them, already without what the Tag filter dims. */
  places: GeoPlace[];
  /** How many places the map has for the viewer with no filter, for "3 di 7". */
  total: number;
  /** The row of the place selected on the map, if it is in the list. */
  selectedKey: string | null;
  /**
   * The phone's sheet: the search field does not take the focus on opening
   * (the on-screen keyboard would cover the list), the list itself does; and
   * the close button is a 40 px touch target.
   */
  phone?: boolean;
  onChoose: (place: GeoPlace) => void;
  /** The close button. */
  onClose: () => void;
  /** Escape in the list: the popover and the sheet close, the docked panel gives the focus back to the map. */
  onEscape: () => void;
}

/**
 * The places list of a geographic map (ticket #544), the same in its three
 * forms (the panel docked left of the map, the popover over a narrow board,
 * the phone's sheet): "Luoghi" with the count, a search by name and
 * subtitle, and a row per place with its sign, name, subtitle and kind.
 *
 * It shows what it is given and nothing else: `places` comes from the board
 * the viewer received, so a hidden place is never here (VR-07).
 *
 * By keyboard: the focus is in the search field when the list opens (on a
 * phone on the list itself, and in the field once it is tapped); the arrow
 * keys move through the rows from there, Enter chooses the row they
 * are on (the first one when none), Escape goes to `onEscape`. The rows are
 * a `listbox` the field points at, so a screen reader announces each row as
 * the arrows reach it.
 */
export function GeoPlacesList({ places, total, selectedKey, phone = false, onChoose, onClose, onEscape }: GeoPlacesListProps) {
  const { t } = useTranslation();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  // The row the arrow keys are on, by its key: a search that drops it leaves none.
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const shown = searchPlaces(places, query);
  const active = shown.findIndex((place) => place.key === activeKey);
  const optionId = (place: GeoPlace) => `${id}-${place.key}`;
  const title = t('maps.geo.places.title');

  useEffect(() => {
    (phone ? root : input).current!.focus();
    // On opening only.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The row the arrows reach is brought into view.
  useEffect(() => {
    if (activeKey) document.getElementById(`${id}-${activeKey}`)?.scrollIntoView({ block: 'nearest' });
  }, [id, activeKey]);

  const kindOf = (place: GeoPlace) =>
    place.kind === 'areas'
      ? t('maps.geo.places.kinds.areas', { count: place.areaCount })
      : place.kind === 'area'
        ? t('maps.geo.places.kinds.area')
        : place.kind === 'document'
          ? t('maps.geo.places.kinds.document')
          : t('maps.geo.places.kinds.place');

  const handleKey = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (shown.length === 0) return;
      const next =
        event.key === 'ArrowDown' ? Math.min(active + 1, shown.length - 1) : active < 0 ? shown.length - 1 : Math.max(active - 1, 0);
      setActiveKey(shown[next].key);
    } else if (event.key === 'Enter') {
      const place = shown[Math.max(active, 0)];
      if (place) onChoose(place);
    }
  };

  return (
    <Box
      ref={root}
      data-geo-places
      // Focused on a phone's opening, never reached with Tab.
      tabIndex={-1}
      // From the search field, and from the list itself where a phone's opening leaves the focus.
      onKeyDown={(event) => {
        if (event.key === 'Escape') onEscape();
      }}
      style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, outline: 'none' }}
    >
      <Group gap={8} wrap="nowrap" pt={10} pb={8} pl={14} pr={10} style={{ flex: 'none' }}>
        <Text fw={600} fz={15}>
          {title}
        </Text>
        <Text c="var(--text-muted)" fz={14} aria-live="polite">
          {shown.length < total ? t('maps.geo.places.count', { shown: shown.length, total }) : total}
        </Text>
        <CloseButton size={phone ? 40 : 'sm'} ml="auto" aria-label={t('common.close')} onClick={onClose} />
      </Group>
      <TextInput
        ref={input}
        mx={10}
        mb={8}
        size="sm"
        style={{ flex: 'none' }}
        leftSection={<MagnifyingGlassIcon size={16} aria-hidden />}
        placeholder={t('maps.geo.places.search')}
        aria-label={t('maps.geo.places.search')}
        aria-controls={`${id}-list`}
        aria-activedescendant={active < 0 ? undefined : optionId(shown[active])}
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={handleKey}
      />
      <Box
        id={`${id}-list`}
        role="listbox"
        aria-label={title}
        px={6}
        pb={shown.length > 0 ? 8 : 0}
        style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}
      >
        {shown.map((place, index) => (
          <Box
            key={place.key}
            id={optionId(place)}
            role="option"
            aria-selected={place.key === selectedKey}
            data-active={index === active || undefined}
            px={8}
            py={7}
            mih={44}
            onClick={() => onChoose(place)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              borderRadius: 'var(--mantine-radius-sm)',
              cursor: 'pointer',
              background: place.key === selectedKey ? 'var(--mantine-color-dark-5)' : undefined,
              // The row the arrow keys are on has the focus ring: the field keeps the real focus.
              outline: index === active ? '2px solid var(--accent-primary)' : undefined,
              outlineOffset: -2,
            }}
            className="geo-place-row"
          >
            <GeoPlaceSign shape={place.kind === 'document' || place.kind === 'place' ? place.kind : 'area'} color={place.color} />
            <Box style={{ minWidth: 0, flex: '1 1 auto' }}>
              <Text fz={15} lh={1.25} style={{ overflowWrap: 'anywhere' }}>
                {place.name}
              </Text>
              {place.subtitle && (
                <Text fz={13} lh={1.25} c="var(--text-muted)" style={{ overflowWrap: 'anywhere' }}>
                  {place.subtitle}
                </Text>
              )}
            </Box>
            <Group gap={6} wrap="nowrap" c="var(--text-muted)" style={{ flex: 'none' }}>
              {place.masterOnly && <EyeSlashIcon size={14} role="img" aria-label={t('maps.geo.masterOnly')} />}
              <Text fz={12.5} span style={{ whiteSpace: 'nowrap' }}>
                {kindOf(place)}
              </Text>
            </Group>
          </Box>
        ))}
      </Box>
      {shown.length === 0 && (
        <Text role="status" c="var(--text-muted)" fz={14} px={14} pb={14}>
          {/* Nothing matches the search; or nothing typed, and the map has no place, or none with the Tag chosen. */}
          {t(query.trim() ? 'maps.geo.places.none' : total === 0 ? 'maps.geo.places.empty' : 'maps.geo.places.noneForTag')}
        </Text>
      )}
    </Box>
  );
}
