# @jukto/pdf-lib

Bangla and other complex scripts in documents made with pdf-lib, drawn and
copied correctly.

```sh
npm install pdf-lib @jukto/core @jukto/pdf-lib
```

```js
import { readFile, writeFile } from 'node:fs/promises';
import { createJukto } from '@jukto/core';
import { attach } from '@jukto/pdf-lib';
import { PDFDocument } from 'pdf-lib';

const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));

const pdf = await PDFDocument.create();
const text = attach(pdf, jukto);
text.drawText(pdf.addPage(), 'ক্ষুদ্র উদ্যোক্তার চালান', { x: 50, y: 750, size: 24, font: 'Bangla' });
await writeFile('invoice.pdf', await text.save());
```

[Guide](https://iamaaasif.github.io/jukto/guide/pdf-lib) · [API](https://iamaaasif.github.io/jukto/api/@jukto/pdf-lib) · MIT
