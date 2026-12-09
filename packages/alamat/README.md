# @nusawilayah/alamat

Parse free-text Indonesian addresses into provinsi, kabupaten/kota, kecamatan and desa/kelurahan, with Kemendagri codes (Kepmendagri No. 300.2.2-2430 Tahun 2025), a confidence score and alternatives when the text is ambiguous. Runs offline and deterministically in Node, browsers, Bun, Deno and edge runtimes. No dependencies, about 5 KB gzipped.

**Try it without code:** [Urai Alamat](https://cuikww.github.io/nusawilayah/alamat.html): paste addresses or upload a CSV, correct results in the picker, download a CSV.

```sh
npm install @nusawilayah/alamat
```

```ts
import { createParser, format } from '@nusawilayah/alamat'

const parser = await createParser()            // loads region data once; parse() is then synchronous

const r = parser.parse('jl. sudirman no 5 kec denpasar barat 80119')
r.kecamatan   // { code: '51.71.03', name: 'Denpasar Barat', matchedText: 'denpasar barat', method: 'exact', score: 1 }
r.kabkota     // { code: '51.71', name: 'Kota Denpasar', method: 'inferred', ... }
r.kelurahan   // null: 80119 covers four kelurahan, so none is guessed
r.street      // 'Jalan Sudirman'
r.number      // '5'
r.confidence  // 0.9
format(r)     // 'Jalan Sudirman No. 5, Denpasar Barat, Kota Denpasar, Bali 80119'

parser.parseMany(addresses)                     // batch
parser.parse('depok', { hint: { provinsi: '34' } }) // favor a provinsi, e.g. the shop's
```

## What you get back

| Field | |
| --- | --- |
| `provinsi`, `kabkota`, `kecamatan`, `kelurahan` | `{ code, name, matchedText, method, score }` or `null`. `method` is `exact`, `alias` (former name), `fuzzy` (typo) or `inferred` (from a lower level or the postal code) |
| `postalCode`, `street`, `number`, `rt`, `rw`, `block` | Strings or `null`. RT/RW are padded to 3 digits |
| `detail` | Leftover text: landmarks, housing estates |
| `phone` | A phone number in the text, kept out of the address |
| `confidence` | 0 to 1 |
| `alternatives` | Up to 3 other readings, best first |
| `warnings` | `AMBIGUOUS_REGION`, `POSTAL_CODE_MISMATCH`, `REGION_MOVED` (the text names the kecamatan a desa belonged to before Kepmendagri 2025) |

A field that is not found is `null`; nothing is guessed. Low-confidence results are still returned: whether to accept them or send them to review is up to your app. As a starting point, review anything below `0.9`.

## How it works

1. Phone, RT/RW, house number, block and postal code are cut out with patterns.
2. The rest is normalized and abbreviations are expanded (`Jl`, `Kec`, `Kab`, `Bar.`, `Jaksel`, `Jogja`, ...; see [`src/kamus.json`](src/kamus.json), contributions welcome).
3. Region names (current and former) are looked up exactly. Spacing is ignored (`Bagan Sinembah` finds Bagansinembah) and typos are matched fuzzily, but kecamatan and desa only inside the kabupaten and kecamatan already found, never across all 83,762 villages.
4. Each candidate region is scored by how much of its hierarchy the text supports, plus the postal code. Text that a reading leaves unexplained counts against it: a name labeled "kec."/"desa"/"kab." that it does not use, or a second kecamatan of the same kabupaten. A village name with nothing above it counts for little, because the same names recur across Indonesia; `"Bandung"` alone is flagged ambiguous between Kota and Kabupaten.

## Fill a picker from a pasted address

Let the buyer paste an address, then show the result in [`<WilayahPicker>`](https://www.npmjs.com/package/@nusawilayah/react) so they can fix it:

```tsx
const r = parser.parse(pasted)
const kode = (r.kelurahan ?? r.kecamatan ?? r.kabkota ?? r.provinsi)?.code

<WilayahPicker key={kode} defaultValue={kode} onChange={save} />
{r.confidence < 0.9 && <p>Periksa lagi wilayahnya.</p>}
```

## Data source and offline use

By default the data comes from jsDelivr (`@nusawilayah/data`). For Node without network, or a self-hosted copy:

```ts
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const dist = new URL('dist/', pathToFileURL(createRequire(import.meta.url).resolve('@nusawilayah/data/package.json')))
const parser = await createParser({ fetcher: async (p) => JSON.parse(await readFile(new URL(p, dist), 'utf8')) })

createParser({ baseUrl: '/wilayah' })    // a copy of node_modules/@nusawilayah/data/dist on your server
createParser({ provinces: ['51'] })      // only Bali: ~100 KB gzip (national index ~59 KB, 2025 changes ~27 KB, Bali's desa and postal codes)
```

## Accuracy

<!-- bench:start -->
| Metric | [Public schools, Indonesia](bench/sekolah.json) | [Public schools, Jakarta](bench/jakarta.json) | [Hand-written](bench/cases.json) | v0.3 target |
| --- | --- | --- | --- | --- |
| Addresses | 1007 | 266 | 44 | 1,000 |
| kabupaten/kota | 100% | 100% | 100% | ≥ 97% |
| kecamatan | 98.6% | 100% | 100% | ≥ 92% |
| desa/kelurahan | not labeled | 99.2% | 100% | ≥ 80% |
| confidently wrong (confidence ≥ 0.9 but wrong) | 0.1% | 0% | 0% | ≤ 1% |
<!-- bench:end -->

CI fails below the PRD's v0.3 targets or when any metric drops more than 1 point below [`bench/baseline.json`](bench/baseline.json). After an intended change, run `pnpm bench:update` to rewrite the baseline and this table.

**Public school addresses** ([`bench/sekolah.json`](bench/sekolah.json)): 1,007 schools from Dapodik, in every provinsi, with more for Jawa, Bali and Sumatra. Each input is the school's real street address plus its kecamatan and kabupaten/kota, rewritten in rotating styles (neat, lowercase without commas, reversed order, without level words, a typo, with the school name and a landmark, all caps). Labels are Dapodik's kecamatan and kabupaten/kota names matched to Kemendagri codes by exact name, independently of the parser. Dapodik has no desa/kelurahan, so that level is not labeled here. Rebuild it with `pnpm bench:sekolah <sekolah_indonesia.json>`. Source: [wahyusmktel/API-Sekolah-Indonesia](https://github.com/wahyusmktel/API-Sekolah-Indonesia) (MIT, © 2026 wahyusmktel), from Dapodik.

Most misses on this set are addresses that contradict their label: kecamatan split since Dapodik recorded them (the village named in the address is now in the new kecamatan), or an address that names two kecamatan. The parser gives those results confidence below 0.9. The one confident miss names "kecamatan Tompaso Barat" while Dapodik lists Tompaso; the parser follows the text.

**Public schools, Jakarta** ([`bench/jakarta.json`](bench/jakarta.json)): one school per kelurahan from DKI Jakarta's "Database Sekolah" (2024), covering 266 of Jakarta's 267 kelurahan, with kelurahan labels. Same method: the real street address, region names matched by exact name, rotating styles, one of them without the kecamatan (inferred from the kelurahan). School names are left out. Rebuild it with `pnpm bench:jakarta <database-sekolah.csv>`. Source: [Satu Data Jakarta, via data.go.id](https://data.go.id/dataset/dataset/database-sekolah); the portal states no licence. Jakarta's kelurahan names are distinctive, so desa/kelurahan accuracy elsewhere in Indonesia, where village names repeat, is likely lower.

**Hand-written** ([`bench/cases.json`](bench/cases.json)): 44 synthetic addresses over real region names, written alongside the parser, so its numbers are optimistic.

Failing addresses are welcome: [open an issue](https://github.com/cuikww/nusawilayah/issues/new?template=alamat-gagal.yml), or add the input and the correct codes to `bench/cases.json` in a PR.

Tested in Node (unit tests, 90% coverage enforced), Bun and Deno (`pnpm test:runtimes`, in CI) and a real browser (the demo page). The code uses no Node APIs, which a test checks; it has not been run in Cloudflare Workers or Vercel Edge.

Not in scope: geocoding, checking that an address exists or is deliverable, anything below desa/kelurahan, addresses outside Indonesia.

## License and attribution

MIT. Region data © cahya dsn (MIT), codes and names from Kepmendagri No. 300.2.2-2430 Tahun 2025, through [`@nusawilayah/data`](https://www.npmjs.com/package/@nusawilayah/data).
