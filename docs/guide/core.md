# Another library

`@jukto/core` knows nothing about any PDF library. You give it text, it returns
drawing operators and, at the end, the objects of the fonts. The adapters for
pdf-lib, jsPDF and PDFKit are built on the same functions.

```js
import { readFile } from 'node:fs/promises';
import { createJukto, serializePdfValue } from '@jukto/core';

const jukto = await createJukto();
jukto.registerFont('Bangla', await readFile('NotoSansBengali-Regular.ttf'));

const doc = jukto.createDocument();
const { operators, fonts, box } = doc.drawText('ক্ষুদ্র উদ্যোক্তা', 50, 700, {
  font: 'Bangla',
  size: 18,
  // The name of the font in the resources of your page.
  fontKey: () => 'J1',
});

// 1. Append `operators` to the content of the page.
// 2. Add every entry of `fonts` to its resources: `key` is the name,
//    `root` the id of the object it stands for.
// 3. When all text is drawn, write the font objects.
for (const { root, objects } of await doc.finalize()) {
  for (const { id, dict, stream } of objects) {
    const reference = (other) => `${other} 0 R`; // look up your object number
    console.log(id, id === root, serializePdfValue({ dict }, reference), stream?.length ?? 0);
  }
}
```

Colours, rotation and tagging are yours: wrap the operators as you like.

## Only shaping or layout

<!-- snippet: core -->

```js
const style = { font: 'Bangla', size: 12, language: 'bn' };
console.log(jukto.measure('মোট মূল্য', style).width);
for (const line of jukto.layout('দীর্ঘ একটি বাক্য যা ভেঙে যায়', { ...style, maxWidth: 80 }).lines) {
  console.log(line.text, line.width);
}
for (const run of jukto.shape('ক্ষ', style).runs) {
  console.log(run.script, run.glyphs.length);
}
```

The [API reference](/api/@jukto/core) explains every option.
