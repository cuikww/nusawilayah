// Builds bench/sekolah.json: a labeled test set from public school addresses (Dapodik), for the accuracy gate.
//   node scripts/bench-sekolah.mjs <path to sekolah_indonesia.json>
// Source: https://github.com/wahyusmktel/API-Sekolah-Indonesia (MIT), Dapodik data: real street addresses with
// provinsi, kabupaten/kota and kecamatan names. It has no desa/kelurahan, so only those two levels are labeled.
//
// Labels: the Dapodik names are matched to Kemendagri codes by exact name (ignoring case, spaces, dots and hyphens),
// independently of the parser; rows that do not match exactly one region are skipped.
// Inputs: the real street address plus the region names, rewritten in rotating styles (PRD: neat, abbreviated,
// no commas, typo, random order, noise). The selection is deterministic.
import { readFileSync, writeFileSync } from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) throw new Error('usage: node scripts/bench-sekolah.mjs <sekolah_indonesia.json>');
const data = new URL('../../data/dist/', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, data), 'utf8'));

const key = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
// "Kabupaten Bogor" / "Kab. Bogor" -> "kab|bogor"; "Kota Administrasi Jakarta Pusat" / "Kota Jakarta Pusat" -> "kota|jakartapusat"
const kabKey = (s) => {
  const m = /^\s*(kabupaten|kab\.?|kota)\s+(administrasi\s+|adm\.?\s+)?(.+)$/i.exec(s);
  return m ? `${m[1].toLowerCase().startsWith('kota') ? 'kota' : 'kab'}|${key(m[3])}` : undefined;
};

const kabs = new Map(); // kabKey -> [kode]
for (const [prov] of read('provinsi.json'))
  for (const [kode, nama] of read(`kabupaten/${prov}.json`)) {
    const k = kabKey(nama);
    kabs.set(k, [...(kabs.get(k) ?? []), kode]);
  }
const kecOf = new Map(); // kab kode -> Map(key(kecamatan) -> [kode])
const kecamatan = (kab) => {
  if (!kecOf.has(kab)) {
    const m = new Map();
    for (const [kode, nama] of read(`kecamatan/${kab}.json`)) m.set(key(nama), [...(m.get(key(nama)) ?? []), kode]);
    kecOf.set(kab, m);
  }
  return kecOf.get(kab);
};

// PRD: all provinsi, more weight on Jawa, Bali and Sumatra. 7 x 50 + 10 x 30 + 21 x 17 = 1007 (v0.3: 1,000).
const quota = (prov) => (/^3[1-6]$|^51$/.test(prov) ? 50 : /^1[1-9]$|^21$/.test(prov) ? 30 : 17);

// Small deterministic hash, so the sample does not follow the file order.
const hash = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
};

const rows = JSON.parse(readFileSync(file, 'utf8'));
const byProv = new Map();
for (const s of rows.sort((a, b) => hash(a.npsn) - hash(b.npsn) || (a.npsn < b.npsn ? -1 : 1))) {
  const street = (s.alamat_jalan ?? '').trim().replace(/\s+/g, ' ');
  if (street.length < 8 || !/[a-z]/i.test(street)) continue;
  const kab = kabs.get(kabKey(s.kabupaten_kota ?? ''));
  if (kab?.length !== 1) continue;
  const kec = kecamatan(kab[0]).get(key((s.kecamatan ?? '').replace(/^\s*kec\.?\s*/i, '')));
  if (kec?.length !== 1) continue;
  const prov = kab[0].slice(0, 2);
  const list = byProv.get(prov) ?? [];
  if (list.length < quota(prov)) byProv.set(prov, [...list, { s, street, kab: kab[0], kec: kec[0] }]);
}

const typo = (w) => {
  const i = Math.max(1, Math.floor(w.length / 2) - 1); // swap two letters in the middle: never the first letter
  return w.length < 6 ? w : w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
};
const STYLES = [
  ({ street, kec, kab, prov }) => `${street}, ${kec}, ${kab}, ${prov}`,
  ({ street, kec, kab }) => `${street} ${kec} ${kab}`.toLowerCase().replace(/,/g, ''),
  ({ street, kec, kab }) => `${kab}, ${kec}, ${street}`,
  ({ street, kecBare, kabBare, prov }) => `${street}, ${kecBare}, ${kabBare}, ${prov}`,
  ({ street, kecBare, kab }) => `${street}, Kec. ${typo(kecBare)}, ${kab}`,
  ({ s, street, kec, kab }) => `${s.sekolah} ${street} ${kec} ${kab} (depan masjid)`,
  ({ street, kec, kab }) => `${street.toUpperCase()} ${kec.toUpperCase()} ${kab.toUpperCase()}`,
];

const cases = [...byProv.keys()].sort().flatMap((prov) =>
  byProv.get(prov).map(({ s, street, kab, kec }, i) => {
    const names = {
      s,
      street,
      kec: s.kecamatan.trim(),
      kecBare: s.kecamatan.trim().replace(/^kec\.?\s*/i, ''),
      kab: s.kabupaten_kota.trim(),
      kabBare: s.kabupaten_kota.trim().replace(/^(kab\.?|kabupaten|kota)\s+/i, ''),
      prov: s.propinsi.trim().replace(/^prov\.?\s*/i, ''),
    };
    return { input: STYLES[(hash(s.npsn) + i) % STYLES.length](names), kab, kec, npsn: s.npsn };
  }),
);
writeFileSync(new URL('../bench/sekolah.json', import.meta.url), `${JSON.stringify(cases, null, 1)}\n`);
console.log(`${cases.length} cases from ${byProv.size} provinsi`);
