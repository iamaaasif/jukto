# Fonts

Jukto opens TrueType and OpenType files: `.ttf`, `.otf` and `.ttc`. It does not
open WOFF or WOFF2, which PDF cannot contain. Get the original file instead of
the one your website uses.

## Bangla fonts

These are free under the SIL Open Font License, which allows embedding in
documents. The tests of Jukto use all of them.

| Font               | Style                         | Latin letters |
| ------------------ | ----------------------------- | ------------- |
| Noto Sans Bengali  | Plain, for forms and invoices | No            |
| Noto Serif Bengali | For long texts                | No            |
| Tiro Bangla        | Traditional book type         | Yes           |
| Hind Siliguri      | Modern, five weights          | Yes           |
| Baloo Da 2         | Round, for headings           | Yes           |

All of them are on Google Fonts. Download the family there; the files that
Google serves to web pages are WOFF2 and split into parts.

## Characters a font does not have

A character that is in no font shows as an empty box, and Jukto prints a
warning. Register a second font for the rest:

<!-- snippet: core -->

```js
jukto.registerFont('Latin', await readFile('NotoSans-Regular.ttf'), { fallback: true });
```

Jukto chooses a font for whole syllables, never for half of one.

## Variable fonts

A variable font is drawn in its default style, usually regular. For bold text
use a file with a fixed weight, from the `static` folder of the download.

## Bold and italic

There is no fake bold or slanted text. Use a file for each style.

## Permission to embed

A font can say, in a field called `fsType`, that it must not be embedded. Jukto
then refuses it with `FONT_EMBEDDING_RESTRICTED`, because the PDF would break
the licence. If the font does not allow subsetting, the whole file is
embedded. The field is only a hint: the licence itself decides.

## Font collections

A `.ttc` file has several fonts. Choose one by its number:

<!-- snippet: no-ttc -->

```js
jukto.registerFont('Sangam', await readFile('BanglaSangam.ttc'), { index: 1 });
```
