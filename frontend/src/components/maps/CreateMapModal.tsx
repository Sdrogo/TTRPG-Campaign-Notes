import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCreateMap } from '../../hooks/useMaps';
import type { Member } from '../../types/member';
import type { DocumentVisibility } from '../../types/document';
import { MapFormModal } from './MapFormModal';

interface CreateMapModalProps {
  roomId: string;
  members: Member[];
  /** The signed-in user, the new map's creator. */
  creatorId: string;
  /** The Room's default visibility, the form's starting choice. */
  defaultVisibility?: DocumentVisibility;
  onClose: () => void;
}

/**
 * The "new map" window (spec 28 Decision 1, spec 38 Decision 1: a free board
 * or a geographic map), shared by the Maps page and a custom Section's
 * heading (ticket #488) so the two can't drift apart. Mounted while open; on
 * success it opens the new map.
 */
export function CreateMapModal({ roomId, members, creatorId, defaultVisibility, onClose }: CreateMapModalProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createMap = useCreateMap(roomId);
  return (
    <MapFormModal
      title={t('maps.create')}
      initialValues={{
        name: '',
        description: '',
        visibility: defaultVisibility ?? 'room',
        selectiveUserIds: [],
        kind: 'free',
      }}
      kindChoice
      members={members}
      creatorId={creatorId}
      submitLabel={t('maps.create')}
      submitting={createMap.isPending}
      error={createMap.error?.message ?? null}
      onClose={onClose}
      onSubmit={(values) =>
        createMap.mutate(values, {
          onSuccess: (created) => void navigate(`/rooms/${roomId}/maps/${created.id}`),
        })
      }
    />
  );
}
