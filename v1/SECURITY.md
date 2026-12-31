# Security

## Reporting a problem

Please report security problems by email to tableau@cicciari.com, not in a public issue. Include what you found, the version (shown at the bottom of the Format window), and steps to reproduce it if you can. You'll get a reply as soon as possible, and a fix goes out as a new version listed in [CHANGELOG.md](CHANGELOG.md).

## What the extension does

- It runs only in the viewer's browser and loads only its own files, from the place it is hosted. Worksheet data never leaves the browser. See [PRIVACY.md](PRIVACY.md).
- Pages use no inline scripts, so they work under a strict Content Security Policy (`script-src 'self'`).
- Settings saved in a workbook are checked when it opens, and names in the data are only ever shown as text.

## Supported versions

Only the latest version is supported. The hosted copy on GitHub Pages is always the latest; self-hosted copies should be updated to it.
