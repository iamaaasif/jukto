# @jukto/core

Shapes Bangla and other complex scripts with HarfBuzz and writes them as PDF
operators and fonts, for any PDF library.

Most people want an adapter instead:
[`@jukto/pdf-lib`](https://www.npmjs.com/package/@jukto/pdf-lib),
[`@jukto/jspdf`](https://www.npmjs.com/package/@jukto/jspdf) or
[`@jukto/pdfkit`](https://www.npmjs.com/package/@jukto/pdfkit). They need this
package too.

```js
import { readFile } from 'node:fs/promises';
import { createJukto } from '@jukto/core';

const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));
const { width } = jukto.measure('ক্ষুদ্র উদ্যোক্তা', { font: 'Bangla', size: 12 });
```

[Guide](https://iamaaasif.github.io/jukto/guide/core) · [API](https://iamaaasif.github.io/jukto/api/@jukto/core) · MIT
