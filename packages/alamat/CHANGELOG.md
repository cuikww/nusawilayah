# @nusawilayah/alamat

## 0.2.0

### Minor Changes

- 65cf42f: More accurate on real addresses (public set of 1,007 school addresses: kecamatan 98.0% → 98.6%, confidently wrong 0.2% → 0.1%):
  - Names match regardless of spacing ("Bagan Sinembah" finds Bagansinembah, "Gunung Putri" finds Gunungputri).
  - A reading that ignores an explicitly labeled name ("Kec. X") or names a second kecamatan of the same kabupaten scores lower, so contradictory addresses get confidence below 0.9 instead of a confident answer.

### Patch Changes

- 48370cf: Desa/kelurahan accuracy is now measured on public data: 266 Jakarta school addresses, one per kelurahan (99.2%).

## 0.1.0

### Minor Changes

- 4e481d2: Addresses that name the previous kecamatan of a desa moved by Kepmendagri 2025 are read correctly, with a `REGION_MOVED` warning.
- 778eabc: New package: parse free-text Indonesian addresses into provinsi, kabupaten/kota, kecamatan and desa/kelurahan with Kemendagri codes, a confidence score and alternatives, offline.
