# @jukto/pdfkit

Makes the text of PDFKit documents searchable and copyable in Bangla and other
complex scripts.

```sh
npm install pdfkit @jukto/core @jukto/pdfkit
```

```js
import { createWriteStream } from 'node:fs';
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/pdfkit';
import PDFDocument from 'pdfkit';

await applyJukto(PDFDocument, await createJukto());

const doc = new PDFDocument();
doc.pipe(createWriteStream('report.pdf'));
doc.font('NotoSansBengali-Regular.ttf').text('পরীক্ষার ফলাফল');
doc.end();
```

[Guide](https://iamaaasif.github.io/jukto/guide/pdfkit) · [API](https://iamaaasif.github.io/jukto/api/@jukto/pdfkit) · MIT
