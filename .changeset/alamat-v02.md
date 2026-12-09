---
'@nusawilayah/alamat': minor
---

More accurate on real addresses (public set of 1,007 school addresses: kecamatan 98.0% → 98.6%, confidently wrong 0.2% → 0.1%):
- Names match regardless of spacing ("Bagan Sinembah" finds Bagansinembah, "Gunung Putri" finds Gunungputri).
- A reading that ignores an explicitly labeled name ("Kec. X") or names a second kecamatan of the same kabupaten scores lower, so contradictory addresses get confidence below 0.9 instead of a confident answer.
