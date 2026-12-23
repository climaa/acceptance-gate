# `google-g.svg` — provenance

The Google «G» that `GoogleSignInButton` draws. `googleG.ts` holds the same bytes as a
string, and `GoogleMark` inlines that string; the tests hold the string and this file
equal.

## Source

- Page: https://developers.google.com/identity/branding-guidelines ("Last updated
  2026-07-07 UTC", read 15 Dec 2026). It offers "pre-approved Sign in with Google
  buttons provided in PNG and SVG formats for all platforms" and says: "If you need to
  create your own custom size Google logo, start with any of the logo sizes included in
  the download bundle."
- Bundle: https://developers.google.com/static/identity/images/signin-assets.zip

| Field          | Value                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------- |
| Bundle sha256  | `ba884069e12093b06bcfd776915081254a7c95094b80d50be2c5dc6bac1c1da1`                          |
| Path in bundle | `Android + Web/SVG/Light/Theme=Light, Show text=No, Shape=Square, Platform=Android+Web.svg` |
| Source bytes   | 10 791                                                                                      |
| Source sha256  | `6587b180203a99da15c0a041018e15c94ffd9556c4b9855bdc69806081a93791`                          |
| Committed file | `google-g.svg` (10 461 bytes)                                                               |
| File sha256    | `a6b7524174e5143f771c3ad2923e24a19aa86e7a5823dd1be0e1494fea05b6a4`                          |

## Transformation

The bundle has no bare «G»: it exists only inside a button. The source is the 40×40 icon
button, whose «G» sits in a 20×20 box at (10, 10). The cut keeps that box and nothing
else:

- line 1, `<svg width="40" height="40" viewBox="0 0 40 40" …>`, becomes
  `<svg width="20" height="20" viewBox="10 10 20 20" …>`;
- lines 2 and 3, the button's fill and its stroke, are removed;
- every other byte is unchanged, so the «G»'s size and colours are the bundle's.

The Light file is cut, but the «G» group is identical across Light, Neutral and Dark; the
button draws Google's Neutral fill around it in CSS.

Verify:

```bash
curl -sSLO https://developers.google.com/static/identity/images/signin-assets.zip
shasum -a 256 signin-assets.zip
unzip -p signin-assets.zip "Android + Web/SVG/Light/Theme=Light, Show text=No, Shape=Square, Platform=Android+Web.svg" > source.svg
{ echo '<svg width="20" height="20" viewBox="10 10 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">'; sed -n '4,$p' source.svg; } \
  | cmp - packages/ui-extend/src/atoms/GoogleSignInButton/google-g.svg
```

## Licence

The «G» is a Google brand feature, used here only as the mark of a Sign in with Google
button. It is **not** covered by this repository's MIT licence, and the bundle carries
no licence of its own. The branding guidelines: "Use of Google brands in ways not
expressly covered by this document is not allowed without prior written consent from
Google (see the Guidelines for Third Party Use of Google Brand Features …)". Google's
brand guidance adds: "Don't use the Google logo or any of our brand elements in any way
that implies affiliation, endorsement, or sponsorship where such a relationship does not
exist."

## The label's face

The guidelines set the label in "Google Sans Medium | 14/20". It is self-hosted like
every other face: `../../fonts/google-sans-latin-500-normal.woff2` (23 264 bytes, sha256
`d3b4783117b6edbed5844c88de043af44045bb6c9975e1c53d0da82f27fe9640`), copied out of the
exact-pinned `@fontsource/google-sans` 5.3.5 devDependency, under the SIL Open Font
License 1.1 (`../../fonts/OFL-GoogleSans.txt`).
