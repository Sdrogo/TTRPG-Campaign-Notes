import { useState, type ReactNode, type Ref } from 'react';
import { ActionIcon, Box, Button, Group, Menu, SegmentedControl, Select, Text, Title, Tooltip } from '@mantine/core';
import {
  ArrowsOutLineHorizontalIcon,
  CheckIcon,
  CornersInIcon,
  CornersOutIcon,
  FrameCornersIcon,
  FunnelIcon,
  ListBulletsIcon,
  MinusIcon,
  PencilSimpleIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { currentLanguage } from '../../i18n';
import type { Tag } from '../../types/tag';
import { LabelSizeMenu, type LabelSizeMenuProps } from './LabelSizeMenu';

/** The strip's height with one row of controls, in pixels (ticket #542). */
const GEO_TOOLBAR_HEIGHT = 48;
/** On a phone the strip is taller and its buttons are touch targets (ticket #544). */
const PHONE_TOOLBAR_HEIGHT = 52;
const PHONE_BUTTON = 40;
/** A board narrower than this, in pixels, gets the strip's narrow form (ticket #542). */
export const GEO_NARROW_WIDTH = 720;

/** What a press on a geographic map does while editing. */
export type GeoTool = 'select' | 'area' | 'pin' | 'link';

/** The two ways a plane is fitted to its board (ticket #542): all of it, or filling the board. */
export type GeoFit = 'whole' | 'fill';

/** What a board needs to offer the full-screen view (ticket #542); the page owns it. */
export interface GeoFullScreen {
  /** Whether the map is over the whole window now. */
  on: boolean;
  onToggle: () => void;
  /** The map's name, first in the strip while full screen hides the page heading. */
  name: string;
}

export interface GeoToolbarProps {
  /** The narrow form: icons for "Modifica la mappa", the filter and "Fine modifiche", and no zoom percentage. */
  narrow: boolean;
  /** Whether the viewer may edit the map here. */
  editable: boolean;
  /** Whether the tools are out ("Modifica la mappa" was pressed). */
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  tool: GeoTool;
  onTool: (tool: GeoTool) => void;
  /** The Room's Tags; with none there is no filter. */
  tags: Tag[];
  tagId: string | null;
  onTag: (tagId: string | null) => void;
  /** The view's scale: screen pixels per plane unit. */
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** The fit the view shows now, null once zoomed or moved away from both. */
  fit: GeoFit | null;
  onFit: (fit: GeoFit) => void;
  /** Left out where the board has no full-screen view (the map on a Document's page). */
  fullScreen?: GeoFullScreen;
  /** "Dimensione dei nomi" (ticket #543), before the zoom. */
  names: LabelSizeMenuProps;
  /**
   * "Luoghi" (ticket #544), after the Tag filter: opens and closes the places
   * list, in the accent variant while it shows. Left out where the board has
   * no list (the small map on a Document's page).
   */
  places?: { open: boolean; onToggle: () => void; button?: Ref<HTMLButtonElement> };
  /**
   * The phone's strip (ticket #544): 40 px buttons, the list, the filter and
   * the names' size on the left, the two fits and full screen on the right.
   * No zoom buttons and no percentage: a phone zooms with two fingers.
   */
  phone?: boolean;
}

/** One icon button of the strip, with its tooltip and accessible name. */
function StripIcon({
  label,
  pressed,
  accent = pressed,
  size = 'md',
  buttonRef,
  onClick,
  children,
}: {
  label: string;
  /** Given for a toggle whose name stays the same: `aria-pressed`. */
  pressed?: boolean;
  /** The light accent variant: a toggle that is on. */
  accent?: boolean;
  /** The button's side: a touch target on a phone. */
  size?: number | 'md';
  /** The button itself, for whoever gives it the focus back. */
  buttonRef?: Ref<HTMLButtonElement>;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip label={label} withArrow>
      <ActionIcon
        ref={buttonRef}
        size={size}
        variant={accent ? 'light' : 'default'}
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
      >
        {children}
      </ActionIcon>
    </Tooltip>
  );
}

function Divider() {
  return <Box w={1} h={24} mx={4} aria-hidden style={{ background: 'var(--border-default)', flex: 'none' }} />;
}

/**
 * The Tag filter of the narrow strip: a funnel that opens the Tags in a
 * menu, in the accent variant while one is chosen.
 */
function TagFilterMenu({
  tags,
  tagId,
  onTag,
  size,
}: Pick<GeoToolbarProps, 'tags' | 'tagId' | 'onTag'> & { size: number | 'md' }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  return (
    <Menu opened={opened} onChange={setOpened} position="bottom-start" withinPortal>
      <Menu.Target>
        {/* Hidden while the menu is open, or it covers the first Tag. */}
        <Tooltip label={t('maps.geo.filter')} withArrow disabled={opened}>
          <ActionIcon size={size} variant={tagId ? 'light' : 'default'} aria-label={t('maps.geo.filter')}>
            <FunnelIcon size={16} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown mah={320} style={{ overflowY: 'auto' }}>
        <Menu.RadioGroup value={tagId} onChange={onTag}>
          {tags.map((tag) => (
            <Menu.RadioItem key={tag.id} value={tag.id} closeMenuOnClick>
              {tag.name}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
        {tagId && (
          <>
            <Menu.Divider />
            <Menu.Item onClick={() => onTag(null)}>{t('maps.geo.clearFilter')}</Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

/**
 * The strip on top of a geographic map's board (ticket #542): on the left
 * "Modifica la mappa" (or, while editing, the tools and "Fine modifiche")
 * the Tag filter and "Luoghi" (the places list, ticket #544); on the right
 * the size of the names (ticket #543), the zoom, the two fits and full
 * screen, in the same places while reading and while editing. It is part of
 * the board's box, never over the plane. In the narrow form the left
 * controls are icons, and where even those don't fit on one row the right
 * group wraps under them. On a `phone` the buttons are 40 px, the names'
 * size moves left and the zoom buttons go (two fingers zoom there).
 */
export function GeoToolbar({
  narrow,
  editable,
  editing,
  onEdit,
  onDone,
  tool,
  onTool,
  tags,
  tagId,
  onTag,
  zoom,
  onZoomIn,
  onZoomOut,
  fit,
  onFit,
  fullScreen,
  names,
  places,
  phone = false,
}: GeoToolbarProps) {
  const { t } = useTranslation();
  const size = phone ? PHONE_BUTTON : 'md';
  const fits = (
    <>
      <StripIcon label={t('maps.geo.fit')} pressed={fit === 'whole'} size={size} onClick={() => onFit('whole')}>
        <FrameCornersIcon size={16} />
      </StripIcon>
      <StripIcon label={t('maps.geo.fill')} pressed={fit === 'fill'} size={size} onClick={() => onFit('fill')}>
        <ArrowsOutLineHorizontalIcon size={16} />
      </StripIcon>
      {fullScreen && (
        <>
          {!phone && <Divider />}
          <StripIcon
            label={fullScreen.on ? t('maps.geo.exitFullScreen') : t('maps.geo.fullScreen')}
            // Its name says which way it goes, so it is not a pressed toggle too.
            accent={fullScreen.on}
            size={size}
            onClick={fullScreen.onToggle}
          >
            {fullScreen.on ? <CornersInIcon size={16} /> : <CornersOutIcon size={16} />}
          </StripIcon>
        </>
      )}
    </>
  );
  const list =
    places &&
    (narrow || phone ? (
      <StripIcon
        label={t('maps.geo.places.title')}
        pressed={places.open}
        size={size}
        buttonRef={places.button}
        onClick={places.onToggle}
      >
        <ListBulletsIcon size={16} />
      </StripIcon>
    ) : (
      <Button
        ref={places.button}
        size="xs"
        variant={places.open ? 'light' : 'default'}
        leftSection={<ListBulletsIcon size={16} />}
        aria-pressed={places.open}
        onClick={places.onToggle}
      >
        {t('maps.geo.places.title')}
      </Button>
    ));
  const percent = new Intl.NumberFormat(currentLanguage(), { style: 'percent' }).format(zoom);
  return (
    <Group
      role="toolbar"
      aria-label={t('maps.geo.toolbar')}
      gap={phone ? 6 : 8}
      px={phone ? 6 : 8}
      // The tools are the tallest control (34 px): the strip is as tall with them as without.
      py={6}
      mih={phone ? PHONE_TOOLBAR_HEIGHT : GEO_TOOLBAR_HEIGHT}
      // Across the board's whole width, over the docked places list too (ticket #544).
      style={{
        flex: 'none',
        gridColumn: '1 / -1',
        background: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border-default)',
      }}
    >
      {fullScreen?.on && (
        <>
          <Title
            order={1}
            fz={20}
            lineClamp={1}
            title={fullScreen.name}
            pl={4}
            style={{ fontFamily: 'var(--font-display)', minWidth: 0, maxWidth: narrow || phone ? 200 : 360 }}
          >
            {fullScreen.name}
          </Title>
          <Divider />
        </>
      )}
      {/* First on a phone, where a thumb reaches it; after the filter elsewhere. */}
      {phone && list}
      {editable &&
        !editing &&
        (narrow ? (
          <StripIcon label={t('maps.geo.editMap')} onClick={onEdit}>
            <PencilSimpleIcon size={16} />
          </StripIcon>
        ) : (
          <Button size="xs" variant="default" leftSection={<PencilSimpleIcon size={16} />} onClick={onEdit}>
            {t('maps.geo.editMap')}
          </Button>
        ))}
      {editable && editing && (
        <>
          <SegmentedControl
            size="xs"
            value={tool}
            onChange={(value) => onTool(value as GeoTool)}
            aria-label={t('maps.geo.tool')}
            data={[
              { value: 'select', label: t('maps.geo.tools.select') },
              { value: 'area', label: t('maps.geo.tools.area') },
              { value: 'pin', label: t('maps.geo.tools.pin') },
              { value: 'link', label: t('maps.geo.tools.link') },
            ]}
          />
          {narrow ? (
            <Tooltip label={t('maps.geo.doneEditing')} withArrow>
              <ActionIcon size="md" variant="light" aria-label={t('maps.geo.doneEditing')} onClick={onDone}>
                <CheckIcon size={16} />
              </ActionIcon>
            </Tooltip>
          ) : (
            <Button size="xs" variant="light" leftSection={<CheckIcon size={16} />} onClick={onDone}>
              {t('maps.geo.doneEditing')}
            </Button>
          )}
        </>
      )}
      {tags.length > 0 &&
        (narrow || phone ? (
          <TagFilterMenu tags={tags} tagId={tagId} onTag={onTag} size={size} />
        ) : (
          <Select
            size="xs"
            w={180}
            clearable
            clearButtonProps={{ 'aria-label': t('maps.geo.clearFilter') }}
            searchable
            placeholder={t('maps.geo.filter')}
            aria-label={t('maps.geo.filter')}
            value={tagId}
            onChange={onTag}
            data={tags.map((tag) => ({ value: tag.id, label: tag.name }))}
          />
        ))}
      {phone ? (
        <>
          <LabelSizeMenu {...names} size={size} />
          <Group gap={6} ml="auto" wrap="nowrap">
            {fits}
          </Group>
        </>
      ) : (
        <>
          {list}
          <Group gap={8} ml="auto" wrap="nowrap">
            <LabelSizeMenu {...names} />
            <Divider />
            <StripIcon label={t('maps.geo.zoomOut')} onClick={onZoomOut}>
              <MinusIcon size={16} />
            </StripIcon>
            {!narrow && (
              <Text
                component="span"
                w={44}
                ta="center"
                c="dimmed"
                fz={13}
                title={t('maps.geo.zoomLevel')}
                style={{ fontFamily: 'var(--font-mono)', flex: 'none' }}
              >
                {percent}
              </Text>
            )}
            <StripIcon label={t('maps.geo.zoomIn')} onClick={onZoomIn}>
              <PlusIcon size={16} />
            </StripIcon>
            <Divider />
            {fits}
          </Group>
        </>
      )}
    </Group>
  );
}
