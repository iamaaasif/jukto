# @jukto/jspdf

Makes jsPDF's own `text()` correct for Bangla and other complex scripts.

```sh
npm install jspdf @jukto/core @jukto/jspdf
```

```js
import { createJukto } from '@jukto/core';
import { applyJukto } from '@jukto/jspdf';
import { jsPDF } from 'jspdf';

const font = await fetch('/fonts/NotoSansBengali-Regular.ttf');
const jukto = await createJukto();
jukto.registerFont('Bangla', await font.arrayBuffer());
await applyJukto(jsPDF, jukto);

const doc = new jsPDF();
doc.addJuktoFont('Bangla').setFont('Bangla');
doc.text('ক্ষুদ্র উদ্যোক্তার চালান', 20, 30);
doc.save('invoice.pdf');
```

[Guide](https://iamaaasif.github.io/jukto/guide/jspdf) · [API](https://iamaaasif.github.io/jukto/api/@jukto/jspdf) · MIT
