# Contributing to nusawilayah

Thanks for helping. Issues and pull requests are welcome, in English or Bahasa Indonesia.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems go through [SECURITY.md](SECURITY.md), not public issues.

## Ways to help

- **Wrong region data** (a missing desa, a wrong postal code, an old name): open an issue with the kode and a source, such as the Kepmendagri page or a Pos Indonesia lookup. The data comes from upstream sources (see [docs/SPEC.md](docs/SPEC.md)), so fixes usually go there first.
- **An address that `@nusawilayah/alamat` parses wrong**: use the [address issue form](https://github.com/cuikww/nusawilayah/issues/new?template=alamat-gagal.yml). Replace names, house numbers and phone numbers; only the region names matter. Each confirmed case is added to `packages/alamat/bench/cases.json`.
- **Abbreviations and popular names** for the address parser ("Jaksel", "Kab.", "Bar."): add them to [`packages/alamat/src/kamus.json`](packages/alamat/src/kamus.json), with a case in `bench/cases.json` that needs them.
- **Ports to other languages**: follow [docs/SPEC.md](docs/SPEC.md) so they stay consistent with the JavaScript packages.
- **Bugs and features** in the packages: open an issue first for anything larger than a small fix, so we can agree on the approach. [docs/DECISIONS.md](docs/DECISIONS.md) explains why things are the way they are.

## Development

Requires Node 24+ and pnpm.

```sh
pnpm install
pnpm build        # all packages; the data pipeline fails if validation fails
pnpm test         # unit tests, including the address parser's accuracy gate
pnpm typecheck
pnpm size         # bundle budgets
```

The [README](README.md#development) lists the browser tests and what each folder holds.

## Pull requests

1. Keep a PR to one change, with tests for new behaviour.
2. Run `pnpm build && pnpm test && pnpm typecheck` (and `pnpm size` if a package's code changed).
3. If a published package changes, add a changeset: `pnpm changeset`. Releases happen when the "chore: version packages" PR is merged.
4. Changes to the address parser must keep its accuracy: CI fails if any metric drops more than 1 point below `packages/alamat/bench/baseline.json`. If a change is meant to move the numbers, run `pnpm --filter @nusawilayah/alamat bench:update` and explain the difference in the PR.
5. Never commit personal data. Test addresses must be public (schools, offices) or made up.

UI changes should keep the accessibility tests green (axe, keyboard); see [ACCESSIBILITY.md](ACCESSIBILITY.md).
