# Security

## Reporting a problem

Please report security problems privately, through **Security → Report a
vulnerability** on this repository's GitHub page. Do not open a public issue.

You will get an answer within a week. Once a fix is released, the report is
published with credit to you, unless you prefer otherwise.

## Supported versions

Until 1.0, only the newest release gets fixes. From 1.0 on, the newest minor
release of the current major version does.

## What Jukto protects against

Text and fonts are treated as untrusted input:

- Fonts are parsed by HarfBuzz inside WebAssembly, which cannot reach anything
  outside its own memory, and by small readers that check every offset.
- Damaged fonts and impossible options end in a `JuktoError` (a
  `JuktoException` in PHP), not in a crash or an endless loop. This is tested
  with thousands of damaged fonts and random texts.
- `@jukto/core` never opens files or network connections by itself and never
  uses `eval`. In browsers it fetches its own WebAssembly files, or the address you give as `wasm`.
- `@jukto/server` listens on `127.0.0.1` only, unless told otherwise, and
  refuses to listen anywhere else without a token. It limits the size of
  requests and answers, what all of them hold in memory together, and the
  number of fonts. If it is open to others without a token, it also limits the
  rate of requests. Fonts stay in memory only, and requests that come from web
  pages are refused.
- A font that turns one character into a great many glyphs is refused.

In PHP's FFI mode fonts are parsed by the system's HarfBuzz library, in the PHP
process, without a sandbox. Use server mode when the fonts come from people you
do not trust, and keep HarfBuzz up to date.

Not covered: how much text or how many pages one document may have. Limit that
in your application when users decide it.
