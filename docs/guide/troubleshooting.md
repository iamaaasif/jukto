# Troubleshooting

## Letters are still loose

The text was drawn by the PDF library and not by Jukto. Check that

- pdf-lib: you call `text.drawText(page, …)` and not `page.drawText(…)`;
- jsPDF: `applyJukto()` ran before `new jsPDF()`, the font was added with
  `addJuktoFont()`, and `setFont()` uses the same name;
- dompdf: the backend is `JuktoCanvas::class`, and the `font-family` in your
  CSS is a name from `Jukto::configure()`.

## Empty boxes

The font does not have the character. Many Bangla fonts have no Latin letters,
and some have no ৳. Jukto prints a warning that names the character. Add
[a second font](./fonts#characters-a-font-does-not-have).

## A dotted circle ◌ in the text

The text has a sign without a letter to put it on, for example ি at the start
of a word. That is how shaping engines show a typing mistake. It also happens
when text in the Bijoy encoding is taken for Unicode, or when old code reorders
letters before drawing them.

## `FONT_UNSUPPORTED`: a WOFF file

PDF cannot contain WOFF. Use the [`.ttf` or `.otf` file](./fonts).

## `WASM_LOAD`

The browser or bundler did not find `harfbuzz.wasm`. Open the network tab: if
the answer is an HTML page, the file is not where the bundler thinks it is. See
[bundlers](./runtimes#bundlers). If the console talks about
Content Security Policy, see
[there](./runtimes#content-security-policy).

## Whole fonts are embedded

Jukto prints this warning when jsPDF had to finish a document before the
second WebAssembly file was loaded. Wait for `applyJukto()`:

<!-- snippet: jspdf -->

```js
await applyJukto(jsPDF, jukto);
```

## Text copies with odd spaces or order

Try another reader first. Readers guess spaces and lines from positions, and
some guess badly. Known cases are in
[known limits](./support#known-limits). If yours is not there, please
[report it](https://github.com/iamaaasif/jukto/issues) with the text, the font and
the name of the reader.

## Uneven spaces with `html()` in jsPDF

Add `text-rendering: geometricPrecision` to the element. See
[jsPDF](./jspdf#html).

## PHP: FFI is not available

`php -i | grep ffi.enable` shows the setting for the command line. Web
requests can have another `php.ini`; look at `phpinfo()` there. The value has to
be `true` (or `On`), not `preload`. If the message says that a library was not
found, install `libharfbuzz0b` and `libharfbuzz-subset0`, or give their paths
as `library` and `subsetLibrary` in `Jukto::configure()`.

If you cannot change this, use [the server](./server).

## PHP: the server does not answer

Check it from the machine that runs PHP:

```sh
curl http://127.0.0.1:8787/healthz
```

In Docker, `127.0.0.1` is the container itself. Use the name of the server's
container, and set a token.
