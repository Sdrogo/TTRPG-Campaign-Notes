import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Badge, Box, Button, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { ChatCircleDotsIcon, PushPinIcon } from '@phosphor-icons/react';
import { CommentComposer } from './CommentComposer';
import { CommentItem } from './CommentItem';
import { CommentThread } from './CommentThread';
import { CommentToolbar } from './CommentToolbar';
import { PageCard } from '../PageCard';
import {
  useComments,
  useDeleteComment,
  useSaveComment,
  useSetCommentFlag,
  type CommentFlag,
} from '../../hooks/useComments';
import { useDocument, useDocumentVisit } from '../../hooks/useDocuments';
import { useTags } from '../../hooks/useTags';
import { POST_AS_SEARCH_FROM, mentionedDocumentIds, pushRecentPostAs } from '../../lib/postAs';
import { useRevealComment, useRevealedInVisit } from '../../hooks/useReveals';
import { useReadOnly } from '../../hooks/useViewAs';
import { RevealModal } from '../RevealModal';
import { commentReveal } from '../../lib/reveal';
import { useMyCharacters } from '../../hooks/useCharacters';
import { readLastPostAs, saveLastPostAs } from '../../lib/characters';
import type { SaveCommentResult } from '../../hooks/useComments';
import {
  DEFAULT_COMMENT_FILTERS,
  EMPTY_COMMENT_VALUES,
  buildCommentTree,
  commentAuthors,
  commentShownName,
  isNewComment,
  replyGranteeIds,
  replyLevels,
  replyStartVisibility,
  splitPinned,
  topLevelComments,
} from '../../lib/comments';
import { notifyError, notifySuccess } from '../../lib/notify';
import type { Document, DocumentVisibility } from '../../types/document';
import type { BranchState, Comment, CommentFilters, CommentNode, PromotionTarget } from '../../types/comment';
import { revealAnchor } from '../../lib/anchors';
import type { Member } from '../../types/member';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

interface CommentSectionProps {
  roomId: string;
  documentId: string;
  members: Member[];
  currentUserId: string;
  /**
   * Starts promoting a Comment's text (spec 19c Decision 5); the page owns
   * the description editor and the new Document form it opens.
   */
  onPromote?: (comment: Comment, target: PromotionTarget) => void;
  /** The Room's starting level for a new top-level Comment (VR-05). */
  defaultVisibility?: DocumentVisibility;
  /**
   * For the Master: the Document the Thread is on, whose audience decides who
   * a Comment's Reveal reaches (spec 22). Without it nobody can reveal one.
   */
  revealFrom?: Document;
  /** The Comments another member just added or edited (spec 52_3): they glow. */
  glowing?: ReadonlySet<string>;
}

// The URL fragment that points at one Comment, as `#comment-<id>`.
const COMMENT_ANCHOR = '#comment-';

// The Comment was saved, but some image changes failed: say which.
function reportImageErrors({ imageErrors }: SaveCommentResult) {
  if (imageErrors.length > 0) {
    notifyError(new Error(i18n.t('comments.savedWithImageErrors', { errors: imageErrors.join('; ') })));
  }
}

/**
 * A Document's Comments (its main Thread, D-20): sort/filter toolbar, the
 * Comments with their replies as a tree (spec 19), and the composer at the
 * bottom. The toolbar picks and orders the top-level Comments; each brings its
 * whole branch. Pinned Comments come first in a section of their own, ahead
 * of the sort, and a resolved branch starts collapsed (spec 19c). The backend
 * only returns Comments the viewer may see. Once the Thread loads, the visit
 * is recorded and what was posted since the previous one is marked "New"
 * (spec 19b), what it opened as revealed to the viewer "Revealed" (spec 22).
 * While the Master previews the Room as a member (spec 22b) the Thread is
 * read-only: no composer, no reply, pin or resolve, and no visit recorded.
 */
export function CommentSection({
  roomId,
  documentId,
  members,
  currentUserId,
  onPromote,
  defaultVisibility = 'room',
  revealFrom,
  glowing,
}: CommentSectionProps) {
  const { t, i18n } = useTranslation();
  const comments = useComments(roomId, documentId, true);
  const saveComment = useSaveComment(roomId, documentId);
  const deleteComment = useDeleteComment(roomId, documentId);
  const setFlag = useSetCommentFlag(roomId, documentId);
  const myCharacters = useMyCharacters(roomId, true);
  const readOnly = useReadOnly();
  const newSince = useDocumentVisit(roomId, documentId, comments.isSuccess && !readOnly);
  const isNew = (comment: Comment) => isNewComment(comment, newSince, currentUserId);
  const newCount = (comments.data ?? []).filter(isNew).length;
  const revealed = useRevealedInVisit(roomId, documentId);
  const revealComment = useRevealComment(roomId, documentId);
  // The Comment the Master is revealing (spec 22).
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [filters, setFilters] = useState<CommentFilters>(DEFAULT_COMMENT_FILTERS);
  // Branches expanded or collapsed by hand; not remembered across visits.
  const [branchStates, setBranchStates] = useState<Record<string, BranchState>>({});
  // The Comment whose reply composer is open, at most one at a time.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  const all = useMemo(() => comments.data ?? [], [comments.data]);
  const byId = useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);
  const topLevelCount = useMemo(() => topLevelComments(all).length, [all]);
  const shown = useMemo(() => buildCommentTree(all, filters, members), [all, filters, members]);
  const { pinned, others } = useMemo(() => splitPinned(shown), [shown]);
  // commentAuthors reaches the active global translator for unknown-user labels.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const authorOptions = useMemo(() => commentAuthors(all, members), [all, members, i18n.language]);
  const savingId = saveComment.isPending ? saveComment.variables?.commentId : undefined;
  // Which new Comment is being posted: null for a top-level one, else the
  // id of the Comment it answers. Undefined while nothing new is posting.
  const postingParent =
    saveComment.isPending && savingId === undefined
      ? (saveComment.variables?.values.parentId ?? null)
      : undefined;
  // `#comment-<id>`, where a "Mentioned in" entry (spec 20) or a search
  // result (spec 21) leads: once the Thread loads, every branch above that
  // Comment opens and it scrolls into view and lights up, once per anchor.
  const { hash } = useLocation();
  const anchoredId = hash.startsWith(COMMENT_ANCHOR) ? hash.slice(COMMENT_ANCHOR.length) : null;
  const [reachedAnchor, setReachedAnchor] = useState<string | null>(null);
  // Adjusted while rendering rather than in an effect: the branches above the
  // anchored Comment open in the pass that first finds it, once per anchor.
  const anchorTarget = anchoredId === reachedAnchor ? undefined : byId.get(anchoredId!);
  if (anchorTarget) {
    const opened: Record<string, BranchState> = {};
    for (let p = byId.get(anchorTarget.parentId!); p; p = byId.get(p.parentId!)) {
      opened[p.id] = 'open';
    }
    setBranchStates((current) => ({ ...current, ...opened }));
    setReachedAnchor(anchorTarget.id);
  }
  useEffect(() => {
    if (reachedAnchor) {
      revealAnchor(`${COMMENT_ANCHOR.slice(1)}${reachedAnchor}`);
    }
  }, [reachedAnchor]);
  const setBranch = (commentId: string, state: BranchState) =>
    setBranchStates((current) => ({ ...current, [commentId]: state }));
  // Back to the branch's default: collapsed once resolved, as usual once
  // reopened (spec 19c Decision 4), whatever was chosen by hand before.
  const resetBranch = (commentId: string) =>
    setBranchStates(({ [commentId]: _dropped, ...rest }) => rest);
  // Pin or resolve changes on their way, by Comment id. Each change follows
  // its own promise: `mutate`'s per-call callbacks would only run for the
  // latest of two overlapping changes on different Comments.
  const [flagging, setFlagging] = useState<string[]>([]);
  const onSetFlag = (commentId: string, flag: CommentFlag, on: boolean) => {
    setFlagging((current) => [...current, commentId]);
    setFlag
      .mutateAsync({ commentId, flag, on })
      .then(() => {
        if (flag === 'resolve') resetBranch(commentId);
      }, notifyError)
      .finally(() => setFlagging((current) => current.filter((id) => id !== commentId)));
  };
  const characters = myCharacters.data ?? [];
  // The "Post as" picker's filters and "Mentioned in this Document" (spec
  // 88), read only when the list is long enough to show them; the Document
  // is the page's own, already cached.
  const largePicker = characters.length + 1 >= POST_AS_SEARCH_FROM;
  const tags = useTags(roomId, largePicker);
  const mainTags = useMemo(
    () =>
      (tags.data ?? [])
        .filter((tag) => tag.mainPosition !== null)
        .sort((a, b) => Number(a.mainPosition) - Number(b.mainPosition)),
    [tags.data],
  );
  const openDocument = useDocument(roomId, documentId, largePicker);
  const mentionedIds = useMemo(() => {
    const document = openDocument.data;
    if (!document) return [];
    const mentioned = mentionedDocumentIds([document.description, ...document.notes.map((note) => note.description)]);
    return [documentId, ...mentioned.filter((id) => id !== documentId)];
  }, [openDocument.data, documentId]);
  // Remembers the speaker for next time: the last choice and the recent list.
  const rememberPostAs = (asDocumentId: string | null | undefined) => {
    saveLastPostAs(roomId, asDocumentId ?? null);
    pushRecentPostAs(roomId, asDocumentId ?? null);
  };
  const revealing = revealingId === null ? undefined : byId.get(revealingId);
  // The last "Post as" choice in this Room, if the viewer may still use it.
  const lastPostAs = readLastPostAs(roomId);
  const initialPostAs = characters.some((c) => c.documentId === lastPostAs) ? lastPostAs : null;

  // One Comment of the tree, with its reply composer when it's open. A
  // reply's edit is offered only the visibility its parent allows (VR-04).
  const renderComment = (comment: Comment, inReplyTo: string | undefined, parent?: Comment) => (
    <>
      <CommentItem
        roomId={roomId}
        comment={comment}
        members={members}
        characters={characters}
        mainTags={mainTags}
        currentUserId={currentUserId}
        updating={savingId === comment.id}
        onUpdate={(values, onDone) =>
          saveComment.mutate(
            { commentId: comment.id, values },
            {
              onSuccess: (result) => {
                reportImageErrors(result);
                onDone();
              },
              onError: notifyError,
            },
          )
        }
        deleting={deleteComment.isPending && deleteComment.variables === comment.id}
        onDelete={() => deleteComment.mutate(comment.id, { onError: notifyError })}
        onReply={readOnly ? undefined : () => setReplyingTo(comment.id)}
        inReplyTo={inReplyTo}
        visibilityLevels={parent && replyLevels(parent, currentUserId)}
        granteeIds={parent && replyGranteeIds(parent)}
        isNew={isNew(comment)}
        glowing={glowing?.has(comment.id)}
        onSetFlag={readOnly ? undefined : (flag, on) => onSetFlag(comment.id, flag, on)}
        settingFlag={flagging.includes(comment.id)}
        onPromote={onPromote && ((target) => onPromote(comment, target))}
        isRevealed={revealed?.commentIds.includes(comment.id)}
        onReveal={revealFrom && (() => setRevealingId(comment.id))}
      />
      {replyingTo === comment.id && (
        <Box pl={{ base: 'md', sm: 'xl' }}>
          <CommentComposer
            roomId={roomId}
            members={members}
            currentUserId={currentUserId}
            submitLabel={t('comments.reply')}
            bodyLabel={t('comments.replyLabel', { name: commentShownName(comment, members) })}
            replyTo={t('comments.replyLabel', { name: commentShownName(comment, members) })}
            mainTags={mainTags}
            mentionedIds={mentionedIds}
            submitting={postingParent === comment.id}
            initialValues={{
              ...EMPTY_COMMENT_VALUES,
              ...replyStartVisibility(comment, currentUserId),
              parentId: comment.id,
              asDocumentId: initialPostAs,
            }}
            visibilityLevels={replyLevels(comment, currentUserId)}
            granteeIds={replyGranteeIds(comment)}
            characters={characters}
            onCancel={() => setReplyingTo(null)}
            autoFocus
            onSubmit={(values) =>
              saveComment.mutate(
                { values },
                {
                  onSuccess: (result) => {
                    reportImageErrors(result);
                    rememberPostAs(values.asDocumentId);
                    setReplyingTo(null);
                    // The new reply must show, even in a collapsed branch.
                    setBranch(comment.id, 'open');
                  },
                  onError: notifyError,
                },
              )
            }
          />
        </Box>
      )}
    </>
  );

  const renderBranch = (node: CommentNode) => (
    <CommentThread
      key={node.comment.id}
      node={node}
      branchStates={branchStates}
      onBranchChange={setBranch}
      nameOf={(comment) => commentShownName(comment, members)}
      isNew={isNew}
      renderComment={(comment, inReplyTo) =>
        renderComment(comment, inReplyTo, byId.get(comment.parentId ?? ''))
      }
    />
  );

  return (
    <PageCard className="document-thread-card">
      <Stack gap="md" data-tour="comments">
        <Group gap="xs" className="document-thread-heading">
          <Title order={2} fz="h3" style={{ fontFamily: 'var(--font-display)' }}>
            {t('comments.title')}
          </Title>
          {all.length > 0 && (
            <Badge variant="light" color="gray">
              {all.length}
            </Badge>
          )}
          {newCount > 0 && (
            <Badge variant="filled" color="accent">
              {t('comments.newCount', { count: newCount })}
            </Badge>
          )}
          {all.length > 0 && (
            <Box className="document-thread-tools">
              <CommentToolbar filters={filters} onChange={setFilters} authorOptions={authorOptions} />
            </Box>
          )}
        </Group>

        {comments.isLoading ? (
          <Group justify="center" py="md">
            <Loader color="accent" size="sm" />
          </Group>
        ) : comments.isError ? (
          <Text c="red" size="sm">
            {t('comments.loadError')}
          </Text>
        ) : all.length === 0 ? (
          <Stack align="center" gap="xs" py="lg">
            <ChatCircleDotsIcon size={40} weight="duotone" color="var(--text-muted)" />
            <Text c="dimmed" size="sm">
              {t('comments.empty')}
            </Text>
          </Stack>
        ) : (
          <Stack gap="md">
            {shown.length < topLevelCount && (
              <Text size="xs" c="dimmed">
                {t('comments.filteredCount', { shown: shown.length, count: topLevelCount })}
              </Text>
            )}
            {shown.length === 0 ? (
              <Stack align="center" gap="xs" py="md">
                <Text c="dimmed" size="sm">
                  {t('comments.noMatch')}
                </Text>
                <Button
                  size="xs"
                  variant="subtle"
                  onClick={() => setFilters({ ...DEFAULT_COMMENT_FILTERS, sort: filters.sort })}
                >
                  {t('common.resetFilters')}
                </Button>
              </Stack>
            ) : (
              <>
                {pinned.length > 0 && (
                  <Stack
                    gap="md"
                    component="section"
                    aria-label={t('comments.pinnedSection')}
                    data-testid="pinned-comments"
                  >
                    <Group gap={6}>
                      <PushPinIcon size={16} weight="fill" color="var(--accent-primary)" />
                      <Text size="xs" fw={600} c="dimmed" tt="uppercase">
                        {t('comments.pinnedSection')}
                      </Text>
                    </Group>
                    {pinned.map(renderBranch)}
                  </Stack>
                )}
                <Stack gap="md" data-testid="comment-list">
                  {pinned.length > 0 && others.length > 0 && (
                    <Text size="xs" fw={600} c="dimmed" tt="uppercase">
                      {t('comments.othersSection')}
                    </Text>
                  )}
                  {others.map(renderBranch)}
                </Stack>
              </>
            )}
          </Stack>
        )}

        {!readOnly && (
          <Box data-testid="new-comment">
            {/* Mounted once the Characters are known, so the composer starts
                on the remembered "Post as" choice. */}
            {myCharacters.isLoading ? (
              <Loader color="accent" size="sm" />
            ) : (
              <CommentComposer
                roomId={roomId}
                members={members}
                currentUserId={currentUserId}
                submitLabel={t('comments.publish')}
                submitting={postingParent === null}
                initialValues={{
                  ...EMPTY_COMMENT_VALUES,
                  visibility: defaultVisibility,
                  asDocumentId: initialPostAs,
                }}
                characters={characters}
                mainTags={mainTags}
                mentionedIds={mentionedIds}
                onSubmit={(values, reset) =>
                  saveComment.mutate(
                    { values },
                    {
                      onSuccess: (result) => {
                        reportImageErrors(result);
                        rememberPostAs(values.asDocumentId);
                        reset();
                      },
                      onError: notifyError,
                    },
                  )
                }
              />
            )}
          </Box>
        )}
      </Stack>
      {revealing && revealFrom && (
        <RevealModal
          name={t('reveal.comment')}
          members={members}
          {...commentReveal(revealing, all, revealFrom, members)}
          loading={revealComment.isPending}
          onConfirm={(audience) =>
            revealComment.mutate(
              { commentId: revealing.id, audience },
              {
                onSuccess: () => {
                  notifySuccess(t('reveal.done'));
                  setRevealingId(null);
                },
                onError: notifyError,
              },
            )
          }
          onClose={() => setRevealingId(null)}
        />
      )}
    </PageCard>
  );
}
