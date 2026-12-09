// Runs the built package in other runtimes: `bun scripts/smoke.mjs`, `deno run --allow-read scripts/smoke.mjs`.
// Data is read from the local @nusawilayah/data build, not the network.
import { readFile } from 'node:fs/promises';
import { createParser, format } from '../dist/index.js';

const dist = new URL('../../data/dist/', import.meta.url);
const parser = await createParser({ provinces: ['51'], fetcher: async (p) => JSON.parse(await readFile(new URL(p, dist), 'utf8')) });
const line = format(parser.parse('jl. sudirman no 5 kec denpasar barat 80119'));
const want = 'Jalan Sudirman No. 5, Denpasar Barat, Kota Denpasar, Bali 80119';
if (line !== want) throw new Error(`smoke: got "${line}"`);
console.log('ok', line);
