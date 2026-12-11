import { createParser, format, type ParseResult, type Parser } from '@nusawilayah/alamat';
import { createWilayah, type Migration, type SearchResult } from '@nusawilayah/core';
import { PetaIndonesia } from '@nusawilayah/map-react';
import { labelsEn, labelsId, WilayahPicker, type Alamat } from '@nusawilayah/react';
import themeUrl from '@nusawilayah/react/style.css?url';
import { useEffect, useState, type ReactNode } from 'react';
import { REPO, SiteNav } from './nav.tsx';

const BASE = import.meta.env.BASE_URL;
// Self-hosted data next to the site, cached in IndexedDB so repeat visits work offline.
const client = createWilayah({ baseUrl: BASE, cache: 'indexeddb' });
const CDN = 'https://cdn.jsdelivr.net/npm/@nusawilayah/data@2025.2';
const doc = (path: string) => `${REPO}/blob/main/${path}`;
const angka = (n: number) => n.toLocaleString('id-ID');

/** Runs `fn(input)` after typing pauses; drops answers for inputs the user has already left. */
function useLive<T>(input: string, fn: (input: string) => Promise<T>) {
  const [out, setOut] = useState<{ input: string; value?: T; error?: string }>();
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => fn(input).then(
      (value) => live && setOut({ input, value }),
      (e: Error) => live && setOut({ input, error: e.message }),
    ), 150);
    return () => { live = false; clearTimeout(t); };
  }, [input]);
  return out?.input === input ? out : undefined;
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="cmd">
      <code>{text}</code>
      <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
        {done ? 'Tersalin' : 'Salin'}
      </button>
    </div>
  );
}

function Chips({ items, onPick, label }: { items: string[]; onPick: (s: string) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {items.map((s) => <button key={s} type="button" onClick={() => onPick(s)}>{s}</button>)}
    </div>
  );
}

function Section({ id, pkg, title, children, intro }: { id: string; pkg: string; title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="pkg">
      <div className="pkg-head">
        <a className="pkg-name" href={`https://www.npmjs.com/package/${pkg}`}>{pkg}</a>
        <h2 id={`${id}-h`}>{title}</h2>
        <p>{intro}</p>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- hero

const ANATOMI = [
  ['51', 'Bali', 'provinsi'],
  ['03', 'Kabupaten Badung', 'kabupaten/kota'],
  ['01', 'Kuta', 'kecamatan'],
  ['1001', 'Tuban', 'kelurahan · 80361'],
];

function Hero() {
  return (
    <header className="hero">
      <div className="hero-text">
        <h1>Data wilayah Indonesia untuk formulir, alamat, dan peta.</h1>
        <p className="lead">
          Provinsi, kabupaten/kota, kecamatan dan desa/kelurahan dengan kode resmi <strong>Kepmendagri No. 300.2.2-2430 Tahun 2025</strong> dan
          kode pos. Komponen React, klien tanpa framework, parser alamat, peta SVG, serta JSON, SQLite dan CSV untuk bahasa lain. Gratis, MIT,
          tanpa API key.
        </p>
        <Copy text="npm install @nusawilayah/react" />
        <dl className="stats">
          {([[38, 'provinsi'], [514, 'kabupaten/kota'], [7285, 'kecamatan'], [83762, 'desa/kelurahan']] as const).map(([n, l]) => (
            <div key={l}><dt>{l}</dt><dd>{angka(n)}</dd></div>
          ))}
        </dl>
      </div>
      <figure className="anatomi" aria-labelledby="anatomi-cap">
        <div className="anatomi-kode" aria-hidden="true">
          {ANATOMI.map(([k], i) => <span key={k}>{i ? '.' : ''}{k}</span>)}
        </div>
        <ol>
          {ANATOMI.map(([k, nama, level], i) => (
            <li key={k}>
              <code>{ANATOMI.slice(0, i + 1).map((a) => a[0]).join('.')}</code>
              <span>{nama}</span>
              <small>{level}</small>
            </li>
          ))}
        </ol>
        <figcaption id="anatomi-cap">Satu kode menyimpan seluruh alamat. Simpan <code>51.03.01.1001</code>, pulihkan provinsi sampai kelurahan.</figcaption>
      </figure>
    </header>
  );
}

const PAKET = [
  ['#picker', '@nusawilayah/react', 'Dropdown bertingkat atau satu kotak cari', '~3 KB'],
  ['#cari', '@nusawilayah/core', 'Data, cari, kode lama → baru. Tanpa framework', '~3,5 KB'],
  ['#alamat', '@nusawilayah/alamat', 'Teks alamat bebas → kode wilayah', '~6 KB'],
  ['#peta', '@nusawilayah/map-react', 'Peta SVG, klik untuk memilih, choropleth', '~2,5 KB'],
  ['#data', '@nusawilayah/data', 'JSON, SQLite, CSV untuk PHP, Python, Go…', 'data'],
];

function Paket() {
  return (
    <nav aria-label="Paket" className="paket">
      <ul>
        {PAKET.map(([href, name, text, size]) => (
          <li key={name}>
            <a href={href}>
              <code>{name.replace('@nusawilayah/', '')}</code>
              <span>{text}</span>
              <small>{size === 'data' ? 'dimuat sesuai kebutuhan' : `${size} gzip`}</small>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ---------------------------------------------------------------- picker

const PROVINSI = { all: undefined, bali: ['51', '52', '53'], jawa: ['31', '32', '33', '34', '35', '36'] } as const;
const VALUES = { none: '', tuban: '51.03.01.1001', jakarta: '31.71.01' } as const;

interface Options {
  mode: 'cascade' | 'search';
  levels: number;
  english: boolean;
  provinsi: keyof typeof PROVINSI;
  value: keyof typeof VALUES;
  theme: boolean;
}

function code(o: Options) {
  const props = [
    o.mode === 'search' && 'mode="search"',
    o.levels !== 4 && `levels={${o.levels}}`,
    o.english && 'labels={labelsEn}',
    PROVINSI[o.provinsi] && `provinsi={${JSON.stringify(PROVINSI[o.provinsi])}}`,
    VALUES[o.value] && `defaultValue="${VALUES[o.value]}"`,
    'onChange={(alamat) => save(alamat)}',
  ].filter(Boolean);
  const imports = ['WilayahPicker', ...(o.english ? ['labelsEn'] : [])].join(', ');
  return [
    `import { ${imports} } from '@nusawilayah/react'`,
    ...(o.theme ? [`import '@nusawilayah/react/style.css' // tema opsional`] : []),
    '',
    `<WilayahPicker ${props.join(' ')} />`,
  ].join('\n');
}

function Playground() {
  const [o, setO] = useState<Options>({ mode: 'cascade', levels: 4, english: false, provinsi: 'all', value: 'none', theme: true });
  const [alamat, setAlamat] = useState<Alamat>();
  const set = <K extends keyof Options>(k: K, v: Options[K]) => { setO({ ...o, [k]: v }); setAlamat(undefined); };
  const key = JSON.stringify(o); // remount on every option change, like a fresh page

  return (
    <Section id="picker" pkg="@nusawilayah/react" title="Pilih wilayah" intro={<>
      Dropdown bertingkat atau satu kotak cari yang menerima nama, kode pos, dan nama lama. Data dimuat per langkah, di bawah 1 KB. Elemen
      native dan combobox ARIA, diuji axe (WCAG 2.1 AA).
    </>}>
      <div className="demo playground">
        <form className="controls" onSubmit={(e) => e.preventDefault()} aria-label="Opsi picker">
          <fieldset>
            <legend>Mode</legend>
            <div className="seg">
              {([['cascade', 'Bertingkat'], ['search', 'Cari']] as const).map(([m, l]) => (
                <label key={m}>
                  <input type="radio" name="mode" checked={o.mode === m} onChange={() => set('mode', m)} /> <span>{l}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Tingkat
            <select value={o.levels} onChange={(e) => set('levels', Number(e.target.value))}>
              <option value={1}>1: provinsi</option>
              <option value={2}>2: + kabupaten/kota</option>
              <option value={3}>3: + kecamatan</option>
              <option value={4}>4: + desa/kelurahan</option>
            </select>
          </label>
          <label>
            Provinsi
            <select value={o.provinsi} onChange={(e) => set('provinsi', e.target.value as Options['provinsi'])}>
              <option value="all">Semua (38)</option>
              <option value="bali">Bali dan Nusa Tenggara</option>
              <option value="jawa">Jawa</option>
            </select>
          </label>
          <label>
            Nilai awal
            <select value={o.value} onChange={(e) => set('value', e.target.value as Options['value'])}>
              <option value="none">Kosong</option>
              <option value="tuban">51.03.01.1001 (Tuban, Kuta)</option>
              <option value="jakarta">31.71.01 (Gambir, Jakarta Pusat)</option>
            </select>
          </label>
          <label className="inline">
            <input type="checkbox" checked={o.english} onChange={(e) => set('english', e.target.checked)} /> Label bahasa Inggris
          </label>
          <label className="inline">
            <input type="checkbox" checked={o.theme} onChange={(e) => set('theme', e.target.checked)} /> Tema bawaan
          </label>
        </form>

        <div className="preview">
          {o.theme && <link rel="stylesheet" href={themeUrl} />}
          <div className="stage" lang={o.english ? 'en' : 'id'}>
            <WilayahPicker
              key={key}
              id="demo"
              client={client}
              mode={o.mode}
              levels={o.levels}
              labels={o.english ? labelsEn : labelsId}
              provinsi={PROVINSI[o.provinsi] && [...PROVINSI[o.provinsi]!]}
              defaultValue={VALUES[o.value] || undefined}
              onChange={setAlamat}
              name="alamat"
            />
          </div>
          <div className="io">
            <div>
              <h3>Kode</h3>
              <pre data-testid="code" tabIndex={0}>{code(o)}</pre>
            </div>
            <div>
              <h3>onChange</h3>
              <pre data-testid="output" tabIndex={0}>{alamat ? JSON.stringify(alamat, null, 2) : 'Pilih wilayah…'}</pre>
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- core: search and migrate

const STATUS: Record<Migration['status'], string> = {
  unchanged: 'Tidak berubah',
  renamed: 'Ganti nama',
  moved: 'Pindah kode',
  removed: 'Dihapus',
  unknown: 'Tidak dikenal',
};

function Cari() {
  const [q, setQ] = useState('denpasar sel');
  const [lama, setLama] = useState('72.01.09.2012');
  const hasil = useLive(q, (s) => (s.trim() ? client.search(s, { limit: 6 }) : Promise.resolve([] as SearchResult[])));
  const mig = useLive(lama.trim(), (k) => client.migrate(k));

  return (
    <Section id="cari" pkg="@nusawilayah/core" title="Cari dan migrasi kode" intro={<>
      Klien headless yang dipakai picker, untuk Vue, Svelte, Angular, atau server. Pencarian jalan di browser, tanpa server. <code>migrate()</code>{' '}
      memetakan kode yang tersimpan dengan Kepmendagri 2022 ke kode 2025.
    </>}>
      <div className="demo two">
        <div>
          <label className="field">
            <span>client.search(</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} aria-label="Kata kunci pencarian" />
            <span>)</span>
          </label>
          <Chips label="Contoh pencarian" items={['denpasar sel', 'seminyak kuta', '80361', 'kota bogor', 'johan pahwalan']} onPick={setQ} />
          <ol className="results" aria-live="polite" data-testid="cari">
            {hasil?.value?.map((r) => (
              <li key={r.wilayah.kode}>
                <code>{r.wilayah.kode}</code>
                <span>{r.label}{r.alias && <em> dulu {r.alias}</em>}</span>
                <small>{r.wilayah.level}</small>
              </li>
            ))}
            {hasil?.value?.length === 0 && q.trim() && <li className="empty">Tidak ditemukan.</li>}
            {hasil?.error && <li className="empty">{hasil.error}</li>}
          </ol>
        </div>
        <div>
          <label className="field">
            <span>client.migrate(</span>
            <input value={lama} onChange={(e) => setLama(e.target.value)} spellCheck={false} aria-label="Kode lama" />
            <span>)</span>
          </label>
          <Chips label="Contoh kode lama" items={['72.01.09.2012', '11.01.10', '72.06.07.2021', '51.03.01.1001']} onPick={setLama} />
          <div className="migrasi" aria-live="polite" data-testid="migrasi">
            {mig?.error && <p className="empty">{mig.error}</p>}
            {mig?.value && (
              <>
                <p className={`status s-${mig.value.status}`}>{STATUS[mig.value.status]}</p>
                <dl>
                  {mig.value.namaLama && <><dt>Nama lama</dt><dd>{mig.value.namaLama}</dd></>}
                  {mig.value.kode && <><dt>Kode sekarang</dt><dd><code>{mig.value.kode}</code></dd></>}
                  {mig.value.alamat && (
                    <><dt>Alamat</dt><dd>{[mig.value.alamat.desa, mig.value.alamat.kecamatan, mig.value.alamat.kabupaten, mig.value.alamat.provinsi]
                      .filter(Boolean).map((w) => w!.nama).join(', ')}</dd></>
                  )}
                </dl>
              </>
            )}
          </div>
          <p className="note">776 ganti nama, 90 pindah kode, 1.160 dihapus antara edisi 2022 dan 2025.</p>
        </div>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- alamat

const CONTOH_ALAMAT = [
  'jl mawar no 3 rt 2 rw 4 maguwoharjo depok sleman',
  'KEL. GEGERKALONG KEC. SUKASARI KOTA BANDUNG 40153',
  'jl. sudirman no 5 kec denpasar barat 80119',
  'bandung',
];

function UraiAlamat() {
  const [text, setText] = useState(CONTOH_ALAMAT[0]);
  // The parser loads the national index (~1 MB gzip) once, so only when the visitor reaches for it.
  const [parser, setParser] = useState<Parser | { error: string } | 'loading'>();
  const load = () => { if (!parser) { setParser('loading'); createParser({ baseUrl: BASE }).then(setParser, (e: Error) => setParser({ error: e.message })); } };
  const ready = parser && typeof parser === 'object' && 'parse' in parser ? parser : undefined;
  const r: ParseResult | undefined = ready && text.trim() ? ready.parse(text) : undefined;
  const rows: [string, ParseResult['provinsi']][] = r ? [['Provinsi', r.provinsi], ['Kabupaten/kota', r.kabkota], ['Kecamatan', r.kecamatan], ['Kelurahan/desa', r.kelurahan]] : [];

  return (
    <Section id="alamat" pkg="@nusawilayah/alamat" title="Urai alamat bebas" intro={<>
      Alamat yang diketik orang, termasuk singkatan, salah ketik, dan huruf kapital semua, jadi provinsi sampai kelurahan dengan kode Kemendagri,
      plus kode pos, jalan dan RT/RW. Berjalan offline di browser atau Node. Akurasi diukur pada 1.007 alamat publik.
    </>}>
      <div className="demo two">
        <div>
          <label htmlFor="alamat-in" className="label">Alamat</label>
          <textarea id="alamat-in" rows={3} value={text} onFocus={load} onChange={(e) => { load(); setText(e.target.value); }} className="alamat-input" />
          <Chips label="Contoh alamat" items={CONTOH_ALAMAT} onPick={(s) => { load(); setText(s); }} />
          {!parser && <button type="button" className="primary" onClick={load}>Urai</button>}
          <p className="note">
            Punya ratusan alamat di spreadsheet? <a href={`${BASE}alamat.html`}>Unggah CSV di halaman Urai Alamat</a>, koreksi yang meragukan, unduh hasilnya.
          </p>
        </div>
        <div className="parse" aria-live="polite" data-testid="urai">
          {parser === 'loading' && <p className="loading">Memuat data wilayah…</p>}
          {parser && typeof parser === 'object' && 'error' in parser && <p role="alert">{parser.error}</p>}
          {r && (
            <>
              <table>
                <tbody>
                  {rows.map(([l, m]) => (
                    <tr key={l}><th scope="row">{l}</th><td>{m ? m.name : '—'}</td><td><code>{m?.code ?? ''}</code></td></tr>
                  ))}
                  <tr><th scope="row">Kode pos</th><td colSpan={2}>{r.postalCode ?? '—'}</td></tr>
                  <tr><th scope="row">Jalan</th><td colSpan={2}>{[r.street, r.number && `No. ${r.number}`, r.rt && `RT ${r.rt}`, r.rw && `RW ${r.rw}`].filter(Boolean).join(', ') || '—'}</td></tr>
                </tbody>
              </table>
              <p className={r.confidence >= 0.8 ? 'yakin' : 'tinjau'}>
                Keyakinan {Math.round(r.confidence * 100)}%{r.alternatives.length > 0 && `, ${r.alternatives.length} kemungkinan lain`}
              </p>
              <h3>format()</h3>
              <pre tabIndex={0}>{format(r) || '—'}</pre>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- peta

function Peta() {
  const [prov, setProv] = useState<{ kode: string; nama: string }>();
  const [pilih, setPilih] = useState<{ kode: string; nama: string }>();
  const [warnai, setWarnai] = useState(true);
  // Choropleth from the region data itself: kabupaten/kota per provinsi, or kecamatan per kabupaten/kota.
  const [jumlah, setJumlah] = useState<Record<string, number>>();
  useEffect(() => {
    let live = true;
    setJumlah(undefined);
    (prov ? client.children(prov.kode) : client.provinsi())
      .then((list) => Promise.all(list.map(async (w) => [w.kode, (await client.children(w.kode)).length] as const)))
      .then((pairs) => live && setJumlah(Object.fromEntries(pairs)), () => {});
    return () => { live = false; };
  }, [prov]);

  const snippet = prov
    ? `<PetaIndonesia level="kabupaten" provinsi="${prov.kode}"${warnai ? ' data={jumlahKecamatan}' : ''} onSelect={setWilayah} />`
    : `<PetaIndonesia${warnai ? ' data={jumlahKabupaten}' : ''} onSelect={(p) => buka(p.kode)} />`;

  return (
    <Section id="peta" pkg="@nusawilayah/map-react" title="Peta yang bisa diklik" intro={<>
      Peta SVG provinsi, kabupaten/kota, dan kecamatan dengan kode yang sama dengan picker. Klik atau Enter untuk memilih, beri warna dari data
      Anda. Butuh gambar saja? <a href={`${BASE}unduh.html`}>Unduh peta sebagai SVG, PNG atau GeoJSON</a>.
    </>}>
      <div className="demo">
        <div className="map-bar">
          <nav aria-label="Posisi peta" className="crumbs">
            <button type="button" onClick={() => { setProv(undefined); setPilih(undefined); }} aria-current={prov ? undefined : 'location'}>Indonesia</button>
            {prov && <><span aria-hidden="true">/</span><span aria-current="location">{prov.nama}</span></>}
          </nav>
          <label className="inline">
            <input type="checkbox" checked={warnai} onChange={(e) => setWarnai(e.target.checked)} />
            Warnai: jumlah {prov ? 'kecamatan per kabupaten/kota' : 'kabupaten/kota per provinsi'}
          </label>
        </div>
        <div className="map-wrap">
          <PetaIndonesia
            key={prov?.kode ?? 'id'}
            level={prov ? 'kabupaten' : 'provinsi'}
            provinsi={prov?.kode}
            data={warnai ? jumlah : undefined}
            value={pilih?.kode}
            onSelect={(r) => (prov ? setPilih(r) : (setProv(r), setPilih(undefined)))}
          />
        </div>
        <p className="map-out" aria-live="polite">
          {pilih ? <><code>{pilih.kode}</code> {pilih.nama}{jumlah?.[pilih.kode] !== undefined && `, ${jumlah[pilih.kode]} kecamatan`}</>
            : prov ? 'Klik kabupaten/kota.' : 'Klik provinsi untuk melihat kabupaten/kotanya.'}
        </p>
        <pre tabIndex={0}>{snippet}</pre>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- data

function Data() {
  const [path, setPath] = useState('kabupaten/51.json');
  const res = useLive(path, (p) => fetch(`${BASE}${p}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))));

  return (
    <Section id="data" pkg="@nusawilayah/data" title="Data mentah untuk bahasa apa pun" intro={<>
      Laravel, Django, Flutter, Go, Java, atau langsung di database: ambil JSON per wilayah dari CDN, unduh SQLite, atau impor CSV ke MySQL dan
      PostgreSQL. Setiap rilis dicek jumlah, kode unik, induk dan kode pos sebelum terbit.
    </>}>
      <div className="demo two">
        <div>
          <label className="field">
            <span>GET /</span>
            <select value={path} onChange={(e) => setPath(e.target.value)} aria-label="Berkas">
              <option value="provinsi.json">provinsi.json</option>
              <option value="kabupaten/51.json">kabupaten/51.json (Bali)</option>
              <option value="kecamatan/51.03.json">kecamatan/51.03.json (Badung)</option>
              <option value="desa/51.03.01.json">desa/51.03.01.json (Kuta)</option>
            </select>
          </label>
          <pre tabIndex={0} className="json" data-testid="json">
            {res?.error ?? (res?.value ? JSON.stringify(res.value).replace(/\],\[/g, '],\n[') : '…')}
          </pre>
          <p className="note">Baris: <code>[kode, nama]</code>, tingkat desa <code>[kode, nama, kodePos]</code>. <a href={doc('docs/SPEC.md')}>Spesifikasi lengkap</a>.</p>
        </div>
        <ul className="downloads">
          <li>
            <strong>JSON lewat CDN</strong>
            <code className="url">{CDN}/dist/{path}</code>
          </li>
          <li>
            <strong>SQLite</strong>
            <span>Satu berkas, semua tingkat dan kode pos.</span>
            <a href={`${CDN}/export/nusawilayah.sqlite`}>nusawilayah.sqlite</a>
          </li>
          <li>
            <strong>CSV</strong>
            <span>Untuk MySQL, PostgreSQL, Excel.</span>
            <span className="files">
              {['provinsi', 'kabupaten', 'kecamatan', 'desa', 'perubahan'].map((f) => <a key={f} href={`${CDN}/export/csv/${f}.csv`}>{f}.csv</a>)}
            </span>
          </li>
          <li>
            <strong>Self-host</strong>
            <Copy text="npx nusawilayah copy public/wilayah" />
          </li>
        </ul>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- page

const GUIDES = [
  { title: 'React', text: 'Props, form biasa, React Hook Form, Formik, UI kit sendiri, styling.', href: `${REPO}#quick-start-react` },
  { title: 'Framework lain', text: 'Core headless: data, cari, state bertingkat. Contoh Vue.', href: `${REPO}#without-react-nusawilayahcore` },
  { title: 'SQLite dan CSV', text: 'PHP/Laravel, Flutter, Python, MySQL, PostgreSQL.', href: `${REPO}#other-languages-json-sqlite-csv` },
  { title: 'Migrasi alamat tersimpan', text: 'migrate() memetakan kode dari Kepmendagri sebelumnya.', href: `${REPO}#migrating-saved-addresses` },
  { title: 'Next.js', text: 'Provinsi dirender di server, App Router.', href: `${REPO}#nextjs-app-router-server-rendered-provinsi` },
  { title: 'Spesifikasi data', text: 'Struktur berkas, skema, aturan kode, versi.', href: doc('docs/SPEC.md') },
];

export function App() {
  return (
    <>
      <SiteNav page="home" />
      <Hero />
      <main>
        <Paket />
        <Playground />
        <Cari />
        <UraiAlamat />
        <Peta />
        <Data />
        <section aria-labelledby="panduan" className="pkg">
          <div className="pkg-head"><h2 id="panduan">Panduan</h2></div>
          <ul className="guides">
            {GUIDES.map((g) => (
              <li key={g.title}>
                <a href={g.href}><strong>{g.title}</strong><span>{g.text}</span></a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer>
        <p>
          MIT. Data © cahya dsn (MIT); kode dan nama wilayah dari Kepmendagri No. 300.2.2-2430 Tahun 2025. Kode pos best-effort. Batas peta:
          BPS (2020) via HDX, CC BY 3.0 IGO, ilustrasi dan bukan batas hukum.
        </p>
        <p><a href={REPO}>GitHub</a> · <a href="https://www.npmjs.com/org/nusawilayah">npm</a> · <a href={doc('CONTRIBUTING.md')}>Berkontribusi</a></p>
      </footer>
    </>
  );
}
