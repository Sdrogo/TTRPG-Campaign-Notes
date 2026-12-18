import { useRef, useState } from 'react';
import { StarIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import type { BookmarkTargetProps } from '../../types/bookmark';
import type { Member } from '../../types/member';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { SpotlightModal } from './SpotlightModal';

type SpotlightButtonProps = BookmarkTargetProps & {
  roomId: string;
  /** The Document's or map's name, for the dialog. */
  name: string;
  members: Member[];
  size?: 'xs' | 'sm' | 'md' | 'lg';
};

/**
 * The Master's star, "Metti in evidenza" (ticket #450, AC6), beside the
 * bookmark button: it opens the spotlight dialog, for a Document or a map
 * (`mapId`, ticket #467). Shown to a Master only,
 * never while previewing as a member: the caller decides, and the backend
 * answers 403 to a Player anyway.
 *
 * The dialog is mounted only while open, so Mantine's own focus return never
 * sees it open and has nothing to go back to: closing it, by any way, puts
 * focus back on this star itself (ticket #464, WCAG 2.4.3), without scrolling.
 */
export function SpotlightButton({ roomId, name, members, size = 'lg', ...target }: SpotlightButtonProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const star = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpened(false);
    star.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <LabeledActionIcon
        ref={star}
        variant="subtle"
        color="gray"
        size={size}
        aria-label={t('bookmarks.spotlight.action')}
        onClick={() => setOpened(true)}
      >
        <StarIcon size={size === 'xs' ? 16 : 22} />
      </LabeledActionIcon>
      {opened && (
        <SpotlightModal roomId={roomId} {...target} name={name} members={members} onClose={close} />
      )}
    </>
  );
}
