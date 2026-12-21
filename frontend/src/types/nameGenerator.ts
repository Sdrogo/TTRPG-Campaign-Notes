/**
 * A nationality of the name generator (ticket #494). The backend keeps the same closed
 * list (`app/domain/name_generator.py`) and answers 422 for anything else.
 */
export type NameCultureId =
  | 'american'
  | 'british'
  | 'italian'
  | 'german'
  | 'spanish'
  | 'french'
  | 'dutch'
  | 'polish'
  | 'portuguese'
  | 'russian'
  | 'japanese'
  | 'korean'
  | 'chinese'
  | 'irish'
  | 'swedish'
  | 'norwegian'
  | 'danish'
  | 'finnish'
  | 'czech'
  | 'hungarian'
  | 'greek'
  | 'turkish'
  | 'arabic'
  | 'indian'
  | 'mexican'
  | 'brazilian';

/** Whose names to draw; `any` mixes female and male ones (Decisions 3). */
export type NameGender = 'any' | 'female' | 'male';

/** What the generator is asked for, remembered on the browser (AC7). */
export interface NameChoices {
  culture: NameCultureId;
  gender: NameGender;
  /** First name and surname, or the first name only. */
  full: boolean;
  /** Latin letters rather than the original script, where a culture has both. */
  latin: boolean;
}
