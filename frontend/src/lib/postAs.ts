import { currentLanguage } from '../i18n';
import { nameRank, normalizeForSearch } from './documentMentions';
import { splitMentionTokens } from './mentionTokens';
import type { Character } from '../types/character';

/**
 * From this many entries (you included) the "Post as" picker shows its
 * search, Main Tag chips and sections; below it, a small plain menu
 * (spec 88 Decision 7): a Player with one or two Characters needs no search.
 */
export const POST_AS_SEARCH_FROM = 8;

/** How many recent speakers the picker remembers per Room (spec 88). */
export const MAX_RECENT_POST_AS = 5;

function recentKey(roomId: string) {
  return `postAsRecent:${roomId}`;
}

/**
 * The Documents last written as in this Room on this device, most recent
 * first (spec 88 D3). Storage can be unavailable or hold junk: then none.
 */
export function readRecentPostAs(roomId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(recentKey(roomId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Puts `documentId` first among the recent speakers of the Room, keeping at
 * most `MAX_RECENT_POST_AS`. Writing as yourself (null) changes nothing.
 */
export function pushRecentPostAs(roomId: string, documentId: string | null): void {
  if (documentId === null) return;
  const next = [documentId, ...readRecentPostAs(roomId).filter((id) => id !== documentId)].slice(
    0,
    MAX_RECENT_POST_AS,
  );
  try {
    localStorage.setItem(recentKey(roomId), JSON.stringify(next));
  } catch {
    // Nothing to do: the picker simply shows no recent speakers.
  }
}

/**
 * The Documents a Document's description and Notes mention, in order of
 * first appearance, for the picker's "Mentioned in this Document" (spec 88
 * D1: no backlinks).
 */
export function mentionedDocumentIds(texts: string[]): string[] {
  const ids: string[] = [];
  for (const text of texts) {
    for (const segment of splitMentionTokens(text)) {
      if (segment.kind === 'doc' && !ids.includes(segment.targetId)) ids.push(segment.targetId);
    }
  }
  return ids;
}

/** Alphabetical in the UI language, accents and case ignored. */
export function compareCharacterNames(a: Character, b: Character): number {
  return a.name.localeCompare(b.name, currentLanguage(), { sensitivity: 'base' });
}

/** Only the Characters carrying `tagId`, or all of them without one. */
export function withTag(characters: Character[], tagId: string | null): Character[] {
  return tagId === null ? characters : characters.filter((c) => c.tagIds.includes(tagId));
}

/**
 * How well a Character matches a normalized query: by name (0 starts with,
 * 1 a word starts with, 2 contains), then by subtitle (3-5), null when
 * neither does.
 */
export function characterRank(character: Character, query: string): number | null {
  const byName = nameRank(character.name, query);
  if (byName !== null) return byName;
  const bySubtitle = character.subtitle === null ? null : nameRank(character.subtitle, query);
  return bySubtitle === null ? null : 3 + bySubtitle;
}

/**
 * The Characters matching `query`, best matches first, then alphabetical
 * (spec 88 Decision 2). A blank query matches everything, alphabetically.
 */
export function searchCharacters(characters: Character[], query: string): Character[] {
  const normalized = normalizeForSearch(query.trim());
  return characters
    .map((character) => ({ character, rank: normalized ? characterRank(character, normalized) : 0 }))
    .filter((entry): entry is { character: Character; rank: number } => entry.rank !== null)
    .sort((a, b) => a.rank - b.rank || compareCharacterNames(a.character, b.character))
    .map((entry) => entry.character);
}

/** The picker's list without a search: recent, mentioned here, then all A-Z. */
export interface PostAsSections {
  recent: Character[];
  mentioned: Character[];
  all: Character[];
}

/**
 * Splits the Characters into the picker's sections (spec 88 Decision 4).
 * Recent and mentioned keep their own order and may repeat a Character that
 * is also listed under all; ids the viewer can't write as are skipped.
 */
export function postAsSections(
  characters: Character[],
  recentIds: string[],
  mentionedIds: string[],
): PostAsSections {
  const byId = new Map(characters.map((c) => [c.documentId, c]));
  const pick = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((c): c is Character => c !== undefined);
  return {
    recent: pick(recentIds),
    mentioned: pick(mentionedIds),
    all: [...characters].sort(compareCharacterNames),
  };
}

/** A piece of a name, marked when it is the part the search found. */
export interface HighlightPart {
  text: string;
  match: boolean;
}

/**
 * `text` cut around the first place `query` matches it, accents and case
 * ignored, so the picker can highlight it. Each character is compared on its
 * own normalized form, so the cut falls on the original characters.
 */
export function highlightMatch(text: string, query: string): HighlightPart[] {
  const needle = normalizeForSearch(query.trim());
  if (!needle) return [{ text, match: false }];
  const chars = Array.from(text);
  const folded = chars.map((char) => normalizeForSearch(char));
  for (let start = 0; start < chars.length; start += 1) {
    let joined = '';
    for (let end = start; end < chars.length && joined.length < needle.length; end += 1) {
      joined += folded[end];
      if (joined === needle) {
        return [
          { text: chars.slice(0, start).join(''), match: false },
          { text: chars.slice(start, end + 1).join(''), match: true },
          { text: chars.slice(end + 1).join(''), match: false },
        ].filter((part) => part.text !== '');
      }
    }
  }
  return [{ text, match: false }];
}
