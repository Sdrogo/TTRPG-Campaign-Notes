import type { DocumentVisibility } from './document';

/**
 * A Character (D-23): a Document played by a member, as a Comment written as
 * it, or the composer's "Post as" picker, shows it. `imageUrl` is the
 * Document's leading image for this viewer, or null when it has none they may
 * see. Subtitle, Tags, player and visibility feed the picker's search, Main
 * Tag filters and its warning about who sees the Document (spec 88); a Comment
 * written as a Character carries them too.
 */
export interface Character {
  documentId: string;
  name: string;
  imageUrl: string | null;
  subtitle: string | null;
  tagIds: string[];
  playedBy: string | null;
  visibility: DocumentVisibility;
}
