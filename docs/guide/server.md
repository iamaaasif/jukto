# The server

`@jukto/server` shapes text over HTTP. It is for PHP hosts without FFI and for
programs in other languages. The PHP package talks to it by itself.

```sh
npx @jukto/server
```

It listens on `http://127.0.0.1:8787`, for programs on the same machine only.

## From other machines

Set a token, and send it with every request:

```sh
JUKTO_HOST=0.0.0.0 JUKTO_TOKEN="$(openssl rand -hex 32)" npx @jukto/server
```

The server refuses to start on other addresses without one. It speaks plain
HTTP, so put it behind a proxy with TLS if requests cross a network you do not
control.

## Docker

Build the image from the repository, after `pnpm build`:

```sh
docker build -f packages/server/Dockerfile -t jukto-server .
docker run -p 127.0.0.1:8787:8787 -e JUKTO_TOKEN=change-me jukto-server
```

## Settings

| Variable                     | Default     | Meaning                                      |
| ---------------------------- | ----------- | -------------------------------------------- |
| `JUKTO_HOST`                 | `127.0.0.1` | Address to listen on                         |
| `JUKTO_PORT`                 | `8787`      | Port; 0 picks a free one                     |
| `JUKTO_TOKEN`                |             | Clients send it as `Authorization: Bearer …` |
| `JUKTO_ALLOW_WITHOUT_TOKEN`  |             | `1` allows other machines without a token    |
| `JUKTO_MAX_FONTS`            | `32`        | Fonts to keep; the least used one goes first |
| `JUKTO_MAX_FONT_BYTES`       | 30 MB       | Largest font                                 |
| `JUKTO_MAX_TOTAL_FONT_BYTES` | 256 MB      | Memory for all fonts                         |
| `JUKTO_REQUESTS_PER_MINUTE`  | `0`         | For each client address; 0 means no limit    |

## The protocol

Fonts are uploaded once. The server keeps them in memory and answers with an
id, which depends on the contents only.

<!-- snippet: server -->

```js
const server = 'http://127.0.0.1:8787';
const post = async (path, type, body) => {
  const response = await fetch(`${server}${path}`, { method: 'POST', headers: { 'Content-Type': type }, body });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error.message);
  return answer;
};

const file = await readFile('NotoSansBengali-Regular.ttf');
const { font } = await post('/v1/fonts', 'application/octet-stream', file);

const texts = [{ text: 'ক্ষুদ্র', fonts: [font] }];
const { results } = await post('/v1/shape', 'application/json', JSON.stringify({ texts }));
console.log(results[0].runs[0].glyphs);
```

| Request           | Body                                           | Answer                                                       |
| ----------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| `POST /v1/fonts`  | A font file                                    | `font`, its name here, and the number of `faces`             |
| `POST /v1/shape`  | `texts`: up to 1000, 100,000 characters in all | `results`: the `runs` of each text, and `missing` characters |
| `POST /v1/subset` | `font` and `glyphs`, a list of numbers         | A font file with only these glyphs                           |
| `GET /healthz`    |                                                | `{"status":"ok"}`                                            |

Each text has `text` and `fonts`, and can have `language`, `direction` and
`features`. The second face of a `.ttc` file is `"<font>#1"`. A glyph is a list:
its number, the offset of its character in the text, its width, and how far it
moves right and up. Lengths are in units of the font, so a size is not needed.

Errors come as `{"error": {"code": "…", "message": "…"}}`. After
`FONT_UNKNOWN`, upload the font again: the server was restarted or needed the
room.
