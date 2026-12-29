import { useLayoutEffect, useRef, useState } from 'react';
import {
  ActionIcon,
  Anchor,
  Box,
  Button,
  CloseButton,
  Group,
  Menu,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { CaretDownIcon, CaretUpIcon, DotsSixVerticalIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import {
  ARROW_HEADS,
  LINE_STYLES,
  MAP_COLORS,
  MAP_COLORS_VISIBLE,
  MAX_ARROW_LABEL_LENGTH,
  arrowDirectionPatch,
  arrowLabelPatch,
  colorValue,
  type Point,
} from '../../lib/maps';
import { usePressableSoon } from '../../hooks/usePressableSoon';
import { coversControls, keepInside, placeRelationCard, type RelationPlace } from '../../lib/relationCard';
import type { ArrowDirection, ArrowHead, ColorMeanings, LabelOrientation, MapArrow, MapColor } from '../../types/map';
import { ArrowHeadSample, LabelOrientationSample, LineStyleSample } from './ArrowLook';
import { LabelSign } from './LabelSign';

/** A label of the arrow being typed on the map: the card's matching field follows it. */
export interface LabelEdit {
  which: 'label' | 'reverse';
  text: string;
}

/** The card's border, in px. */
const CARD_BORDER = 1;

export interface RelationCardProps {
  arrow: MapArrow;
  /** The names of the two ends, so labels and arrowheads say which way they read. */
  fromName: string;
  toName: string;
  /** Only the Master marks an arrow Master only. */
  isMaster: boolean;
  /** What the map's colors mean (spec 68 Decision 6): the chosen one's meaning shows under the colors. */
  meanings?: ColorMeanings;
  /** Whether the arrow has a bend of its own to give up (spec 67). */
  bent: boolean;
  /** Which way the sign of each label of a two-way relation points on the map (ticket #529). */
  signs?: { label: number; reverse: number };
  /** The label being typed on the map, if one of this arrow's is. */
  labelEdit: LabelEdit | null;
  /** Puts the cursor in the label field on opening: an arrow just drawn. */
  focusLabel?: boolean;
  /** Where the relation is on the board, read when the card opens and when it is folded. */
  locate: () => RelationPlace;
  /**
   * Every choice goes to the board at once; there is no Save. `typing` is the
   * same object for the letters typed in one go in a label field, which are
   * undone together (ticket #501).
   */
  onChange: (patch: Partial<MapArrow>, typing?: object) => void;
  onLabelEditChange: (text: string) => void;
  onResetBend: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/** A field's text as typed, kept apart from the trimmed label the board stores. */
function useLabelText(stored: string | null): [string, (text: string) => string | null] {
  const [draft, setDraft] = useState({ text: stored ?? '', stored });
  // The label changed elsewhere (typed on the map, or by another member): follow it.
  if (draft.stored !== stored) setDraft({ text: stored ?? '', stored });
  const type = (text: string) => {
    const cleaned = text.trim() || null;
    setDraft({ text, stored: cleaned });
    return cleaned;
  };
  return [draft.stored !== stored ? (stored ?? '') : draft.text, type];
}

/**
 * The card that edits a free map's relation, floating beside it (ticket #499,
 * design v2 "variant B"): direction, label or labels, color with its legend
 * meaning, line style, one arrowhead shape per end that has one, Master only
 * for the Master, a "Reimposta" menu (back to the automatic curve, back to
 * automatic ends), delete. Beside the label field, two joined icon buttons
 * turn the labels horizontal or along the relation (ticket #500, design v2
 * "variant A": the card is no taller for them). Not a modal: the board
 * stays usable, each choice changes it at once and the page saves by itself.
 * It opens beside the relation (`placeRelationCard`), is dragged by its
 * header and stays inside the board, scrolling when it is taller. Mounted
 * per arrow, so the next opening is beside the relation again. Opened under
 * the pointer, it takes no press for the time of a double click (ticket #500
 * after QA, `usePressableSoon`). It is placed as wide as it is seen, touch
 * width and scrollbar included, and the cursor of a relation just drawn goes
 * in its label once it is placed.
 *
 * Ticket #506: with no place on the board clear of the relation's handles
 * and labels it opens folded (title, ends, first label field), placed at that
 * size. The caret beside the close button folds and unfolds it at any time;
 * folding places it clear of the relation again.
 *
 * Ticket #529: the two label fields of a two-way relation carry the signs of
 * the labels on the map, turned with them.
 */
export function RelationCard({
  arrow,
  fromName,
  toName,
  isMaster,
  meanings,
  bent,
  signs,
  labelEdit,
  focusLabel = false,
  locate,
  onChange,
  onLabelEditChange,
  onResetBend,
  onDelete,
  onClose,
}: RelationCardProps) {
  const { t } = useTranslation();
  // Read at once, not after the first render: the card is measured and placed
  // in that render, and is wider with a finger.
  const touch = useMediaQuery('(pointer: coarse)', false, { getInitialValueInEffect: false });
  const paper = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<Point | null>(null);
  const [board, setBoard] = useState({ width: 0, height: 0 });
  const [folded, setFolded] = useState(false);
  // Just folded by hand: placed again, at its new size.
  const placeAgain = useRef(false);
  // The pointer's offset inside the card while its header drags it.
  const grab = useRef<Point | null>(null);
  const [scrollbar, setScrollbar] = useState(0);
  // Opened under the pointer of a double click on a label, its presses go
  // through to the board for the time of that double click.
  const pressable = usePressableSoon(paper, position !== null);
  const labelInput = useRef<HTMLInputElement>(null);
  // A new one each time the cursor enters a label field.
  const typing = useRef({});
  const [expanded, setExpanded] = useState(MAP_COLORS.indexOf(arrow.color) >= MAP_COLORS_VISIBLE);
  const [label, typeLabel] = useLabelText(arrow.label);
  const [reverseLabel, typeReverseLabel] = useLabelText(arrow.reverseLabel);

  // Placed once it can be measured, then kept inside the board as it grows
  // (more colors, a second label): both need the card's size on screen, so
  // they run after every render and set the position only when it changes.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const card = { width: paper.current!.offsetWidth, height: paper.current!.offsetHeight };
    // A scrollbar (the card is taller than the board) takes its width from
    // the content: the card grows by it, so nothing is cut on the right. Its
    // width is settled first: the card is placed, and kept inside, as wide as
    // it will be seen (ticket #500, QA re-check).
    const bar = Math.max(0, card.width - paper.current!.clientWidth - 2 * CARD_BORDER);
    if (bar !== scrollbar) {
      // oxlint-disable-next-line react/set-state-in-effect
      setScrollbar(bar);
      return;
    }
    if (position === null || placeAgain.current) {
      const place = locate();
      if (position === null && !folded && coversControls(card, place)) {
        // Whole, it would lie on a handle or a label wherever it goes: it opens folded.
        setFolded(true);
        return;
      }
      placeAgain.current = false;
      setBoard(place.board);
      setPosition(placeRelationCard(card, place));
      return;
    }
    const inside = keepInside(position, card, board);
    if (inside.x !== position.x || inside.y !== position.y) setPosition(inside);
  });

  // The cursor goes in the label of a relation just drawn once the card is
  // placed and seen: a browser gives no focus to a field it does not show,
  // which is what `autoFocus` asked for, one render too early.
  const placed = position !== null;
  useLayoutEffect(() => {
    if (placed && focusLabel) labelInput.current!.focus();
  }, [placed, focusLabel]);

  const color = colorValue(arrow.color);
  const both = arrow.direction === 'both';
  const control = touch ? 44 : undefined;
  const caption = { fontWeight: 400, color: 'var(--text-muted)' };
  const colors = expanded ? MAP_COLORS : MAP_COLORS.slice(0, MAP_COLORS_VISIBLE);
  // A color is a disc in its target: 44 px to touch (AC16), the disc itself with a mouse.
  const swatch = touch ? { target: 44, disc: 32 } : { target: 22, disc: 22 };

  // Which of the two gives something up: each "Reimposta" item is off when it has nothing to undo.
  const fixedEnds = arrow.fromSide !== null || arrow.toSide !== null;

  // Two icon buttons joined as one control: the labels horizontal, or along the relation.
  const orientationChoice = (value: LabelOrientation, name: string) => {
    const chosen = arrow.labelOrientation === value;
    const side = touch ? 44 : 30;
    return (
      <Tooltip label={name}>
        <UnstyledButton
          aria-label={name}
          aria-pressed={chosen}
          onClick={() => onChange({ labelOrientation: value })}
          style={{
            width: side,
            height: side,
            display: 'grid',
            placeItems: 'center',
            color: chosen ? 'var(--text-primary)' : 'var(--text-muted)',
            background: chosen ? 'var(--mantine-color-default-hover)' : 'var(--bg-base)',
            border: `1px solid ${chosen ? 'var(--text-primary)' : 'var(--mantine-color-dark-4)'}`,
            borderRadius:
              value === 'horizontal'
                ? 'var(--mantine-radius-sm) 0 0 var(--mantine-radius-sm)'
                : '0 var(--mantine-radius-sm) var(--mantine-radius-sm) 0',
            // The two share the border between them.
            marginLeft: value === 'along' ? -1 : 0,
            // The chosen one's lighter border is drawn over its neighbor's.
            zIndex: chosen ? 1 : 0,
          }}
        >
          <LabelOrientationSample along={value === 'along'} />
        </UnstyledButton>
      </Tooltip>
    );
  };
  const orientation = (
    <Group gap={0} wrap="nowrap" style={{ flex: 'none' }}>
      {orientationChoice('horizontal', t('maps.arrow.labelsHorizontal'))}
      {orientationChoice('along', t('maps.arrow.labelsAlong'))}
    </Group>
  );

  const labelField = (which: LabelEdit['which']) => {
    const typedOnMap = labelEdit?.which === which;
    const towards = which === 'label' ? toName : fromName;
    return (
      <TextInput
        spellCheck
        style={{ flex: 1, minWidth: 0 }}
        size={touch ? 'md' : 'xs'}
        label={
          both ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {signs && <LabelSign angle={signs[which]} color={color} style={{ height: 16, borderRadius: 3 }} />}
              {t('maps.arrow.labelTowards', { name: towards })}
            </span>
          ) : (
            t('maps.arrow.label')
          )
        }
        value={typedOnMap ? labelEdit.text : which === 'label' ? label : reverseLabel}
        maxLength={MAX_ARROW_LABEL_LENGTH}
        ref={which === 'label' ? labelInput : undefined}
        onFocus={() => {
          typing.current = {};
        }}
        onChange={(event) => {
          const text = event.currentTarget.value;
          if (typedOnMap) return onLabelEditChange(text);
          onChange(
            which === 'label'
              ? arrowLabelPatch('label', typeLabel(text))
              : arrowLabelPatch('reverse', typeReverseLabel(text)),
            typing.current,
          );
        }}
        styles={{
          label: caption,
          input: {
            minHeight: control,
            borderColor: typedOnMap ? 'var(--accent-primary)' : undefined,
          },
        }}
      />
    );
  };

  const choices = <Value extends string>(
    name: string,
    values: Value[],
    chosen: Value,
    nameOf: (value: Value) => string,
    sample: (value: Value) => React.ReactNode,
    onPick: (value: Value) => void,
  ) => (
    <Box role="group" aria-label={name}>
      <Text size="xs" c="dimmed" mb={3}>
        {name}
      </Text>
      <SimpleGrid cols={3} spacing={6}>
        {values.map((value) => (
          <UnstyledButton
            key={value}
            aria-label={nameOf(value)}
            aria-pressed={value === chosen}
            title={nameOf(value)}
            onClick={() => onPick(value)}
            style={{
              height: touch ? 44 : 38,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 'var(--mantine-radius-sm)',
              border: `1px solid ${value === chosen ? 'var(--text-primary)' : 'var(--mantine-color-dark-4)'}`,
              background: value === chosen ? 'var(--mantine-color-default-hover)' : 'var(--bg-base)',
            }}
          >
            {sample(value)}
          </UnstyledButton>
        ))}
      </SimpleGrid>
    </Box>
  );

  const headChoices = (name: string, chosen: ArrowHead, field: 'head' | 'reverseHead') =>
    choices(
      name,
      ARROW_HEADS,
      chosen,
      (head) => t(`maps.arrow.heads.${head}`),
      (head) => <ArrowHeadSample shape={head} color={color} />,
      (head) => onChange({ [field]: head }),
    );

  return (
    <Paper
      ref={paper}
      role="dialog"
      aria-label={t('maps.arrow.title')}
      className="nodrag nopan nowheel"
      shadow="md"
      radius="md"
      p="sm"
      w={(touch ? 324 : 292) + scrollbar}
      style={{
        position: 'absolute',
        left: position?.x ?? 0,
        top: position?.y ?? 0,
        // Unseen for the one frame before it is measured and placed.
        visibility: position ? undefined : 'hidden',
        pointerEvents: pressable ? undefined : 'none',
        maxHeight: 'calc(100% - 16px)',
        overflowY: 'auto',
        background: 'var(--bg-raised)',
        border: `${CARD_BORDER}px solid var(--mantine-color-dark-4)`,
        zIndex: 6,
      }}
    >
      <Stack gap="xs">
        <Group
          gap={8}
          wrap="nowrap"
          data-testid="relation-card-header"
          style={{ cursor: 'grab', touchAction: 'none', userSelect: 'none' }}
          onPointerDown={(event: React.PointerEvent<HTMLDivElement>) => {
            if (event.button !== 0 || (event.target as Element).closest('button')) return;
            // A drag of the card must not select the page's text on its way.
            event.preventDefault();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            grab.current = { x: event.clientX - position!.x, y: event.clientY - position!.y };
          }}
          onPointerMove={(event) => {
            if (!grab.current) return;
            const card = { width: paper.current!.offsetWidth, height: paper.current!.offsetHeight };
            setPosition(
              keepInside({ x: event.clientX - grab.current.x, y: event.clientY - grab.current.y }, card, board),
            );
          }}
          onPointerUp={() => {
            grab.current = null;
          }}
          onPointerCancel={() => {
            grab.current = null;
          }}
        >
          <DotsSixVerticalIcon size={16} color="var(--text-muted)" aria-hidden />
          <Text ff="var(--font-display)" size="lg" fw={600} lh={1.2} style={{ flex: 1 }}>
            {t('maps.arrow.title')}
          </Text>
          <ActionIcon
            variant="subtle"
            color="gray"
            size={touch ? 44 : 'sm'}
            aria-expanded={!folded}
            aria-label={folded ? t('maps.arrow.unfoldCard') : t('maps.arrow.foldCard')}
            onClick={() => {
              placeAgain.current = !folded;
              setFolded(!folded);
            }}
          >
            {folded ? <CaretDownIcon size={16} /> : <CaretUpIcon size={16} />}
          </ActionIcon>
          <CloseButton aria-label={t('common.close')} size={touch ? 44 : 'sm'} onClick={onClose} />
        </Group>
        <Text size="xs" c="dimmed" mt={-6}>
          {t(
            both ? 'maps.arrow.endsBoth' : arrow.direction === 'none' ? 'maps.arrow.endsNone' : 'maps.arrow.endsForward',
            { from: fromName, to: toName },
          )}
        </Text>
        {!folded && (
          <Box>
            <Text size="xs" c="dimmed" mb={3}>
              {t('maps.arrow.direction')}
            </Text>
            <SegmentedControl
              fullWidth
              size="xs"
              aria-label={t('maps.arrow.direction')}
              value={arrow.direction}
              onChange={(value) => onChange(arrowDirectionPatch(value as ArrowDirection))}
              data={[
                { value: 'forward', label: t('maps.arrow.forward') },
                { value: 'both', label: t('maps.arrow.both') },
                { value: 'none', label: t('maps.arrow.none') },
              ]}
              styles={{ label: { minHeight: control, display: 'grid', placeItems: 'center' } }}
            />
          </Box>
        )}
        {/* The orientation is one choice for both labels: it sits beside the first field only. */}
        <Group gap={6} wrap="nowrap" align="flex-end">
          {labelField('label')}
          {!folded && orientation}
        </Group>
        {!folded && (
          <>
            {both && labelField('reverse')}
            <Box>
              <Text size="xs" c="dimmed" mb={3}>
                {t('maps.color')}
              </Text>
              <Group gap={touch ? 2 : 7} align="center" role="radiogroup" aria-label={t('maps.color')}>
                {colors.map((option: MapColor) => (
                  <UnstyledButton
                    key={option}
                    role="radio"
                    aria-checked={arrow.color === option}
                    aria-label={t(`maps.colors.${option}`)}
                    title={meanings?.[option] ? `${t(`maps.colors.${option}`)}: ${meanings[option]}` : undefined}
                    onClick={() => onChange({ color: option })}
                    style={{ width: swatch.target, height: swatch.target, display: 'grid', placeItems: 'center' }}
                  >
                    <span
                      style={{
                        width: swatch.disc,
                        height: swatch.disc,
                        borderRadius: '50%',
                        background: colorValue(option),
                        boxShadow:
                          arrow.color === option
                            ? '0 0 0 2px var(--bg-raised), 0 0 0 4px var(--text-primary)'
                            : undefined,
                      }}
                    />
                  </UnstyledButton>
                ))}
                <Anchor
                  component="button"
                  type="button"
                  size="xs"
                  mih={control}
                  miw={control}
                  onClick={() => setExpanded((e) => !e)}
                >
                  {expanded ? t('maps.arrow.colorsLess') : t('maps.arrow.colorsMore')}
                </Anchor>
              </Group>
              {meanings && (
                <Text size="xs" c="dimmed" mt={6}>
                  {meanings[arrow.color]
                    ? t('maps.legend.colorMeans', { meaning: meanings[arrow.color] })
                    : t('maps.legend.colorMeansNothing')}
                </Text>
              )}
            </Box>
            {choices(
              t('maps.arrow.lineStyle'),
              LINE_STYLES,
              arrow.lineStyle,
              (style) => t(`maps.arrow.lineStyles.${style}`),
              (style) => <LineStyleSample style={style} color={color} />,
              (style) => onChange({ lineStyle: style }),
            )}
            {arrow.direction === 'forward' && headChoices(t('maps.arrow.head'), arrow.head, 'head')}
            {both && headChoices(t('maps.arrow.headTowards', { name: toName }), arrow.head, 'head')}
            {both && headChoices(t('maps.arrow.headTowards', { name: fromName }), arrow.reverseHead, 'reverseHead')}
            {isMaster && (
              <Switch
                label={t('maps.masterOnlyArrow')}
                checked={arrow.masterOnly}
                onChange={(event) => onChange({ masterOnly: event.currentTarget.checked })}
                styles={{ body: { minHeight: control, alignItems: 'center' } }}
              />
            )}
            <Group
              justify="space-between"
              gap={4}
              pt={8}
              style={{ borderTop: '1px solid var(--border-default)' }}
            >
              <Menu position="top-start" withinPortal>
                <Menu.Target>
                  <Button
                    variant="subtle"
                    color="gray"
                    size="compact-sm"
                    mih={control}
                    disabled={!bent && !fixedEnds}
                    rightSection={<CaretDownIcon size={12} aria-hidden />}
                  >
                    {t('maps.arrow.reset')}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item mih={control} disabled={!bent} onClick={onResetBend}>
                    {t('maps.arrow.resetBend')}
                  </Menu.Item>
                  <Menu.Item mih={control} disabled={!fixedEnds} onClick={() => onChange({ fromSide: null, toSide: null })}>
                    {t('maps.arrow.autoEnds')}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
              <Button variant="subtle" color="danger" size="compact-sm" mih={control} onClick={onDelete}>
                {t('maps.arrow.delete')}
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Paper>
  );
}
