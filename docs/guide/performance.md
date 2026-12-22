# Speed and size

Measured on a laptop with Node 24 and Noto Sans Bengali:

| Work                             | Time    |
| -------------------------------- | ------- |
| Open a font                      | 0.06 ms |
| Shape one word                   | 0.01 ms |
| Lay out a paragraph of 300 words | 2.5 ms  |
| The same paragraph a second time | 1.1 ms  |
| Complete invoice with pdf-lib    | 4.7 ms  |

`pnpm bench` in the repository measures them on your machine.

## What a browser downloads

| File                   | Compressed      | When                    |
| ---------------------- | --------------- | ----------------------- |
| `@jukto/core`          | 39 KB           | With your code          |
| An adapter             | 2 to 4 KB       | With your code          |
| `harfbuzz.wasm`        | 181 KB          | `createJukto()`         |
| `harfbuzz-subset.wasm` | 277 KB          | First finished document |
| Your font              | 100 KB and more | When you load it        |

Load all of it when somebody asks for a PDF, not with the page:

<!-- snippet: browser -->

```js
let ready;
async function printer() {
  ready ??= (async () => {
    const [{ createJukto }, { applyJukto }, { jsPDF }] = await Promise.all([
      import('@jukto/core'),
      import('@jukto/jspdf'),
      import('jspdf'),
    ]);
    const jukto = await createJukto();
    const font = await fetch('/fonts/NotoSansBengali-Regular.ttf');
    jukto.registerFont('Bangla', await font.arrayBuffer());
    await applyJukto(jsPDF, jukto);
    return jsPDF;
  })();
  return ready;
}

const JsPDF = await printer();
new JsPDF().addJuktoFont('Bangla').setFont('Bangla').text('রসিদ', 20, 30);
```

## Smaller files

Only the glyphs in use are embedded, so a one-page Bangla invoice is about
20 KB. `subset: false` embeds whole fonts and saves the second download:

<!-- snippet: pdf-lib -->

```js
const whole = attach(await PDFDocument.create(), jukto, { subset: false });
```

## Servers

- Create one Jukto instance for the whole process. It is safe to use from
  requests that run at the same time.
- It remembers 2048 shaped pieces of text. For programs that repeat few texts,
  `createJukto({ cacheSize: 0 })` turns that off.
- Call `jukto.dispose()` when you no longer need an instance, for example at
  the end of a test. JavaScript can then free its memory.
