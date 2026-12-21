import { useState } from 'react';
import { Button, Group, Menu } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useNavigate } from 'react-router-dom';
import {
  CopyIcon,
  DownloadSimpleIcon,
  EyeIcon,
  GearIcon,
  MagicWandIcon,
  PlusIcon,
  SignOutIcon,
  UploadSimpleIcon,
  UserPlusIcon,
} from '@phosphor-icons/react';
import { memberDisplayName } from '../lib/members';
import { VIEW_AS_PARAM } from '../lib/viewAs';
import type { Member } from '../types/member';
import { ActionsMenu } from './ActionsMenu';
import { DuplicateRoomModal } from './DuplicateRoomModal';
import { ExportRoomModal } from './ExportRoomModal';
import { ImportDocumentsModal } from './importing/ImportDocumentsModal';
import { InviteModal } from './InviteModal';
import { GenerateMentionsModal } from './mentions/GenerateMentionsModal';
import { LeaveRoomModal } from './LeaveRoomModal';
import { useTranslation } from 'react-i18next';
import { useBackState } from '../lib/backNav';

interface RoomTitleActionsProps {
  roomId: string;
  roomName: string;
  /** Shows the setup and invite buttons, like on the Room's card. */
  isAdmin: boolean;
  /** Shows the setup button too: a Master reads the visibility history there (spec 22). */
  isMaster?: boolean;
  /** Shows the import button: whoever may create Documents in the Room (spec 27 Decision 10). */
  canImport?: boolean;
  /** The signed-in user, who can leave the Room. */
  currentUserId: string;
  /** Called once the user has left, to take them off the Room's pages. */
  onLeft: () => void;
  /**
   * For the Master: the members they can preview the Room as (spec 22b),
   * offered under "View as". Absent for everyone else.
   */
  viewAsMembers?: Member[];
  /**
   * The page's create actions (a custom Section's "Crea Documento" and "Nuova
   * mappa", ticket #488): filled buttons before the others on a wide screen,
   * at the top of the menu on a phone. Pass only those the viewer may use.
   */
  createActions?: { key: string; label: string; onClick: () => void }[];
}

/**
 * The Room's actions in its pages' heading (ticket 84 Decision 8): "Vedi come"
 * a Player (the Master, spec 22b) and "Invita" (an Administrator) as labelled
 * buttons on a wide screen, then one labelled, grouped Actions menu: import of
 * Documents (whoever may create them, spec 27 Decision 10) and export (spec
 * 23), generated mentions (spec 39), the setup (Administrator or Master),
 * Duplicate (the Master, spec 33) and Leave, and "All tools" at the bottom
 * (the Tools page, Decision 9). On a phone the two buttons move to the top of
 * the menu, under the page's create actions when it has some (ticket #488).
 */
export function RoomTitleActions({
  roomId,
  roomName,
  isAdmin,
  isMaster = false,
  canImport = false,
  currentUserId,
  onLeft,
  viewAsMembers,
  createActions = [],
}: RoomTitleActionsProps) {
  const { t } = useTranslation();
  const backState = useBackState();
  const navigate = useNavigate();
  const wide = useMediaQuery('(min-width: 48em)', true);
  const [inviteOpened, setInviteOpened] = useState(false);
  const [leaveOpened, setLeaveOpened] = useState(false);
  const [exportOpened, setExportOpened] = useState(false);
  const [importOpened, setImportOpened] = useState(false);
  const [duplicateOpened, setDuplicateOpened] = useState(false);
  const [generatingMentions, setGeneratingMentions] = useState(false);
  const viewAs = viewAsMembers ?? [];
  const viewAsMember = (member: Member) => void navigate({ search: `?${VIEW_AS_PARAM}=${member.userId}` });

  return (
    <Group gap="xs" wrap="nowrap">
      {wide &&
        createActions.map((action) => (
          <Button key={action.key} leftSection={<PlusIcon size={18} />} onClick={action.onClick}>
            {action.label}
          </Button>
        ))}
      {wide && viewAs.length > 0 && (
        <Menu position="bottom-end" shadow="md">
          <Menu.Target>
            <Button variant="default" leftSection={<EyeIcon size={18} aria-hidden="true" />}>
              {t('viewAs.action')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{t('viewAs.menuLabel')}</Menu.Label>
            {viewAs.map((member) => (
              <Menu.Item key={member.userId} onClick={() => viewAsMember(member)}>
                {memberDisplayName(member)}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
      {wide && isAdmin && (
        <Button variant="default" leftSection={<UserPlusIcon size={18} aria-hidden="true" />} onClick={() => setInviteOpened(true)}>
          {t('rooms.invite')}
        </Button>
      )}
      <ActionsMenu
        aria-label={t('rooms.actions', { name: roomName })}
        footer={{ label: t('common.allTools'), to: `/rooms/${roomId}/tools`, state: backState }}
        groups={[
          {
            key: 'create',
            items: createActions.map((action) => ({
              key: action.key,
              label: action.label,
              icon: <PlusIcon size={18} />,
              onClick: action.onClick,
              hidden: wide,
            })),
          },
          {
            key: 'share',
            label: t('actions.groups.share'),
            items: [
              {
                key: 'invite',
                label: t('rooms.invite'),
                icon: <UserPlusIcon size={18} />,
                onClick: () => setInviteOpened(true),
                hidden: wide || !isAdmin,
              },
            ],
          },
          {
            key: 'viewAs',
            label: t('viewAs.menuLabel'),
            items: viewAs.map((member) => ({
              key: member.userId,
              label: memberDisplayName(member),
              icon: <EyeIcon size={18} />,
              onClick: () => viewAsMember(member),
              hidden: wide,
            })),
          },
          {
            key: 'importExport',
            label: t('actions.groups.importExport'),
            items: [
              {
                key: 'import',
                label: t('documentImport.action'),
                description: t('actions.describe.importDocuments'),
                icon: <UploadSimpleIcon size={18} />,
                onClick: () => setImportOpened(true),
                hidden: !canImport,
              },
              {
                key: 'export',
                label: t('export.title'),
                description: t('actions.describe.exportRoom'),
                icon: <DownloadSimpleIcon size={18} />,
                onClick: () => setExportOpened(true),
              },
            ],
          },
          {
            key: 'contents',
            label: t('actions.groups.contents'),
            items: [
              {
                key: 'mentions',
                label: t('mentionSuggestions.action'),
                description: t('actions.describe.generateMentions'),
                icon: <MagicWandIcon size={18} />,
                onClick: () => setGeneratingMentions(true),
              },
            ],
          },
          {
            key: 'room',
            label: t('actions.groups.room'),
            items: [
              {
                key: 'setup',
                label: t('rooms.setup'),
                icon: <GearIcon size={18} />,
                to: `/rooms/${roomId}/setup`,
                state: backState,
                hidden: !isAdmin && !isMaster,
              },
              {
                key: 'duplicate',
                label: t('rooms.duplicate.action'),
                icon: <CopyIcon size={18} />,
                onClick: () => setDuplicateOpened(true),
                hidden: !isMaster,
              },
              {
                key: 'leave',
                label: t('common.leave'),
                icon: <SignOutIcon size={18} />,
                onClick: () => setLeaveOpened(true),
                danger: true,
              },
            ],
          },
        ]}
      />
      {isAdmin && (
        <InviteModal opened={inviteOpened} onClose={() => setInviteOpened(false)} roomId={roomId} />
      )}
      <ExportRoomModal
        opened={exportOpened}
        onClose={() => setExportOpened(false)}
        roomId={roomId}
      />
      {canImport && (
        <ImportDocumentsModal
          opened={importOpened}
          onClose={() => setImportOpened(false)}
          roomId={roomId}
        />
      )}
      {isMaster && (
        <DuplicateRoomModal
          opened={duplicateOpened}
          onClose={() => setDuplicateOpened(false)}
          roomId={roomId}
          roomName={roomName}
        />
      )}
      {generatingMentions && (
        <GenerateMentionsModal
          roomId={roomId}
          documentId={null}
          onClose={() => setGeneratingMentions(false)}
        />
      )}
      <LeaveRoomModal
        opened={leaveOpened}
        onClose={() => setLeaveOpened(false)}
        onLeft={onLeft}
        roomId={roomId}
        roomName={roomName}
        currentUserId={currentUserId}
        isAdmin={isAdmin}
      />
    </Group>
  );
}
