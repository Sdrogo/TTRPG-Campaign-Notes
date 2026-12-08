import { useEffect, useRef, useState } from 'react';
import { Box, Button, Group, Text } from '@mantine/core';
import { PaperPlaneRightIcon } from '@phosphor-icons/react';
import { VisibilitySelect } from '../VisibilitySelect';
import { MemberMultiSelect } from '../MemberMultiSelect';
import { MentionTextarea } from '../mentions/MentionTextarea';
import { ImageAttachButtons } from '../ImageAttachButtons';
import { ImageThumbnailGrid, type Thumbnail } from '../ImageThumbnailGrid';
import {
  pendingFromFile,
  pendingFromUrl,
  releasePendingImages,
  remainingImageSlots,
} from '../../lib/images';
import { EMPTY_COMMENT_VALUES } from '../../lib/comments';
import { PostAsPicker } from './PostAsPicker';
import type { Character } from '../../types/character';
import type { CommentFormValues } from '../../types/comment';
import type { DocumentVisibility } from '../../types/document';
import type { StoredImage } from '../../types/image';
import type { Member } from '../../types/member';
import type { Tag } from '../../types/tag';
import { useTranslation } from 'react-i18next';

interface CommentComposerProps {
  roomId: string;
  members: Member[];
  currentUserId: string;
  submitLabel: string;
  /** Called with the values; call `reset` once they're saved to clear the form. */
  onSubmit: (values: CommentFormValues, reset: () => void) => void;
  submitting: boolean;
  initialValues?: CommentFormValues;
  /** Images already attached (when editing); each can be marked for removal. */
  existingImages?: StoredImage[];
  /**
   * What the author may write as (D-24). The "Post as" picker shows only
   * when there's at least one.
   */
  characters?: Character[];
  onCancel?: () => void;
  autoFocus?: boolean;
  /**
   * The visibility levels offered; all by default. A reply is offered only
   * those not wider than its parent (spec 19), the backend still decides.
   */
  visibilityLevels?: DocumentVisibility[];
  /** Who may be granted at the Selective level; anyone when omitted. */
  granteeIds?: string[] | null;
  /** The composer's text field label, when it isn't a new Comment's. */
  bodyLabel?: string;
  /** "Reply to <name>", shown in the grown composer's bar. */
  replyTo?: string;
  /** The Room's Main Tags: the "Post as" picker's filters (spec 88). */
  mainTags?: Tag[];
  /** The Documents the open Document mentions, offered first in "Post as". */
  mentionedIds?: string[];
}

/**
 * Body, visibility and images for a Comment. Used both to write a new Comment
 * and to edit one in place, so the two never drift apart. Images are only
 * staged here; they're uploaded when the Comment is saved. Empty, it is one
 * line (speaker, text, tools, post); with text it grows up to 12 lines and
 * the tools move to a bar underneath (spec 88_2).
 */
export function CommentComposer({
  roomId,
  members,
  currentUserId,
  submitLabel,
  onSubmit,
  submitting,
  initialValues = EMPTY_COMMENT_VALUES,
  existingImages = [],
  characters = [],
  onCancel,
  autoFocus,
  visibilityLevels,
  granteeIds = null,
  bodyLabel,
  replyTo,
  mainTags,
  mentionedIds,
}: CommentComposerProps) {
  const { t } = useTranslation();
  const [values, setValues] = useState<CommentFormValues>(initialValues);
  const set = (patch: Partial<CommentFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));
  const canSubmit = values.body.trim() !== '' && !submitting;

  // Staged local files are previewed through object URLs: free them when
  // the composer goes away without saving.
  const pendingRef = useRef(values.newImages);
  useEffect(() => {
    pendingRef.current = values.newImages;
  }, [values.newImages]);
  useEffect(() => () => releasePendingImages(pendingRef.current), []);

  const keptImages = existingImages.filter((image) => !values.removedImageIds.includes(image.id));
  const remaining = remainingImageSlots(
    existingImages.length,
    values.removedImageIds.length,
    values.newImages.length,
  );
  const thumbnails: Thumbnail[] = [
    ...keptImages.map((image) => ({ id: image.id, url: image.url, label: t('comments.attachedImage') })),
    ...values.newImages.map((image) => ({ id: image.id, url: image.previewUrl, label: image.label })),
  ];

  const removeThumbnail = (id: string) => {
    const pending = values.newImages.find((image) => image.id === id);
    if (pending) {
      releasePendingImages([pending]);
      set({ newImages: values.newImages.filter((image) => image.id !== id) });
    } else {
      set({ removedImageIds: [...values.removedImageIds, id] });
    }
  };

  const reset = () => {
    releasePendingImages(values.newImages);
    // The next Comment keeps the same "Post as" choice.
    setValues({ ...initialValues, asDocumentId: values.asDocumentId });
  };

  const submit = () => {
    if (canSubmit) {
      onSubmit(values, reset);
    }
  };

  // Grows from one line once there is something to post, so an empty
  // composer takes a single row (spec 88_2); a reply or an edit opens grown.
  const expanded =
    values.body !== '' ||
    thumbnails.length > 0 ||
    values.visibility === 'selective' ||
    onCancel !== undefined;

  const visibility = (
    <VisibilitySelect
      subject="comment"
      size="xs"
      compact
      aria-label={t('comments.composer.visibilityLabel')}
      value={values.visibility}
      onChange={(visibility) => set({ visibility })}
      levels={visibilityLevels}
      w={112}
      comboboxProps={{ width: 280, position: 'bottom-end' }}
    />
  );
  const attach = (
    <ImageAttachButtons
      remaining={remaining}
      onAddFiles={(files) =>
        set({ newImages: [...values.newImages, ...files.map(pendingFromFile)] })
      }
      onAddUrl={(url) => set({ newImages: [...values.newImages, pendingFromUrl(url)] })}
    />
  );
  const submitButton = (
    <Button
      type="submit"
      size="xs"
      loading={submitting}
      disabled={!canSubmit}
      rightSection={<PaperPlaneRightIcon size={16} />}
    >
      {submitLabel}
    </Button>
  );

  return (
    <form
      className="comment-composer"
      data-expanded={expanded || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="comment-composer-line">
        {characters.length > 0 && (
          <PostAsPicker
            roomId={roomId}
            characters={characters}
            value={values.asDocumentId ?? null}
            onChange={(asDocumentId) => set({ asDocumentId })}
            members={members}
            currentUserId={currentUserId}
            mainTags={mainTags}
            mentionedIds={mentionedIds}
          />
        )}
        <Box className="comment-composer-text">
        <MentionTextarea
          variant="unstyled"
          aria-label={bodyLabel ?? t('comments.composer.bodyLabel')}
          placeholder={t('comments.composer.bodyPlaceholder')}
          value={values.body}
          onChange={(body) => set({ body })}
          members={members}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              submit();
            }
          }}
          autosize
          minRows={1}
          maxRows={12}
          autoFocus={autoFocus}
        />
        </Box>
        {!expanded && (
          <Group gap={4} wrap="nowrap" className="comment-composer-tools">
            <Box className="comment-composer-extra">{attach}</Box>
            <Box className="comment-composer-extra">{visibility}</Box>
            {submitButton}
          </Group>
        )}
      </div>
      {thumbnails.length > 0 && (
        <Box px="sm" pb="xs">
          <ImageThumbnailGrid images={thumbnails} size={72} onRemove={removeThumbnail} />
        </Box>
      )}
      {expanded && (
        <div className="comment-composer-bar">
          {replyTo && (
            <Text size="xs" c="dimmed" className="comment-composer-reply-to" truncate>
              {replyTo}
            </Text>
          )}
          <Group gap={4} wrap="wrap" justify="flex-end" style={{ flex: 1 }}>
            {attach}
            {visibility}
            {values.visibility === 'selective' && (
              <MemberMultiSelect
                size="xs"
                aria-label={t('comments.composer.selectiveLabel')}
                placeholder={t('comments.composer.selectivePlaceholder')}
                members={
                  granteeIds === null
                    ? members
                    : members.filter((m) => granteeIds.includes(m.userId))
                }
                excludeUserIds={[currentUserId]}
                value={values.selectiveUserIds}
                onChange={(selectiveUserIds) => set({ selectiveUserIds })}
                style={{ flex: '1 1 200px', minWidth: 0 }}
              />
            )}
            {onCancel && (
              <Button size="xs" variant="subtle" color="gray" onClick={onCancel}>
                {t('common.cancel')}
              </Button>
            )}
            {submitButton}
          </Group>
        </div>
      )}
    </form>
  );
}
