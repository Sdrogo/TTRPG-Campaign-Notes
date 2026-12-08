import { useState } from 'react';
import { TrailLink } from '../TrailLink';
import { Anchor, Badge, Button, Group, Modal, Stack, Text, Tooltip } from '@mantine/core';
import {
  ArrowBendUpLeftIcon,
  ArrowFatLineUpIcon,
  CheckCircleIcon,
  EyeIcon,
  FilePlusIcon,
  LinkSimpleIcon,
  PencilSimpleIcon,
  PushPinIcon,
  SpeakerHighIcon,
  StopIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { ActionsMenu, type ActionGroup } from '../ActionsMenu';
import { UserAvatar } from '../UserAvatar';
import { CharacterAvatar } from '../CharacterAvatar';
import { ImageThumbnailGrid } from '../ImageThumbnailGrid';
import { ImageViewerModal } from '../ImageViewerModal';
import { VisibilityBadge } from '../VisibilityBadge';
import { RevealedBadge } from '../RevealedBadge';
import { CommentComposer } from './CommentComposer';
import { AddReaction, ReactionChips } from './CommentReactions';
import { useToggleReaction, type CommentFlag } from '../../hooks/useComments';
import { notifyError, notifySuccess } from '../../lib/notify';
import { MentionText } from '../mentions/MentionText';
import { displayNameFor, findMember, memberDisplayName } from '../../lib/members';
import { isEdited } from '../../lib/comments';
import { formatAbsoluteTime, formatRelativeTime } from '../../lib/time';
import type { Character } from '../../types/character';
import type { Comment, CommentFormValues, PromotionTarget } from '../../types/comment';
import { useReadOnly } from '../../hooks/useViewAs';
import { useReadAloud } from '../../hooks/useReadAloud';
import { commentSpeech, speechSupported } from '../../lib/speech';
import { useDocumentMentions } from '../../hooks/useDocumentMentions';
import type { DocumentVisibility } from '../../types/document';
import type { Member } from '../../types/member';
import type { Tag } from '../../types/tag';
import { useTranslation } from 'react-i18next';

interface CommentItemProps {
  roomId: string;
  comment: Comment;
  members: Member[];
  /** What the viewer may write as, offered when they edit the Comment. */
  characters: Character[];
  currentUserId: string;
  onUpdate: (values: CommentFormValues, onDone: () => void) => void;
  updating: boolean;
  onDelete: () => void;
  deleting: boolean;
  /** Opens a reply under this Comment (spec 19); no Reply action without it. */
  onReply?: () => void;
  /**
   * Who this Comment answers, for a reply drawn at the last indentation level
   * below a deeper parent (spec 19 Decision 1).
   */
  inReplyTo?: string;
  /** Limits on the visibility an edit may pick: a reply's parent's (spec 19). */
  visibilityLevels?: DocumentVisibility[];
  granteeIds?: string[] | null;
  /** Posted since the viewer's previous visit (spec 19b): marked "New". */
  isNew?: boolean;
  /** Another member just added or edited it (spec 52_3): it glows once. */
  glowing?: boolean;
  /**
   * Pins or unpins it, resolves or reopens its branch (spec 19c). Offered
   * only where the backend's `canPin`/`canResolve` allow it.
   */
  onSetFlag?: (flag: CommentFlag, on: boolean) => void;
  /** A pin or resolve change on this Comment is on its way. */
  settingFlag?: boolean;
  /**
   * Starts promoting its text into the description or a new Document (spec
   * 19c Decision 5). Offered only where the backend's `canPromote` allows it.
   */
  onPromote?: (target: PromotionTarget) => void;
  /** This visit opened it as revealed to the viewer (spec 22): marked so. */
  isRevealed?: boolean;
  /** The Master's Reveal action (spec 22 Decision 1); absent for everyone else. */
  onReveal?: () => void;
  /** The Room's Main Tags, for the "Post as" picker while editing (spec 88). */
  mainTags?: Tag[];
}

/**
 * One Comment (spec 88_3): avatar, a line with the author's name, time and
 * badges, the text without a box around it, then reactions, Reply and a
 * labelled "Azioni" menu with everything else. Edit and delete appear only
 * when the backend's `canEdit`/`canDelete` allow them; a deleted Comment shows
 * as a placeholder. A Comment written as a Character (D-24) leads with the
 * Character's picture and name, linked to its Document, and names the real
 * author underneath.
 */
export function CommentItem({
  roomId,
  comment,
  members,
  characters,
  currentUserId,
  onUpdate,
  updating,
  onDelete,
  deleting,
  onReply,
  inReplyTo,
  visibilityLevels,
  granteeIds,
  isNew = false,
  glowing = false,
  onSetFlag,
  settingFlag = false,
  onPromote,
  isRevealed = false,
  onReveal,
  mainTags,
}: CommentItemProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  // Previewing as a member (spec 22b): nothing can be changed.
  const readOnly = useReadOnly();
  const toggleReaction = useToggleReaction(roomId, comment.documentId);
  const onToggleReaction = (emoji: string, add: boolean) =>
    toggleReaction.mutate({ commentId: comment.id, emoji, add }, { onError: notifyError });
  const author = findMember(members, comment.authorId);
  const authorName = memberDisplayName(author);
  const isMine = comment.authorId === currentUserId;
  const character = comment.asCharacter;
  const shownName = character ? character.name : authorName;

  // The Character it was written as stays pickable while editing, even if
  // the author no longer plays it.
  const initialAsDocumentId = character?.documentId ?? null;
  const editCharacters =
    character && !characters.some((c) => c.documentId === character.documentId)
      ? [character, ...characters]
      : characters;

  const you = isMine && (
    <Text span size="xs" c="dimmed" fw={400}>
      {' '}
      {t('comments.you')}
    </Text>
  );
  const mentions = useDocumentMentions();
  const reading = useReadAloud(`comment:${comment.id}`, () =>
    commentSpeech(t('speech.commentBy', { name: shownName }), comment.body, mentions),
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const live = !comment.deleted;

  // The address search and "Mentioned in" already lead to (spec 20, 21).
  const copyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}#comment-${comment.id}`;
    navigator.clipboard
      .writeText(url)
      .then(() => notifySuccess(t('comments.actions.linkCopied')), notifyError);
  };

  // The rest of a Comment's actions, grouped behind one labelled menu
  // (spec 88_3, ticket 84 Decision 8); each only when the viewer may use it.
  const groups: ActionGroup[] = [
    {
      key: 'read',
      label: t('comments.actions.read'),
      items: [
        {
          key: 'listen',
          label: reading.status === 'idle' ? t('speech.commentListen') : t('speech.commentStop'),
          icon: reading.status === 'idle' ? <SpeakerHighIcon size={16} /> : <StopIcon size={16} />,
          onClick: reading.status === 'idle' ? reading.play : reading.stop,
          hidden: !live || !comment.body.trim() || !speechSupported(),
        },
        {
          key: 'link',
          label: t('comments.actions.copyLink'),
          icon: <LinkSimpleIcon size={16} />,
          onClick: copyLink,
          hidden: !live,
        },
      ],
    },
    {
      key: 'organize',
      label: t('comments.actions.organize'),
      items: [
        {
          key: 'pin',
          label: comment.pinnedAt === null ? t('comments.pin') : t('comments.unpin'),
          icon: <PushPinIcon size={16} />,
          onClick: () => onSetFlag?.('pin', comment.pinnedAt === null),
          disabled: settingFlag,
          hidden: !onSetFlag || !comment.canPin,
        },
        {
          key: 'resolve',
          label: comment.resolvedAt === null ? t('comments.resolve') : t('comments.reopen'),
          icon: <CheckCircleIcon size={16} />,
          onClick: () => onSetFlag?.('resolve', comment.resolvedAt === null),
          disabled: settingFlag,
          hidden: !onSetFlag || !comment.canResolve,
        },
      ],
    },
    {
      key: 'master',
      label: t('comments.actions.master'),
      items: [
        {
          key: 'promote-description',
          label: t('comments.actions.promoteIntoDescription'),
          icon: <ArrowFatLineUpIcon size={16} />,
          onClick: () => onPromote?.('description'),
          hidden: !onPromote || !comment.canPromote,
        },
        {
          key: 'promote-document',
          label: t('comments.actions.promoteIntoDocument'),
          icon: <FilePlusIcon size={16} />,
          onClick: () => onPromote?.('document'),
          hidden: !onPromote || !comment.canPromote,
        },
        {
          key: 'reveal',
          label: t('reveal.action'),
          icon: <EyeIcon size={16} />,
          onClick: onReveal,
          hidden: !onReveal || !live || comment.visibility === 'room',
        },
      ],
    },
    {
      key: 'change',
      items: [
        {
          key: 'edit',
          label: t('common.edit'),
          icon: <PencilSimpleIcon size={16} />,
          onClick: () => setEditing(true),
          hidden: !comment.canEdit || readOnly,
        },
        {
          key: 'delete',
          label: t('common.delete'),
          icon: <TrashIcon size={16} />,
          onClick: () => setConfirmingDelete(true),
          danger: true,
          hidden: !comment.canDelete || readOnly,
        },
      ],
    },
  ];

  return (
    <Group
      id={`comment-${comment.id}`}
      align="flex-start"
      gap="sm"
      wrap="nowrap"
      className="comment-item"
      data-glow={glowing || undefined}
      data-testid="comment-item"
    >
      {character ? (
        <CharacterAvatar character={character} size="md" mt={2} />
      ) : (
        <UserAvatar user={author} size="md" mt={2} />
      )}
      <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
        {inReplyTo && (
          <Text size="xs" c="dimmed">
            {t('comments.inReplyTo', { name: inReplyTo })}
          </Text>
        )}
        {editing ? (
          <CommentComposer
            roomId={roomId}
            members={members}
            currentUserId={currentUserId}
            submitLabel={t('common.save')}
            initialValues={{
              body: comment.body,
              visibility: comment.visibility,
              selectiveUserIds: comment.selectiveUserIds,
              newImages: [],
              removedImageIds: [],
              asDocumentId: initialAsDocumentId,
            }}
            existingImages={comment.images}
            characters={editCharacters}
            mainTags={mainTags}
            // The current level and grants stay pickable even when the parent
            // was narrowed since: keeping them is not a change.
            visibilityLevels={
              visibilityLevels && [...new Set([...visibilityLevels, comment.visibility])]
            }
            granteeIds={granteeIds && [...new Set([...granteeIds, ...comment.selectiveUserIds])]}
            onSubmit={(values) =>
              onUpdate(
                // Unchanged, the Character is omitted so the backend keeps
                // it rather than checking again that the author may use it.
                values.asDocumentId === initialAsDocumentId
                  ? { ...values, asDocumentId: undefined }
                  : values,
                () => setEditing(false),
              )
            }
            submitting={updating}
            onCancel={() => setEditing(false)}
            autoFocus
          />
        ) : (
          <>
            <Group gap={8} wrap="wrap" align="baseline" className="comment-head">
              {character ? (
                <>
                  <Anchor
                    component={TrailLink}
                    to={`/rooms/${roomId}/documents/${character.documentId}`}
                    size="sm"
                    fw={700}
                    c="var(--text-primary)"
                    className="comment-character-name"
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {character.name}
                  </Anchor>
                  <Text size="xs" c="dimmed">
                    {t('characters.writtenBy', { name: authorName })}
                    {you}
                  </Text>
                </>
              ) : (
                <Text size="sm" fw={700} style={{ overflowWrap: 'anywhere' }}>
                  {authorName}
                  {you}
                </Text>
              )}
              <Tooltip label={formatAbsoluteTime(comment.createdAt)} withArrow>
                <Text size="xs" c="dimmed" component="time" dateTime={comment.createdAt}>
                  {formatRelativeTime(comment.createdAt)}
                </Text>
              </Tooltip>
              {isEdited(comment) && (
                <Tooltip label={t('comments.editedAt', { date: formatAbsoluteTime(comment.updatedAt) })} withArrow>
                  <Text size="xs" c="dimmed">
                    {t('comments.edited')}
                  </Text>
                </Tooltip>
              )}
              {comment.visibility !== 'room' && (
                <VisibilityBadge visibility={comment.visibility} size="xs" />
              )}
              {isNew && (
                <Badge size="xs" variant="filled" color="accent">
                  {t('comments.new')}
                </Badge>
              )}
              {isRevealed && <RevealedBadge size="xs" />}
              {comment.pinnedAt && (
                <Badge
                  size="xs"
                  variant="light"
                  color="accent"
                  leftSection={<PushPinIcon size={14} weight="fill" />}
                >
                  {t('comments.pinned')}
                </Badge>
              )}
              {comment.resolvedAt && (
                <Tooltip
                  label={t('comments.resolvedBy', {
                    name: displayNameFor(members, comment.resolvedBy ?? ''),
                    date: formatAbsoluteTime(comment.resolvedAt),
                  })}
                  withArrow
                >
                  <Badge
                    size="xs"
                    variant="light"
                    color="gray"
                    leftSection={
                      <CheckCircleIcon size={14} weight="fill" color="var(--state-success)" />
                    }
                  >
                    {t('comments.resolved')}
                  </Badge>
                </Tooltip>
              )}
              {comment.promotedAt && (
                <PromotedBadge roomId={roomId} comment={comment} promotedAt={comment.promotedAt} />
              )}
            </Group>
            {comment.deleted ? (
              <Text size="sm" c="dimmed" fs="italic">
                {t('comments.deleted')}
              </Text>
            ) : (
              <Stack gap="xs" className="comment-body">
                <MentionText
                  text={comment.body}
                  members={members}
                  size="sm"
                  style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                />
                <CommentImages images={comment.images} authorName={shownName} />
              </Stack>
            )}
            <Group gap={4} wrap="wrap" className="comment-actions">
              {live && (
                <ReactionChips
                  reactions={comment.reactions}
                  members={members}
                  onToggle={onToggleReaction}
                  disabled={readOnly || toggleReaction.isPending}
                />
              )}
              {live && !readOnly && (
                <AddReaction
                  reactions={comment.reactions}
                  onToggle={onToggleReaction}
                  disabled={toggleReaction.isPending}
                />
              )}
              {onReply && live && (
                <Button
                  variant="subtle"
                  color="gray"
                  size="compact-sm"
                  leftSection={<ArrowBendUpLeftIcon size={16} />}
                  onClick={onReply}
                >
                  {t('comments.reply')}
                </Button>
              )}
              <ActionsMenu
                compact
                groups={groups}
                aria-label={t('comments.actions.label', { name: shownName })}
              />
            </Group>
          </>
        )}
      </Stack>
      <Modal
        opened={confirmingDelete}
        onClose={() => setConfirmingDelete(false)}
        title={t('comments.deleteConfirm')}
        size="sm"
        centered
      >
        <Stack gap="sm">
          {comment.images.length > 0 && (
            <Text size="sm" c="dimmed">
              {t('comments.deleteImagesWarning')}
            </Text>
          )}
          <Group gap="xs" justify="flex-end">
            <Button variant="subtle" color="gray" onClick={() => setConfirmingDelete(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              color="danger"
              loading={deleting}
              onClick={() => {
                setConfirmingDelete(false);
                onDelete();
              }}
            >
              {t('common.delete')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Group>
  );
}

// "Promoted" (spec 19c Decision 5), with when; a link to the new Document
// when the text went into one the viewer can see.
function PromotedBadge({
  roomId,
  comment,
  promotedAt,
}: {
  roomId: string;
  comment: Comment;
  promotedAt: string;
}) {
  const { t } = useTranslation();
  const into = comment.promotedTo === 'document' ? 'promotedToDocument' : 'promotedToDescription';
  const badge = (
    <Badge
      size="xs"
      variant="light"
      color="accent"
      leftSection={<ArrowFatLineUpIcon size={14} weight="fill" />}
    >
      {t('comments.promotion.promoted')}
    </Badge>
  );
  return (
    <Tooltip
      label={t(`comments.promotion.${into}`, { date: formatAbsoluteTime(promotedAt) })}
      withArrow
    >
      {comment.promotedDocumentId ? (
        <Anchor
          component={TrailLink}
          to={`/rooms/${roomId}/documents/${comment.promotedDocumentId}`}
          aria-label={t('comments.promotion.openDocument')}
          lh={0}
        >
          {badge}
        </Anchor>
      ) : (
        badge
      )}
    </Tooltip>
  );
}


function CommentImages({ images, authorName }: { images: Comment['images']; authorName: string }) {
  const { t } = useTranslation();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  if (images.length === 0) {
    return null;
  }

  return (
    <>
      <ImageThumbnailGrid
        images={images.map((image, index) => ({
          id: image.id,
          url: image.url,
          label: t('comments.imageLabel', { index: index + 1, author: authorName }),
        }))}
        size={120}
        onOpen={setViewerIndex}
      />
      <ImageViewerModal
        images={images}
        index={viewerIndex}
        onIndexChange={setViewerIndex}
        onClose={() => setViewerIndex(null)}
        alt={t('comments.imagesAlt', { author: authorName })}
      />
    </>
  );
}
