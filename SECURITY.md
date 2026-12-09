# Security policy

## Supported versions

Security fixes are released for the latest version of each package: `@nusawilayah/core`, `react`, `data`, `alamat`, `geo`, `geo-data` and `map-react`. Update to the latest version to receive them.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: [Security → Report a vulnerability](https://github.com/cuikww/nusawilayah/security/advisories/new). Do not open a public issue.

Include what is affected (package and version), how to reproduce it, and the impact you expect. You should get a first answer within 7 days. Once a fix is released, the advisory is published with credit to you, unless you prefer not to be named.

## What is in scope

- Code in the published packages, for example a crafted input that makes the address parser or the search hang, or HTML injection through region names in the React components.
- The integrity of published packages and data. Releases are published only from GitHub Actions through npm Trusted Publishing, with provenance; no npm token exists. A package version without provenance, other than the first versions listed in [docs/DECISIONS.md](docs/DECISIONS.md), is a reason to report.
- The docs site and its demo pages.

Wrong region names, codes or postal codes are data errors, not vulnerabilities: please open a normal issue for them.

## Privacy

The address parser and the search run entirely on the user's device and send nothing anywhere. Data files are loaded from jsDelivr by default, or from your own server. A finding that any package sends user input over the network is in scope.
