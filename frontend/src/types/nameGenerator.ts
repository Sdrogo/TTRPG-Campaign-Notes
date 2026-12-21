/**
 * A nationality of the name generator (tickets #494 and #496). The backend keeps the same closed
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
  | 'brazilian'
  | 'austrian'
  | 'swiss_german'
  | 'liechtensteiner'
  | 'luxembourgish'
  | 'belgian_french'
  | 'swiss_french'
  | 'flemish'
  | 'irish_english'
  | 'catalan'
  | 'icelandic'
  | 'estonian'
  | 'latvian'
  | 'lithuanian'
  | 'slovak'
  | 'slovenian'
  | 'croatian'
  | 'romanian'
  | 'bulgarian'
  | 'macedonian'
  | 'ukrainian'
  | 'armenian'
  | 'georgian'
  | 'azerbaijani'
  | 'uzbek'
  | 'algerian_arabic'
  | 'algerian_french'
  | 'palestinian'
  | 'saudi'
  | 'persian'
  | 'israeli'
  | 'hindi'
  | 'marathi'
  | 'gujarati'
  | 'odia'
  | 'tamil'
  | 'nepali'
  | 'sinhalese'
  | 'bangladeshi'
  | 'pakistani'
  | 'taiwanese'
  | 'thai'
  | 'vietnamese'
  | 'indonesian'
  | 'kenyan'
  | 'nigerian'
  | 'hausa'
  | 'igbo'
  | 'yoruba'
  | 'ghanaian'
  | 'swahili'
  | 'zulu'
  | 'canadian_french'
  | 'argentinian'
  | 'chilean'
  | 'colombian'
  | 'new_zealander';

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
  /**
   * The last nationalities chosen, most recent first, at most 3 (ticket #496): empty
   * until the member picks one other than the first.
   */
  recent: NameCultureId[];
}
