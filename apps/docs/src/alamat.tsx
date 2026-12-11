// "Urai Alamat": paste addresses or upload a CSV, get regions with Kemendagri codes, correct one in the picker, download CSV.
// Everything runs in the browser: addresses are never sent anywhere.
import { createParser, format, type ParseResult, type Parser } from '@nusawilayah/alamat';
import { createWilayah, type Alamat } from '@nusawilayah/core';
import { WilayahPicker } from '@nusawilayah/react';
import '@nusawilayah/react/style.css';
import { StrictMode, useEffect, useState, type ChangeEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteNav } from './nav.tsx';
import './site.css';

const wilayah = createWilayah({ baseUrl: import.meta.env.BASE_URL, cache: 'indexeddb' });

const CONTOH = [
  'jl. sudirman no 5 kec denpasar barat 80119',
  'Kirim ke Bu Ani 081234567890 jl mawar no 3 rt 2 rw 4, maguwoharjo depok sleman depan indomaret',
  'KEL. GEGERKALONG KEC. SUKASARI KOTA BANDUNG 40153',
  'bandung',
].join('\n');
// ponytail: up to 5,000 rows per run; parsing is ~1 ms each, raise when someone needs more in one go.
const MAX_ROWS = 5000;

/** First column of each CSV line (quotes handled), so a one-column export or a full sheet both work. */
const firstColumn = (line: string) => {
  const m = /^\s*"((?:[^"]|"")*)"/.exec(line);
  return m ? m[1].replace(/""/g, '"') : line.split(/[,;\t]/)[0];
};
const csvCell = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const kodeOf = (r: ParseResult) => (r.kelurahan ?? r.kecamatan ?? r.kabkota ?? r.provinsi)?.code;

// A row corrected in the picker (k) overrides the parsed regions.
type Col = [string, (r: ParseResult, k?: Alamat) => string | number | null | undefined];
const COLUMNS: Col[] = [
  ['input', (r) => r.input],
  ['kode', (r, k) => (k ? (k.desa ?? k.kecamatan ?? k.kabupaten ?? k.provinsi)?.kode : kodeOf(r))],
  ['kelurahan', (r, k) => (k ? k.desa?.nama : r.kelurahan?.name)],
  ['kecamatan', (r, k) => (k ? k.kecamatan?.nama : r.kecamatan?.name)],
  ['kabkota', (r, k) => (k ? k.kabupaten?.nama : r.kabkota?.name)],
  ['provinsi', (r, k) => (k ? k.provinsi?.nama : r.provinsi?.name)],
  ['kode_pos', (r, k) => (k ? k.kodePos : r.postalCode)],
  ['jalan', (r) => r.street],
  ['nomor', (r) => r.number],
  ['rt', (r) => r.rt],
  ['rw', (r) => r.rw],
  ['detail', (r) => r.detail],
  ['telepon', (r) => r.phone],
  ['keyakinan', (r, k) => (k ? 'dikoreksi' : r.confidence)],
  ['peringatan', (r, k) => (k ? '' : r.warnings.map((w) => w.code).join(' '))],
  ['alamat_baku', (r, k) => (k ? null : format(r))],
];

function download(rows: ParseResult[], koreksi: Record<number, Alamat>) {
  const lines = rows.map((r, i) => COLUMNS.map(([, f]) => csvCell(f(r, koreksi[i]))).join(','));
  const csv = [COLUMNS.map(([h]) => h).join(','), ...lines].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv' })); // BOM: Excel opens it as UTF-8
  a.download = 'alamat-terurai.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


function Urai() {
  const [parser, setParser] = useState<Parser | { error: string }>();
  const [text, setText] = useState(CONTOH);
  const [rows, setRows] = useState<ParseResult[]>([]);
  const [selected, setSelected] = useState(0);
  const [koreksi, setKoreksi] = useState<Record<number, Alamat>>({});

  useEffect(() => {
    createParser({ baseUrl: import.meta.env.BASE_URL }).then(setParser, (e: Error) => setParser({ error: e.message }));
  }, []);
  const ready = parser && 'parse' in parser ? parser : undefined;

  const run = (input: string) => {
    if (!ready) return;
    const lines = input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, MAX_ROWS);
    setRows(ready.parseMany(lines));
    setSelected(0);
    setKoreksi({});
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lines = (await file.text()).replace(/^﻿/, '').split(/\r?\n/).map(firstColumn);
    setText(lines.join('\n'));
    run(lines.join('\n'));
  };

  const r = rows[selected];
  return (
    <>
      <SiteNav page="alamat" />
      <header className="page-head">
        <h1>Urai Alamat</h1>
        <p className="lead">
          Tempel alamat bebas, satu per baris, atau unggah CSV (kolom pertama). Hasilnya provinsi, kabupaten/kota, kecamatan dan
          kelurahan/desa dengan kode Kemendagri, plus kode pos, jalan dan RT/RW. Semua diproses di browser Anda: alamat tidak dikirim ke
          mana pun.
        </p>
        <p className="note">
          Untuk developer: <a href="https://www.npmjs.com/package/@nusawilayah/alamat">@nusawilayah/alamat</a> melakukan hal yang sama di kode Anda.
        </p>
      </header>
      <main>
        <section aria-labelledby="masukan" className="card">
          <h2 id="masukan">Alamat</h2>
          <label htmlFor="teks" className="sr-label">Alamat, satu per baris</label>
          <textarea id="teks" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="alamat-input" />
          <div className="alamat-actions">
            <button type="button" onClick={() => run(text)} disabled={!ready}>
              {ready ? 'Urai' : 'Memuat data wilayah…'}
            </button>
            <label className="inline">
              Unggah CSV <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={upload} disabled={!ready} />
            </label>
            {rows.length > 0 && (
              <button type="button" onClick={() => download(rows, koreksi)}>
                Unduh hasil (CSV)
              </button>
            )}
          </div>
          {parser && 'error' in parser && <p role="alert">Gagal memuat data: {parser.error}</p>}
        </section>

        {rows.length > 0 && (
          <section aria-labelledby="hasil" className="card">
            <h2 id="hasil">Hasil ({rows.length})</h2>
            <div className="alamat-table" tabIndex={0} role="region" aria-label="Tabel hasil">
              <table data-testid="hasil">
                <thead>
                  <tr>
                    <th scope="col">Alamat</th>
                    <th scope="col">Kelurahan/desa</th>
                    <th scope="col">Kecamatan</th>
                    <th scope="col">Kabupaten/kota</th>
                    <th scope="col">Keyakinan</th>
                    <th scope="col"><span className="sr-label">Koreksi</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i} aria-selected={i === selected}>
                      <td>{row.input}</td>
                      <td>{koreksi[i]?.desa?.nama ?? row.kelurahan?.name ?? '–'}</td>
                      <td>{koreksi[i]?.kecamatan?.nama ?? row.kecamatan?.name ?? '–'}</td>
                      <td>{koreksi[i]?.kabupaten?.nama ?? row.kabkota?.name ?? '–'}</td>
                      <td className={koreksi[i] ? '' : row.confidence >= 0.9 ? 'yakin' : 'tinjau'}>
                        {koreksi[i] ? 'dikoreksi' : row.confidence.toFixed(2)}
                      </td>
                      <td>
                        <button type="button" onClick={() => setSelected(i)} aria-label={`Periksa baris ${i + 1}`}>
                          Periksa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {r && (
          <section aria-labelledby="periksa" className="card">
            <h2 id="periksa">Periksa baris {selected + 1}</h2>
            <p data-testid="baku">{format(r)}</p>
            {r.warnings.map((w) => (
              <p key={w.code} className="tinjau">{w.code === 'AMBIGUOUS_REGION' ? 'Ambigu: ada bacaan lain yang hampir sama kuat.' : 'Kode pos tidak cocok dengan wilayah.'}</p>
            ))}
            {r.alternatives.length > 0 && (
              <p>
                Kemungkinan lain:{' '}
                {r.alternatives.map((a) => [a.kelurahan?.name, a.kecamatan?.name, a.kabkota?.name].filter(Boolean).join(', ')).join(' · ')}
              </p>
            )}
            <p>Koreksi lewat picker. Picker sudah terisi dengan hasil urai:</p>
            <WilayahPicker key={selected} client={wilayah} defaultValue={kodeOf(r)} onChange={(a) => setKoreksi((k) => ({ ...k, [selected]: a }))} />
          </section>
        )}
      </main>
      <footer>Data © cahya dsn (MIT), kode dan nama dari Kepmendagri No. 300.2.2-2430 Tahun 2025.</footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Urai />
  </StrictMode>,
);
