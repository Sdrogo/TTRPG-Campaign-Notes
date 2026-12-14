import { useState } from 'react';
import { StarIcon } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import type { Member } from '../../types/member';
import { LabeledActionIcon } from '../LabeledActionIcon';
import { SpotlightModal } from './SpotlightModal';

interface SpotlightButtonProps {
  roomId: string;
  documentId: string;
  documentName: string;
  members: Member[];
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

/**
 * The Master's star, "Metti in evidenza" (ticket #450, AC6), beside the
 * bookmark button: it opens the spotlight dialog. Shown to a Master only,
 * never while previewing as a member: the caller decides, and the backend
 * answers 403 to a Player anyway.
 */
export function SpotlightButton({ roomId, documentId, documentName, members, size = 'lg' }: SpotlightButtonProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  return (
    <>
      <LabeledActionIcon
        variant="subtle"
        color="gray"
        size={size}
        aria-label={t('bookmarks.spotlight.action')}
        onClick={() => setOpened(true)}
      >
        <StarIcon size={size === 'xs' ? 16 : 22} />
      </LabeledActionIcon>
      {opened && (
        <SpotlightModal
          roomId={roomId}
          documentId={documentId}
          documentName={documentName}
          members={members}
          onClose={() => setOpened(false)}
        />
      )}
    </>
  );
}
