# From jsPDF's addFont

You may have a font as a base64 string or a generated `.js` file, and Bangla
that comes out with loose letters. Keep your drawing code and change how the
font gets in.

Before:

<!-- snippet: addfont -->

```js
const doc = new jsPDF();
doc.addFileToVFS('NotoSansBengali.ttf', base64Font);
doc.addFont('NotoSansBengali.ttf', 'Bangla', 'normal');
doc.setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তা', 20, 30);
```

After:

<!-- snippet: addfont -->

```js
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';

const jukto = await createJukto();
jukto.registerFont('Bangla', await (await fetch('/fonts/NotoSansBengali-Regular.ttf')).arrayBuffer());
await applyJukto(jsPDF, jukto);

const doc = new jsPDF();
doc.addJuktoFont('Bangla');
doc.setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তা', 20, 30);
```

Load the font file itself instead of a base64 string: it is a third smaller,
and the browser caches it.

If all you have is base64, decode it:

<!-- snippet: addfont -->

```js
import { createJukto } from '@jukto/core';

const jukto = await createJukto();
jukto.registerFont(
  'Bangla',
  Uint8Array.from(atob(base64Font), (c) => c.charCodeAt(0)),
);
```

Remove workarounds that reorder letters or replace conjuncts before calling
`text()`. Jukto expects ordinary Unicode text, as people type it. Text in the
old Bijoy encoding has to be converted to Unicode first.
