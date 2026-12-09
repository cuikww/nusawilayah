// Builds bench/jakarta.json: a test set with desa/kelurahan labels, from DKI Jakarta's school database.
//   node scripts/bench-jakarta.mjs <path to database-sekolah.csv>
// Source: "Database Sekolah" (periode 2024), Satu Data Jakarta, also listed on data.go.id:
// https://data.go.id/dataset/dataset/database-sekolah (export: satudata.jakarta.go.id/backend/restapi/v1/datasets/export/
// f1ed8b62e465f0463c045cf2f10f8330/database-sekolah.csv). No licence is stated; only the street address and the
// region labels are kept, not school names.
//
// One school per kelurahan (the first by a hash of its NPSN), so every kelurahan in Jakarta is covered once.
// Labels: the kabupaten/kota, kecamatan and kelurahan names matched to Kemendagri codes by exact name (ignoring case,
// spaces and punctuation), independently of the parser; rows that do not match exactly one region are skipped.
// Inputs: the real street address plus the region names, in rotating styles.
import { readFileSync, writeFileSync } from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) throw new Error('usage: node scripts/bench-jakarta.mjs <database-sekolah.csv>');
const data = new URL('../../data/dist/', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, data), 'utf8'));
const key = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Kemendagri: kabupaten/kota of DKI by bare name, then kecamatan and kelurahan by name under their parent.
const kabs = new Map(read('kabupaten/31.json').map(([kode, nama]) => [key(nama.replace(/^(kota|kabupaten) administrasi /i, '')), kode]));
const children = (parent, level) =>
  new Map(read(`${level}/${parent}.json`).map(([kode, nama]) => [key(nama), kode]));

const hash = (s) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
};
// Minimal CSV row parser: quoted fields with "" escapes.
const parseRow = (line) => [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"').trim());

const [header, ...lines] = readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
const col = Object.fromEntries(parseRow(header).map((h, i) => [h, i]));
const rows = lines.map(parseRow).sort((a, b) => hash(a[col.npsn]) - hash(b[col.npsn]) || (a[col.npsn] < b[col.npsn] ? -1 : 1));

const title = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const popular = { 'Jakarta Pusat': 'Jakpus', 'Jakarta Utara': 'Jakut', 'Jakarta Barat': 'Jakbar', 'Jakarta Selatan': 'Jaksel', 'Jakarta Timur': 'Jaktim' };
const typo = (w) => {
  const i = Math.max(1, Math.floor(w.length / 2) - 1); // swap two letters in the middle: never the first letter
  return w.length < 6 ? w : w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
};
const STYLES = [
  (n) => `${n.street}, Kel. ${n.kel}, Kec. ${n.kec}, ${n.kab}`,
  (n) => `${n.street} ${n.kel} ${n.kec} ${n.kab}`.toLowerCase().replace(/,/g, ''),
  (n) => `${n.kab}, ${n.kec}, ${n.kel}, ${n.street}`,
  (n) => `${n.street}, ${n.kel}, ${n.kab}, DKI Jakarta`, // no kecamatan: inferred from the kelurahan
  (n) => `${n.street} Kel. ${typo(n.kel)} Kec. ${n.kec}`,
  (n) => `${n.street}, ${n.kel}, ${n.kec}, ${popular[n.kab] ?? n.kab}`,
  (n) => `${n.street} KEL. ${n.kel} KEC. ${n.kec} ${n.kab}`.toUpperCase(),
];

const seen = new Set();
const cases = [];
for (const r of rows) {
  const street = (r[col.alamat] ?? '').replace(/\s+/g, ' ');
  if (street.length < 8 || !/[a-z]/i.test(street)) continue;
  const kabName = r[col.wilayah].replace(/^(kota|kab\.?)\s+adm\.?\s+/i, '').replace(/^kep\.?\s+/i, 'Kepulauan ');
  const kab = kabs.get(key(kabName));
  const kec = kab && children(kab, 'kecamatan').get(key(r[col.kecamatan]));
  const kel = kec && children(kec, 'desa').get(key(r[col.kelurahan]));
  if (!kel || seen.has(kel)) continue;
  seen.add(kel);
  const names = { street, kel: title(r[col.kelurahan]), kec: title(r[col.kecamatan]), kab: title(kabName) };
  cases.push({ input: STYLES[cases.length % STYLES.length](names), kab, kec, kel, npsn: r[col.npsn] });
}
cases.sort((a, b) => (a.kel < b.kel ? -1 : 1));
writeFileSync(new URL('../bench/jakarta.json', import.meta.url), `${JSON.stringify(cases, null, 1)}\n`);
console.log(`${cases.length} cases, ${new Set(cases.map((c) => c.kec)).size} kecamatan`);
