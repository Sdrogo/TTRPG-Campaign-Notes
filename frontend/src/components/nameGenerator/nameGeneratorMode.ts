/**
 * Where the name generator puts a name (ticket #494): `field` replaces the Name field's
 * text, `text` inserts it at the description's cursor.
 */
export type NameGeneratorMode = 'field' | 'text';

/** Names in one batch (design decision 4); the backend draws as many. */
export const NAMES_PER_BATCH = 6;
