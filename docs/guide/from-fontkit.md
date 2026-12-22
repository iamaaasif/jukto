# From @pdf-lib/fontkit

With `@pdf-lib/fontkit`, pdf-lib joins Bangla letters but ignores where the
font wants signs to go, and the text comes out wrong when it is copied. To
change over, embed no fonts with pdf-lib; register them with Jukto.

Before:

<!-- snippet: fontkit -->

```js
import fontkit from '@pdf-lib/fontkit';

pdf.registerFontkit(fontkit);
const bangla = await pdf.embedFont(fontBytes, { subset: true });
const width = bangla.widthOfTextAtSize('চালান', 24);
page.drawText('চালান', { x: 50, y: 700, size: 24, font: bangla });
const bytes = await pdf.save();
```

After:

<!-- snippet: fontkit -->

```js
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';

const jukto = await createJukto();
jukto.registerFont('Bangla', fontBytes);
const text = attach(pdf, jukto);
const { width } = text.measureText('চালান', { size: 24, font: 'Bangla' });
text.drawText(page, 'চালান', { x: 50, y: 700, size: 24, font: 'Bangla' });
const bytes = await text.save();
```

| pdf-lib                               | Jukto                                           |
| ------------------------------------- | ----------------------------------------------- |
| `pdf.embedFont(bytes)`                | `jukto.registerFont(name, bytes)`               |
| `page.drawText(value, options)`       | `text.drawText(page, value, options)`           |
| `font: PDFFont`                       | `font: name`, or a list of names                |
| `font.widthOfTextAtSize(value, size)` | `text.measureText(value, { font, size }).width` |
| `font.heightAtSize(size)`             | `ascent - descent` from `measureText()`         |
| `pdf.save()`                          | `text.save()`                                   |

Things that change:

- Text without `x` and `y` starts at the position of the page, as before, but
  the position does not move.
- `size` is always needed. There is no default font.
- Only the glyphs in use are embedded, without an option.

Shapes, images, forms and text in other fonts stay as they are. Both ways of
drawing text can be used in one document.
