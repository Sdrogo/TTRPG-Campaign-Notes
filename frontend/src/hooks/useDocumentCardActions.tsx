import type { ReactNode } from 'react';
import { BookmarkButton } from '../components/bookmarks/BookmarkButton';
import { SpotlightButton } from '../components/bookmarks/SpotlightButton';
import type { Document } from '../types/document';
import type { Member } from '../types/member';
import { useReadOnly } from './useViewAs';

/**
 * The buttons a Document card carries on the Documents page and in a custom
 * Section's Documents blocks, by one rule for both (tickets #450, #462): the
 * bookmark toggle for every member, plus the spotlight star when `isMaster`;
 * neither while the Master views the Room as a member (spec 22b), whatever
 * the caller passes, nor when `shown` is false (a Section in edit mode).
 * Returns what to pass as each card's `actions`, undefined for none.
 */
export function useDocumentCardActions(
  roomId: string,
  members: Member[],
  isMaster: boolean,
  shown = true,
): (document: Document) => ReactNode {
  const readOnly = useReadOnly();
  if (!shown || readOnly) return () => undefined;
  return (document) => (
    <>
      <BookmarkButton roomId={roomId} documentId={document.id} size="xs" />
      {isMaster && (
        <SpotlightButton
          roomId={roomId}
          documentId={document.id}
          documentName={document.name}
          members={members}
          size="xs"
        />
      )}
    </>
  );
}
