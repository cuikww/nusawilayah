import { readFile, writeFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import cases from '../bench/cases.json';
import jakarta from '../bench/jakarta.json';
import sekolah from '../bench/sekolah.json';
import { createParser, format, type Parser } from './index.ts';
import KODEPOS_PREFIX from './kodepos-prefix.ts';

const dataDir = new URL('../../data/dist/', import.meta.url);
const baselineUrl = new URL('../bench/baseline.json', import.meta.url);
const readmeUrl = new URL('../README.md', import.meta.url);
const fetcher = async (path: string) => JSON.parse(await readFile(new URL(path, dataDir), 'utf8'));

let p: Parser;
beforeAll(async () => {
  p = await createParser({ fetcher });
});

describe('patterns', () => {
  it('extracts phone, RT/RW, number, block and postal code', () => {
    const r = p.parse('Perum Griya Asri Blok C3 jl mawar no. 12a RT 02 / RW 005 hp: 0812-3456-7890 Sinduharjo Ngaglik Sleman 55581');
    expect(r).toMatchObject({ phone: '081234567890', rt: '002', rw: '005', number: '12A', block: 'Blok C3', postalCode: '55581', street: 'Jalan Mawar' });
    expect(r.detail).toBe('Perum Griya Asri');
  });

  it('reads rt/rw 003/004', () => {
    expect(p.parse('rt/rw 003/004 tebet jakarta selatan')).toMatchObject({ rt: '003', rw: '004' });
  });
});

describe('regions', () => {
  it('reads the PRD example', () => {
    const r = p.parse('jl. sudirman no 5 kec denpasar barat 80119');
    expect(r.kecamatan).toMatchObject({ code: '51.71.03', method: 'exact' });
    expect(r.kabkota).toMatchObject({ code: '51.71', method: 'inferred' });
    expect(r.kelurahan).toBeNull(); // 80119 covers four kelurahan: not guessed
    expect(r.street).toBe('Jalan Sudirman');
    expect(format(r)).toBe('Jalan Sudirman No. 5, Denpasar Barat, Kota Denpasar, Bali 80119');
  });

  it('tells Kota from Kabupaten and flags a bare ambiguous name', () => {
    expect(p.parse('kota bandung').kabkota?.code).toBe('32.73');
    expect(p.parse('kab. bandung').kabkota?.code).toBe('32.04');
    const r = p.parse('bandung');
    expect(r.warnings.map((w) => w.code)).toContain('AMBIGUOUS_REGION');
    expect(r.confidence).toBeLessThan(0.5);
    expect([r.kabkota?.code, ...r.alternatives.map((a) => a.kabkota?.code)]).toEqual(expect.arrayContaining(['32.04', '32.73']));
  });

  it('does not trust a village name alone', () => {
    const r = p.parse('mekarsari');
    expect(r.confidence).toBeLessThan(0.5);
    expect(r.alternatives.length).toBeGreaterThan(0);
  });

  it('flags a postal code from another place', () => {
    const r = p.parse('Caturtunggal, Depok, Sleman 80361');
    expect(r.kelurahan?.code).toBe('34.04.07.2001');
    expect(r.warnings.map((w) => w.code)).toContain('POSTAL_CODE_MISMATCH');
  });

  it('matches names written with or without spaces', () => {
    expect(p.parse('Kec. Bagan Sinembah, Kab. Rokan Hilir').kecamatan).toMatchObject({ code: '14.07.05', method: 'fuzzy', score: 0.95 });
    expect(p.parse('Gunung Putri, Kab. Bogor').kecamatan?.code).toBe('32.01.02');
  });

  it('accepts the former kecamatan of a desa that moved in 2025', () => {
    const r = p.parse('Desa Tohitisari, Kec. Toili, Kab. Banggai');
    expect(r.kelurahan?.code).toBe('72.01.24.2007');
    expect(r.kecamatan).toMatchObject({ code: '72.01.24', name: 'Toili Jaya', matchedText: 'toili', method: 'alias' });
    expect(r.warnings.map((w) => w.code)).toEqual(['REGION_MOVED']);
    expect(r.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('uses the hint for an ambiguous name', () => {
    expect(p.parse('depok').kabkota?.code).toBe('32.76');
    expect(p.parse('depok', { hint: { provinsi: '34' } }).provinsi?.code).toBe('34');
  });

  it('returns nulls for text without regions', () => {
    expect(p.parse('kirim cepat ya')).toMatchObject({ provinsi: null, kabkota: null, confidence: 0, detail: 'Kirim Cepat Ya' });
  });

  it('loads only the requested provinsi', async () => {
    const bali = await createParser({ fetcher, provinces: ['51'] });
    expect(bali.parse('Seminyak Kuta Badung').kelurahan?.code).toBe('51.03.01.1005');
    expect(bali.parse('Kota Bandung').kabkota).toBeNull();
  });
});

it('kodepos-prefix.ts matches the data (run `pnpm kodepos-prefix` if not)', async () => {
  const want: Record<string, Set<string>> = {};
  for (const prefix of Object.values(KODEPOS_PREFIX).flat())
    for (const rows of Object.values((await fetcher(`kodepos/${prefix}.json`)) as Record<string, [string][]>))
      for (const [kode] of rows) (want[kode.slice(0, 2)] ??= new Set()).add(prefix);
  for (const [prov, prefixes] of Object.entries(want)) expect(KODEPOS_PREFIX[prov]).toEqual([...prefixes].sort());
});

// Accuracy gate on three labeled sets: bench/sekolah.json (1,007 public school addresses, Dapodik), bench/jakarta.json
// (266 Jakarta schools, one per kelurahan, with kelurahan labels) and bench/cases.json (hand-written). Each must meet the PRD's v0.3 targets and stay within 1 point of
// bench/baseline.json. After an intended change: `pnpm bench:update` rewrites the baseline and the table in README.md.
type Case = { input: string; kab: string; kec?: string; kel?: string };
const SETS: Record<string, Case[]> = { sekolah, jakarta, cases };
type Report = { cases: number; kabkota: number; kecamatan: number; kelurahan: number | null; confidentlyWrong: number };

function measure(set: Case[]): Report {
  const rows = set.map((c) => ({ c, r: p.parse(c.input) }));
  const acc = (key: 'kab' | 'kec' | 'kel', field: 'kabkota' | 'kecamatan' | 'kelurahan') => {
    const labeled = rows.filter(({ c }) => c[key]);
    return labeled.length ? labeled.filter(({ c, r }) => r[field]?.code === c[key]).length / labeled.length : null;
  };
  const wrong = (c: Case, r: ReturnType<Parser['parse']>) =>
    r.kabkota?.code !== c.kab || (!!c.kec && r.kecamatan?.code !== c.kec) || (!!c.kel && r.kelurahan?.code !== c.kel);
  for (const { c, r } of rows) if (wrong(c, r)) console.log('MISS', c.input, '->', r.kabkota?.code, r.kecamatan?.code, r.kelurahan?.code, r.confidence);
  return {
    cases: rows.length,
    kabkota: acc('kab', 'kabkota')!,
    kecamatan: acc('kec', 'kecamatan')!,
    kelurahan: acc('kel', 'kelurahan'),
    confidentlyWrong: rows.filter(({ c, r }) => r.confidence >= 0.9 && wrong(c, r)).length / rows.length,
  };
}

it('meets the accuracy targets on the labeled sets', async () => {
  const reports = Object.fromEntries(Object.entries(SETS).map(([name, set]) => [name, measure(set)]));
  if ((import.meta as ImportMeta & { env: { MODE: string } }).env.MODE === 'baseline') {
    await writeFile(baselineUrl, `${JSON.stringify(reports, null, 2)}\n`);
    const pct = (x: number | null) => (x === null ? 'not labeled' : `${Math.round(x * 1000) / 10}%`);
    const sets = [reports.sekolah, reports.jakarta, reports.cases];
    const row = (label: string, f: (r: Report) => string, target: string) => `| ${label} | ${sets.map(f).join(' | ')} | ${target} |`;
    const table = [
      '| Metric | [Public schools, Indonesia](bench/sekolah.json) | [Public schools, Jakarta](bench/jakarta.json) | [Hand-written](bench/cases.json) | v0.3 target |',
      '| --- | --- | --- | --- | --- |',
      row('Addresses', (r) => String(r.cases), '1,000'),
      row('kabupaten/kota', (r) => pct(r.kabkota), '≥ 97%'),
      row('kecamatan', (r) => pct(r.kecamatan), '≥ 92%'),
      row('desa/kelurahan', (r) => pct(r.kelurahan), '≥ 80%'),
      row('confidently wrong (confidence ≥ 0.9 but wrong)', (r) => pct(r.confidentlyWrong), '≤ 1%'),
    ].join('\n');
    const readme = await readFile(readmeUrl, 'utf8');
    await writeFile(readmeUrl, readme.replace(/(<!-- bench:start -->)[\s\S]*?(<!-- bench:end -->)/, `$1\n${table}\n$2`));
  }
  const baseline = JSON.parse(await readFile(baselineUrl, 'utf8')) as Record<string, Report>;
  console.log(reports);
  for (const [name, report] of Object.entries(reports)) {
    expect(report.kabkota, `${name} kabkota`).toBeGreaterThanOrEqual(0.97);
    expect(report.kecamatan, `${name} kecamatan`).toBeGreaterThanOrEqual(0.92);
    if (report.kelurahan !== null) expect(report.kelurahan, `${name} kelurahan`).toBeGreaterThanOrEqual(0.8);
    expect(report.confidentlyWrong, `${name} confidentlyWrong`).toBeLessThanOrEqual(0.01);
    for (const k of ['kabkota', 'kecamatan', 'kelurahan'] as const)
      if (report[k] !== null) expect(report[k], `${name} ${k}`).toBeGreaterThanOrEqual(baseline[name][k]! - 0.01);
    expect(report.confidentlyWrong, `${name} confidentlyWrong`).toBeLessThanOrEqual(baseline[name].confidentlyWrong + 0.01);
  }
});

it('parses in under 2 ms per address (PRD v0.3)', () => {
  const inputs = [...sekolah, ...cases].map((c) => c.input);
  const t = performance.now();
  p.parseMany(inputs);
  const ms = (performance.now() - t) / inputs.length;
  console.log('ms per address', ms.toFixed(3));
  expect(ms).toBeLessThan(2);
}, 30_000);

// PRD: building one provinsi's index < 100 ms in the browser. Measured here in Node with the files already in memory.
it('builds the index of the largest provinsi in under 100 ms', async () => {
  const files = new Map<string, unknown>();
  const preload = async (path: string) => {
    if (!files.has(path)) files.set(path, await fetcher(path));
    return files.get(path);
  };
  await createParser({ fetcher: preload, provinces: ['35'] }); // Jawa Timur: most desa
  const t = performance.now();
  await createParser({ fetcher: preload, provinces: ['35'] });
  expect(performance.now() - t).toBeLessThan(100);
});

// Edge runtimes (Cloudflare Workers, Vercel Edge) have no Node APIs: the published code must not use any.
it('uses no Node APIs', async () => {
  const src = await readFile(new URL('./index.ts', import.meta.url), 'utf8');
  expect(src).not.toMatch(/from ['"]node:|require\(|process\.|Buffer|__dirname/);
});
