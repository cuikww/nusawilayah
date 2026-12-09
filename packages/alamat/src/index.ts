// Free-text Indonesian address -> provinsi, kabupaten/kota, kecamatan, desa/kelurahan with Kemendagri codes.
// Deterministic pipeline: extract patterns (phone, RT/RW, number, block, postal code), normalize and tokenize,
// find region names (exact everywhere, fuzzy only inside the regions already found), then pick the region chain
// whose hierarchy is best supported by the text and the postal code.
import { EXPAND, MARKERS, type Marker } from './kamus.ts';
import KODEPOS_PREFIX from './kodepos-prefix.ts';

export type Fetcher = (path: string) => Promise<unknown>;

export interface ParserOptions {
  /** Load only these provinsi (2-digit codes), e.g. ['51']. Default: all 38. */
  provinces?: string[];
  /** Base URL of the @nusawilayah/data `dist` folder. Default: jsDelivr. */
  baseUrl?: string;
  /** Custom loader, e.g. reading node_modules/@nusawilayah/data/dist for offline use. Overrides baseUrl. */
  fetcher?: Fetcher;
}

export interface ParseOptions {
  /** Favor regions in this provinsi when the text is ambiguous (e.g. the shop's provinsi). */
  hint?: { provinsi?: string };
}

export interface RegionMatch {
  /** Kemendagri code, e.g. "51.71.03". */
  code: string;
  /** Official name. */
  name: string;
  /** The (normalized) part of the input that matched; '' when inferred. */
  matchedText: string;
  method: 'exact' | 'alias' | 'fuzzy' | 'inferred';
  /** 0 to 1. */
  score: number;
}

export interface Warning {
  code: 'AMBIGUOUS_REGION' | 'POSTAL_CODE_MISMATCH' | 'REGION_MOVED';
  message: string;
}

export interface ParseResult {
  provinsi: RegionMatch | null;
  kabkota: RegionMatch | null;
  kecamatan: RegionMatch | null;
  kelurahan: RegionMatch | null;
  postalCode: string | null;
  street: string | null;
  number: string | null;
  rt: string | null;
  rw: string | null;
  block: string | null;
  /** Leftover text: landmarks, housing estate names. */
  detail: string | null;
  /** Phone number found in the text, kept out of the address. */
  phone: string | null;
  /** Overall confidence, 0 to 1. Below about 0.9, have a person review it. */
  confidence: number;
  /** Up to 3 other readings when the regions are ambiguous, best first. */
  alternatives: ParseResult[];
  warnings: Warning[];
  input: string;
}

export const DEFAULT_BASE_URL = 'https://cdn.jsdelivr.net/npm/@nusawilayah/data@2025.2/dist';

type Method = 'exact' | 'alias' | 'fuzzy';
interface Region { kode: string; nama: string; level: number; kota: boolean; keys: string[] }
interface Token { t: string; seg: number; marker?: Marker }
interface Cand { r: Region; i: number; j: number; sim: number; method: Method; pts: number; marked: boolean }
interface Chain { path: Region[]; ev: (Cand | null)[]; score: number; postalOk: boolean; postalChecked: boolean }

const LEVEL_OF_MARKER: Partial<Record<Marker, number>> = { provinsi: 0, kabupaten: 1, kecamatan: 2, desa: 3 };
// Points for a name found at each level. A provinsi name says least about where the address is.
const WEIGHT = [1, 2, 2, 2];
const MAX_SPAN = 5;
const FUZZY_MIN = 0.8;
const CONTRADICTED = 1.5;
// Score of a name that matches only when spaces are ignored.
const SPACING_SIM = 0.95;
const CONTRADICTED_SIBLING = 1;

export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ'`’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const parentOf = (kode: string) => kode.slice(0, Math.max(0, kode.lastIndexOf('.')));
const title = (words: string[]) => words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const round = (x: number) => Math.round(x * 100) / 100;

/** Searchable forms of a name: "Kota Administrasi Jakarta Selatan" -> "kota jakarta selatan", "jakarta selatan". */
function keysOf(nama: string, level: number): string[] {
  const n = normalize(nama);
  if (level === 0) return [n, n.replace(/^daerah (khusus ibukota|istimewa) /, '')];
  const m = level === 1 && /^(kabupaten|kota)( administrasi)? (.+)$/.exec(n);
  if (m) return m[1] === 'kota' ? [`kota ${m[3]}`, m[3]] : [m[3]];
  return [n];
}

/** Optimal string alignment distance: Levenshtein plus adjacent transpositions (common typos). */
function osa(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

const commonPrefix = (codes: string[]) => {
  const parts = codes[0].split('.');
  let n = parts.length;
  for (const c of codes) {
    const p = c.split('.');
    let k = 0;
    while (k < n && p[k] === parts[k]) k++;
    n = k;
  }
  return parts.slice(0, n).join('.');
};

/** Loads the region data once; then parse() is synchronous. */
export async function createParser({ provinces, baseUrl = DEFAULT_BASE_URL, fetcher }: ParserOptions = {}) {
  const load: Fetcher =
    fetcher ??
    (async (path) => {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/${path}`);
      if (!res.ok) throw new Error(`@nusawilayah/alamat: failed to load ${path} (HTTP ${res.status})`);
      return res.json();
    });

  type Row = [string, string, ...string[]];
  const nasional = (await load('search/nasional.json')) as Row[];
  const provs = provinces ?? nasional.filter((r) => r[0].length === 2).map((r) => r[0]);
  const inScope = (kode: string) => provs.includes(kode.slice(0, 2));
  const prefixes = [...new Set(provs.flatMap((p) => KODEPOS_PREFIX[p] ?? []))];
  const [desaRows, kodepos, changes] = await Promise.all([
    Promise.all(provs.map((p) => load(`search/${p}.json`) as Promise<Row[]>)),
    Promise.all(prefixes.map((p) => load(`kodepos/${p}.json`) as Promise<Record<string, [string, string][]>>)),
    // Desa that moved to another kecamatan in the current decree; optional, so a fetcher without it still works.
    (load('changes.json') as Promise<{ pindah?: [string, string, string][] }>).catch(() => ({ pindah: [] })),
  ]);

  const regions = new Map<string, Region>();
  const index = new Map<string, { r: Region; method: Method }[]>();
  // The same names without spaces: "Bagansinembah" is written "Bagan Sinembah", "Gunung Putri" "Gunungputri".
  const compact = new Map<string, Region[]>();
  const children = new Map<string, Region[]>();
  for (const [kode, nama, ...alias] of [...nasional.filter((r) => inScope(r[0])), ...desaRows.flat()]) {
    const level = kode.split('.').length - 1;
    const r: Region = { kode, nama: nama.trim(), level, kota: level === 1 && /^kota/i.test(nama), keys: [] };
    [nama, ...alias].forEach((n, i) => {
      for (const k of keysOf(n, level)) {
        if (r.keys.includes(k)) continue;
        r.keys.push(k);
        const list = index.get(k) ?? [];
        list.push({ r, method: i ? 'alias' : 'exact' });
        index.set(k, list);
        const c = k.replace(/ /g, '');
        if (!compact.get(c)?.includes(r)) compact.set(c, [...(compact.get(c) ?? []), r]);
      }
    });
    regions.set(kode, r);
    const siblings = children.get(parentOf(kode)) ?? [];
    siblings.push(r);
    children.set(parentOf(kode), siblings);
  }

  const desaByPostal = new Map<string, string[]>();
  for (const file of kodepos)
    for (const [pc, rows] of Object.entries(file)) {
      const codes = rows.map(([k]) => k).filter((k) => regions.has(k));
      if (codes.length) desaByPostal.set(pc, [...(desaByPostal.get(pc) ?? []), ...codes]);
    }
  // desa kode -> the kecamatan it belonged to under the previous decree, for addresses that still name the old one
  const formerKec = new Map((changes.pindah ?? []).filter(([, now]) => regions.has(now)).map(([was, now]) => [now, was.slice(0, 8)]));
  const descendants = (kode: string, level: number): Region[] =>
    (children.get(kode) ?? []).flatMap((c) => (c.level === level ? [c] : descendants(c.kode, level)));

  function parse(input: string, { hint }: ParseOptions = {}): ParseResult {
    // 1. Patterns. Each match is cut out and replaced by a comma, which also ends the street name.
    let s = input.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const grab = (re: RegExp) => {
      const m = re.exec(s);
      if (m) s = `${s.slice(0, m.index)} , ${s.slice(m.index + m[0].length)}`;
      return m;
    };
    s = s.replace(/\b(?:no\.?\s*)?(?:hp|telp?|tlp|telepon|wa|whatsapp)\b\.?\s*:?\s*(?=(?:\+?62|0)[\s.-]?8)/g, ' ');
    const phone = grab(/(?:\+?62|\b0)[\s.-]?8(?:[\s.-]?\d){7,11}(?!\d)/)?.[0].replace(/\D/g, '') ?? null;
    s = s.replace(/\bkode\s*pos\b\.?\s*:?/g, ' ');
    const rtrw =
      grab(/\brt\s*\/\s*rw(?![a-z])\.?\s*:?\s*(\d{1,3})\s*[/\s]\s*(\d{1,3})/) ??
      grab(/\brt(?![a-z])\.?\s*:?\s*(\d{1,3})(?:\s*[/,.]?\s*rw(?![a-z])\.?\s*:?\s*(\d{1,3}))?/);
    const rw = rtrw?.[2] ?? grab(/\brw(?![a-z])\.?\s*:?\s*(\d{1,3})/)?.[1];
    const number = grab(/\b(?:no|nomor|nmr|nomer)(?![a-z])\.?\s*:?\s*(\d+[a-z]?(?:\s*[-/]\s*\d+[a-z]?)?)(?![a-z0-9])/)?.[1];
    const block = grab(/\bblok(?![a-z])\.?\s*([a-z0-9]{1,6}(?:[\s-]\d{1,4})?)(?![a-z0-9])/)?.[1];
    const postals = [...s.matchAll(/(?<!\d)\d{5}(?!\d)/g)];
    const postal = postals.at(-1);
    if (postal) s = `${s.slice(0, postal.index)} , ${s.slice(postal.index! + 5)}`;
    const postalCode = postal?.[0] ?? null;
    const postalDesa = postalCode ? desaByPostal.get(postalCode) : undefined;

    // 2. Tokens. Commas and similar split the text into segments; a region name never spans two.
    const toks: Token[] = [];
    s.split(/[,;\n|()]+/).forEach((part, seg) => {
      for (const w of normalize(part).split(' ')) {
        if (!w) continue;
        const marker = MARKERS.get(w);
        if (marker) toks.push({ t: w, seg, marker });
        else for (const x of (EXPAND.get(w) ?? w).split(' ')) if (x) toks.push({ t: x, seg });
      }
    });
    const n = toks.length;
    const text = (i: number, j: number) => toks.slice(i, j).map((t) => t.t).join(' ');
    const spans: [number, number][] = [];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j <= Math.min(n, i + MAX_SPAN); j++) {
        if (toks[j - 1].marker || toks[j - 1].seg !== toks[i].seg) break;
        spans.push([i, j]);
      }

    // 3. Exact names (current and former), anywhere in the loaded data.
    const cands: Cand[] = [];
    const add = (r: Region, i: number, j: number, sim: number, method: Method) => {
      const before = toks[i - 1]?.seg === toks[i].seg ? toks[i - 1] : undefined;
      const lvl = before?.marker ? LEVEL_OF_MARKER[before.marker] : undefined;
      let adj = 0;
      // "kec X" favors a kecamatan named X; "kota X" disfavors the kabupaten named X.
      if (lvl !== undefined) adj = lvl === r.level && !(lvl === 1 && r.kota) ? 0.5 : -1;
      else if (before?.t === 'kota' && r.level === 1 && !r.kota) adj = -1;
      if (adj < 0 && method === 'fuzzy') return; // a near-miss that also contradicts its marker is noise
      cands.push({ r, i, j, sim, method, pts: WEIGHT[r.level] * sim + adj + 0.01 * (j - i), marked: adj > 0 });
    };
    for (const [i, j] of spans) {
      const exact = index.get(text(i, j)) ?? [];
      for (const k of exact) add(k.r, i, j, 1, k.method);
      for (const r of compact.get(text(i, j).replace(/ /g, '')) ?? [])
        if (!exact.some((k) => k.r === r)) add(r, i, j, SPACING_SIM, 'fuzzy');
    }
    // Longest match wins: "kuta" inside "kuta utara" is not a separate name.
    const inside = (i: number, j: number) => cands.some((c) => c.i <= i && j <= c.j && c.j - c.i > j - i);
    for (let k = cands.length - 1; k >= 0; k--) if (inside(cands[k].i, cands[k].j)) cands.splice(k, 1);

    // 4. Street: after "jalan"/"gang" up to the end of the segment, a marker, or a kecamatan-or-higher name.
    const used = new Set<number>();
    let street: string | null = null;
    const si = toks.findIndex((t) => t.marker === 'jalan' || t.marker === 'gang');
    if (si >= 0) {
      // A desa name ends the street only when a later name is its kecamatan or kabupaten: streets are often named after places.
      const supported = (c: Cand) => c.r.level <= 2 || cands.some((p) => p.i > c.i && c.r.kode.startsWith(`${p.r.kode}.`));
      const regionStart = new Set(cands.filter(supported).map((c) => c.i));
      const words: string[] = [];
      for (let k = si; k < n && toks[k].seg === toks[si].seg; k++) {
        const t = toks[k];
        const afterMarker = toks[k - 1]?.marker === 'jalan' || toks[k - 1]?.marker === 'gang';
        if (t.marker === 'jalan' || t.marker === 'gang') words.push(t.marker);
        else if (t.marker || (!afterMarker && regionStart.has(k))) break;
        else words.push(t.t);
        used.add(k);
      }
      if (words.length > 1) street = title(words);
    }
    const free = (i: number, j: number) => {
      for (let k = i; k < j; k++) if (used.has(k)) return false;
      return true;
    };

    // 5. Fuzzy names for spans with no exact match: provinsi and kabupaten everywhere (552 names),
    // kecamatan and desa only inside the kabupaten/kecamatan found so far.
    const matched = new Set(cands.map((c) => `${c.i},${c.j}`));
    const fuzzySpans = spans.filter(
      ([i, j]) => j - i <= 3 && free(i, j) && !matched.has(`${i},${j}`) && !inside(i, j) && text(i, j).length >= 5 && !/\d/.test(text(i, j)),
    );
    const fuzzy = (pool: Region[]) => {
      for (const [i, j] of fuzzySpans) {
        const q = text(i, j);
        for (const r of pool) {
          let best = 0;
          for (const key of r.keys) {
            // ponytail: first letter must match (typos rarely hit it); drop this if recall on typos is too low.
            if (key[0] !== q[0] || Math.abs(key.length - q.length) > 3) continue;
            best = Math.max(best, 1 - osa(q, key) / Math.max(q.length, key.length));
          }
          if (best >= FUZZY_MIN) add(r, i, j, best, 'fuzzy');
        }
      }
    };
    const prefixesOf = (len: number, minLevel: number) =>
      new Set([
        ...cands.filter((c) => c.r.level >= minLevel && c.r.level <= 2 && free(c.i, c.j)).map((c) => c.r.kode.slice(0, len)),
        ...(postalDesa ?? []).map((k) => k.slice(0, len)),
      ]);
    fuzzy([...descendants('', 0), ...descendants('', 1)]);
    const kabs = prefixesOf(5, 1);
    fuzzy([...kabs].flatMap((k) => descendants(k, 2)));
    const kecs = prefixesOf(8, 2);
    // Desa inside the kecamatan found; inside the whole kabupaten when none of its kecamatan was found.
    fuzzy([...kabs].flatMap((k) => descendants(k, 3).filter((d) => kecs.has(d.kode.slice(0, 8)) || ![...kecs].some((c) => c.startsWith(k)))));

    // 6. Chains. Each candidate region (and what the postal code pins down) is a possible deepest level;
    // its ancestors collect the non-overlapping names that support them.
    const live = cands.filter((c) => free(c.i, c.j));
    const deepest = new Set(live.map((c) => c.r.kode));
    if (postalDesa) {
      for (const base of [...deepest]) {
        const under = postalDesa.filter((k) => k.startsWith(`${base}.`));
        if (under.length) deepest.add(commonPrefix(under));
      }
      const p = commonPrefix(postalDesa);
      if (p) deepest.add(p);
    }

    const markedSpans = [...new Map(live.filter((c) => c.marked).map((c) => [`${c.i},${c.j}`, [c.i, c.j] as const])).values()];
    const evaluate = (kode: string): Chain => {
      const path: Region[] = [];
      for (let k = kode; k; k = parentOf(k)) path.unshift(regions.get(k)!);
      const ev: (Cand | null)[] = [];
      const taken: Cand[] = [];
      for (let l = path.length - 1; l >= 0; l--) {
        let best: Cand | null = null;
        const former = l === 2 && path[3] ? formerKec.get(path[3].kode) : undefined;
        for (const c of live)
          if ((c.r === path[l] || c.r.kode === former) && !taken.some((t) => c.i < t.j && t.i < c.j) && (!best || c.pts > best.pts)) best = c;
        if (best) taken.push(best);
        ev[l] = best;
      }
      let score = taken.reduce((a, c) => a + c.pts, 0);
      // A name the text labels explicitly ("kec. X") that this reading leaves unused speaks against it.
      // So does an unused kecamatan name from the same kabupaten: the text names two different kecamatan.
      const unused = (c: Cand) => !taken.some((t) => c.i < t.j && t.i < c.j);
      for (const [i, j] of markedSpans) if (!taken.some((t) => i < t.j && t.i < j)) score -= CONTRADICTED;
      const siblings = new Set(
        live.filter((c) => !c.marked && c.r.level === 2 && path[2] && c.r !== path[2] && parentOf(c.r.kode) === path[1].kode && unused(c)).map((c) => `${c.i},${c.j}`),
      );
      score -= siblings.size * CONTRADICTED_SIBLING;
      let postalOk = false;
      if (postalDesa) {
        const fits = (r: Region) => postalDesa.some((k) => k === r.kode || k.startsWith(`${r.kode}.`));
        postalOk = fits(path[path.length - 1]);
        score += postalOk ? 1.5 : path.slice(1).some(fits) ? 0.75 : -0.5;
      }
      // The hint counts like a provinsi name in the text.
      const hinted = !!hint?.provinsi && path[0].kode === hint.provinsi && !ev[0];
      if (hinted) score += WEIGHT[0];
      // A kecamatan or desa name alone, with nothing above it, is weak: the same names recur across Indonesia.
      if (taken.length + (postalOk ? 1 : 0) + (hinted ? 1 : 0) === 1 && taken[0]?.r.level >= 2) score *= 0.5;
      return { path, ev, score, postalOk, postalChecked: !!postalDesa };
    };
    const chains = [...deepest]
      .map(evaluate)
      .sort((a, b) => b.score - a.score || b.path.length - a.path.length || (a.path.at(-1)!.kode < b.path.at(-1)!.kode ? -1 : 1));

    const base = {
      postalCode,
      street,
      number: number?.replace(/\s+/g, '').toUpperCase() ?? null,
      rt: rtrw?.[1]?.padStart(3, '0') ?? null,
      rw: rw?.padStart(3, '0') ?? null,
      block: block ? `Blok ${block.toUpperCase()}` : null,
      phone,
      input,
    };
    const best = chains[0];
    if (!best || best.score <= 0) {
      const detail = leftover(new Set());
      return { provinsi: null, kabkota: null, kecamatan: null, kelurahan: null, ...base, detail, confidence: 0, alternatives: [], warnings: [] };
    }
    const bestKode = best.path.at(-1)!.kode;
    const rivals = chains.filter((c) => c !== best && !bestKode.startsWith(`${c.path.at(-1)!.kode}.`) && c.score > 0);

    function leftover(spent: Set<number>) {
      const segs = new Map<number, string[]>();
      toks.forEach((t, k) => {
        if (t.marker || used.has(k) || spent.has(k)) return;
        segs.set(t.seg, [...(segs.get(t.seg) ?? []), t.t]);
      });
      return segs.size ? [...segs.values()].map(title).join(', ') : null;
    }

    function toResult(c: Chain, margin: number, alternatives: ParseResult[]): ParseResult {
      const evs = c.ev.filter((e): e is Cand => !!e);
      const levels = evs.length + (c.postalOk ? 1 : 0);
      const quality = evs.length ? evs.reduce((a, e) => a + e.sim, 0) / evs.length : 0.8;
      let confidence = quality * (levels >= 3 ? 0.97 : levels === 2 ? 0.9 : 0.6);
      const warnings: Warning[] = [];
      if (c.postalChecked && !c.postalOk) {
        confidence *= 0.8;
        warnings.push({ code: 'POSTAL_CODE_MISMATCH', message: `Postal code ${postalCode} does not belong to ${c.path.at(-1)!.nama}` });
      }
      if (margin < 1) {
        confidence *= 0.5;
        warnings.push({ code: 'AMBIGUOUS_REGION', message: 'Another reading of the regions is almost as likely; see alternatives' });
      } else if (margin < 2) confidence *= 0.9;
      confidence = round(confidence);
      const moved = c.ev[2] && c.ev[2].r !== c.path[2] ? c.ev[2].r : undefined;
      if (moved)
        warnings.push({ code: 'REGION_MOVED', message: `${c.path[3].nama} moved from kecamatan ${moved.nama} to ${c.path[2].nama} (Kepmendagri 2025)` });
      const spent = new Set(evs.flatMap((e) => Array.from({ length: e.j - e.i }, (_, k) => e.i + k)));
      const match = (l: number): RegionMatch | null => {
        const r = c.path[l];
        if (!r) return null;
        const e = c.ev[l];
        return e
          ? { code: r.kode, name: r.nama, matchedText: text(e.i, e.j), method: e.r === r ? e.method : 'alias', score: round(e.sim) }
          : { code: r.kode, name: r.nama, matchedText: '', method: 'inferred', score: confidence };
      };
      return {
        provinsi: match(0), kabkota: match(1), kecamatan: match(2), kelurahan: match(3),
        ...base, detail: leftover(spent), confidence, alternatives, warnings,
      };
    }

    const margin = rivals.length ? best.score - rivals[0].score : Infinity;
    const alternatives = rivals.slice(0, 3).map((c) => toResult(c, c.score - best.score, []));
    return toResult(best, margin, alternatives);
  }

  return {
    parse,
    parseMany: (inputs: string[], options?: ParseOptions) => inputs.map((x) => parse(x, options)),
    format,
  };
}

/** One standard line: "Jalan Sudirman No. 5, RT 001/RW 002, Pemecutan, Denpasar Barat, Kota Denpasar, Bali 80119". */
export function format(r: ParseResult): string {
  const street = [r.street, r.number && `No. ${r.number}`].filter(Boolean).join(' ');
  const rtrw = [r.rt && `RT ${r.rt}`, r.rw && `RW ${r.rw}`].filter(Boolean).join('/');
  const last = [r.provinsi?.name, r.postalCode].filter(Boolean).join(' ');
  return [street, rtrw, r.block, r.detail, r.kelurahan?.name, r.kecamatan?.name, r.kabkota?.name, last].filter(Boolean).join(', ');
}

export type Parser = Awaited<ReturnType<typeof createParser>>;
