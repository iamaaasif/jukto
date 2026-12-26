# Security

Fonts and texts often come from users. Jukto treats both as untrusted.

- Fonts are opened by HarfBuzz inside WebAssembly, where a bug cannot reach
  the memory of your program.
- Damaged fonts end in an error with a code, not in a crash. This is tested
  with thousands of damaged files.
- `@jukto/core` makes no network requests, except to load its own WebAssembly
  files in browsers, and it does not use `eval`.
- [The server](./server) is closed to other machines unless you set a token,
  and does not answer web pages.

## Limits you can set

<!-- snippet: browser -->

```js
const jukto = await createJukto({
  limits: {
    maxFontBytes: 5_000_000,
    maxTextLength: 20_000,
  },
});
```

Jukto does not limit how many pages or how much text one document gets. If
users decide that, set a limit in your program.

## Errors

Every error Jukto throws on purpose is a `JuktoError` with a `code`. The codes
stay the same between releases.

<!-- snippet: core -->

```js
import { JuktoError } from '@jukto/core';

try {
  jukto.registerFont('Upload', new Uint8Array(100));
} catch (error) {
  if (error instanceof JuktoError && error.code === 'FONT_INVALID') {
    console.log('Please choose a .ttf or .otf file.');
  } else {
    throw error;
  }
}
```

## PHP

With FFI, fonts are opened by the system's HarfBuzz inside the PHP process,
without a sandbox. If users can upload fonts, use the server, and keep
HarfBuzz up to date either way.

As with every use of dompdf, escape what users type before you put it into
HTML.

## Reporting a problem

Please report security problems privately. See
[SECURITY.md](https://github.com/iamaaasif/jukto/blob/main/SECURITY.md).
