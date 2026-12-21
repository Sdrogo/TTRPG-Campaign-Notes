import { useRef, useState, type KeyboardEvent } from 'react';
import { Drawer, Popover, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { DiceFiveIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { useReadOnly } from '../../hooks/useViewAs';
import { NameGeneratorPanel } from './NameGeneratorPanel';
import type { NameGeneratorMode } from './nameGeneratorMode';

interface NameGeneratorPopoverProps {
  roomId: string;
  mode: NameGeneratorMode;
  /** Gets the name clicked; the popover closes right after. */
  onPick: (name: string) => void;
  /**
   * Keeps the caller's selection where it is (the description's toolbar): the dice
   * doesn't take focus on mouse down.
   */
  keepSelection?: boolean;
}

/**
 * The dice that opens the name generator (ticket #494, FR-D18): a popover below it,
 * right-aligned and 360px wide, or a bottom sheet on a phone. Escape closes it and puts
 * focus back on the dice (as #464 does for the spotlight star); picking a name leaves
 * focus where `onPick` put it. Shown only where the caller lets the member edit, and
 * never while the Master views the Room as someone else (FR-V3): there it renders
 * nothing.
 */
export function NameGeneratorPopover({ roomId, mode, onPick, keepSelection = false }: NameGeneratorPopoverProps) {
  const { t } = useTranslation();
  const readOnly = useReadOnly();
  const phone = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const [opened, setOpened] = useState(false);
  const dice = useRef<HTMLButtonElement>(null);
  if (readOnly) return null;

  const closeToDice = () => {
    setOpened(false);
    dice.current?.focus({ preventScroll: true });
  };
  const pick = (name: string) => {
    setOpened(false);
    onPick(name);
  };
  // Escape closes the generator, unless it is closing the nationality list inside it.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    if ((event.target as HTMLElement).getAttribute('aria-expanded') === 'true') return;
    event.stopPropagation();
    closeToDice();
  };

  const title = t('nameGenerator.title');
  const button = (
    <LabeledActionIcon
      ref={dice}
      variant="subtle"
      color="gray"
      size={mode === 'field' ? 'sm' : 'md'}
      className="name-generator-dice"
      aria-label={title}
      aria-haspopup="dialog"
      aria-expanded={opened}
      onMouseDown={keepSelection ? (event) => event.preventDefault() : undefined}
      onClick={() => (opened ? closeToDice() : setOpened(true))}
    >
      <DiceFiveIcon size={18} />
    </LabeledActionIcon>
  );
  const panel = <NameGeneratorPanel roomId={roomId} mode={mode} phone={phone} onPick={pick} />;

  if (phone) {
    return (
      <>
        {button}
        <Drawer
          opened={opened}
          onClose={closeToDice}
          position="bottom"
          size="auto"
          title={title}
          returnFocus={false}
          // Escape goes through `onKeyDown`, so the nationality list can keep it to itself.
          closeOnEscape={false}
          closeButtonProps={{ 'aria-label': t('common.close') }}
          classNames={{ content: 'bookmark-sheet' }}
        >
          <div className="bookmark-sheet-grip" aria-hidden="true" />
          <div onKeyDown={onKeyDown}>{opened && panel}</div>
        </Drawer>
      </>
    );
  }
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      width={360}
      // Flips above the dice when there is more room there, else slides up into the
      // window (over the dice if need be): the footer is always on screen.
      middlewares={{ flip: true, shift: { crossAxis: true, padding: 8 } }}
      shadow="md"
      trapFocus
      returnFocus={false}
      closeOnEscape={false}
      withinPortal
    >
      <Popover.Target>{button}</Popover.Target>
      <Popover.Dropdown
        className="name-generator-dropdown"
        role="dialog"
        aria-label={title}
        onKeyDown={onKeyDown}
      >
        {/* An Escape layer for Mantine (it drops the attribute from the dropdown itself):
            Escape here doesn't also close the "New Document" dialog around it. */}
        <div data-mantine-escape-popover>
          {/* Focus starts on the title, not on the nationality, which would open its list. */}
          <Text fw={600} size="sm" mb="sm" tabIndex={-1} data-autofocus className="name-generator-title">
            {title}
          </Text>
          {panel}
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
