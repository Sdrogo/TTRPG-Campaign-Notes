/** A personal key for apps and bots (ticket 89), as the Account page lists it. */
export interface ApiKey {
  id: string;
  name: string;
  /** The first characters of the key ("exl_Ab3d"); the key itself is never listed. */
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** A key just created: the only time the key itself is known. */
export interface CreatedApiKey extends ApiKey {
  key: string;
}
