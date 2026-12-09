// Abbreviations and popular names live in kamus.json so they can be contributed without touching code.
import kamus from './kamus.json';

export type Marker = 'jalan' | 'gang' | 'provinsi' | 'kabupaten' | 'kecamatan' | 'desa';

/** Words that say what follows: a street, or the level of the next region name. Removed from region matching. */
export const MARKERS = new Map(Object.entries(kamus.markers) as [string, Marker][]);

/** Word -> replacement words ('' drops the word). Applied before region matching. */
export const EXPAND = new Map(Object.entries(kamus.expand));
