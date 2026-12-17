import type { ReactNode } from 'react';
import { BookmarkButton } from '../components/bookmarks/BookmarkButton';
import { SpotlightButton } from '../components/bookmarks/SpotlightButton';
import type { BookmarkTargetProps } from '../types/bookmark';
import type { Document } from '../types/document';
import type { RelationshipMap } from '../types/map';
import type { Member } from '../types/member';
import { useReadOnly } from './useViewAs';

/**
 * The buttons a card carries, by one rule for every card (tickets #450, #462,
 * #467): the bookmark toggle for every member, plus the spotlight star when
 * `isMaster`; neither while the Master views the Room as a member (spec 22b),
 * whatever the caller passes, nor when `shown` is false (a Section in edit
 * mode). Returns what to pass as each card's `actions`, undefined for none.
 */
function useCardActions(
  roomId: string,
  members: Member[],
  isMaster: boolean,
  shown: boolean,
): (target: BookmarkTargetProps & { name: string }) => ReactNode {
  const readOnly = useReadOnly();
  if (!shown || readOnly) return () => undefined;
  return ({ name, ...target }) => (
    <>
      <BookmarkButton roomId={roomId} {...target} size="xs" />
      {isMaster && <SpotlightButton roomId={roomId} {...target} name={name} members={members} size="xs" />}
    </>
  );
}

/** A Document card's buttons on the Documents page and in a custom Section's Documents blocks (see `useCardActions`). */
export function useDocumentCardActions(
  roomId: string,
  members: Member[],
  isMaster: boolean,
  shown = true,
): (document: Document) => ReactNode {
  const actions = useCardActions(roomId, members, isMaster, shown);
  return (document) => actions({ documentId: document.id, name: document.name });
}

/**
 * A map card's buttons on the Maps page and in a Section's maps blocks
 * (ticket #467, see `useCardActions`). Free and geographic maps only: a
 * mention map never has a card of its own.
 */
export function useMapCardActions(
  roomId: string,
  members: Member[],
  isMaster: boolean,
  shown = true,
): (map: Pick<RelationshipMap, 'id' | 'name'>) => ReactNode {
  const actions = useCardActions(roomId, members, isMaster, shown);
  return (map) => actions({ mapId: map.id, name: map.name });
}
