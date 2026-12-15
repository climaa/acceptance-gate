# google-g@2x.png, google-g@4x.png

The Google «G» the `GoogleSignInButton` tiles on `01-atoms.pen` are filled from. A tile
drawing, not the component's asset: the atom inlines its own SVG cut, with its own
PROVENANCE, when it is written.

## Source

- Page: https://developers.google.com/identity/branding-guidelines ("Last updated
  2026-07-07 UTC", read 15 Dec 2026)
- Bundle: https://developers.google.com/static/identity/images/signin-assets.zip, sha256
  `ba884069e12093b06bcfd776915081254a7c95094b80d50be2c5dc6bac1c1da1`

| Committed file    | Path inside the ZIP                                                                                    | Source sha256                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `google-g@4x.png` | `Android + Web/PNG @4x/Neutral/Theme=Neutral, Show text=No, Shape=Square, Platform=Android+Web@4x.png` | `b03f752dce9e8d9127b220a1b90575bec8e2f349fa7e7699b94a5079271b3132` |
| `google-g@2x.png` | `Android + Web/PNG @2x/Neutral/Theme=Neutral, Show text=No, Shape=Square, Platform=Android+Web@2x.png` | `b36022ededb158585bb5ea72cab144ccc5a6371a632a800b5bca771f9c31ef39` |

## Transformation

The 20×20 «G» box of the 40×40 icon button, at (10, 10), cut at the file's own scale and
nothing else: `ffmpeg -i <source> -vf crop=80:80:40:40` (@4x) and `crop=40:40:20:20`
(@2x). The Neutral file is cut because the button is drawn in Google's Neutral theme
in both of the repository's themes; its pixels outside the «G» are the Neutral fill,
#F2F2F2, the same as the tile's.

| Committed file    | Bytes | sha256                                                             |
| ----------------- | ----- | ------------------------------------------------------------------ |
| `google-g@4x.png` | 5969  | `4f1b091688e50c1968f0c073a77a51b66cde3088731627919647b1c8696ac85c` |
| `google-g@2x.png` | 2347  | `f9b833a396407df16ddceb1c7bce6910e43a6e6d71cf627070e0cd6b6915bd95` |

Verify: `shasum -a 256 designs/assets/google-g@*.png`.

## Licence

The «G» is a Google brand feature, shown here only as the mark of a Sign in with Google
button. It is not covered by this repository's MIT licence. The branding guidelines:
"Use of Google brands in ways not expressly covered by this document is not allowed
without prior written consent from Google (see the Guidelines for Third Party Use of
Google Brand Features …)".
