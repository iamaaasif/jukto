import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { type AddressInfo, connect } from 'node:net';
import { createJukto, type Jukto } from '@jukto/core';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { loadCorpus, loadExpected } from '../../../tests/support/corpus.ts';
import { fontBytes } from '../../../tests/support/fonts.ts';
import { multiplying, patchTable, toCollection } from '../../core/test/sfnt-tools.ts';
import { createJuktoServer, type JuktoServer, optionsFromEnv, type ServerOptions } from '../src/index.ts';

const BN = fontBytes('Noto Sans Bengali');
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
let running: JuktoServer | undefined;
let base = '';
const start = async (options: ServerOptions = {}): Promise<void> => {
  running = await createJuktoServer({ port: 0, log: () => {}, ...options });
  base = `http://127.0.0.1:${(await running.listen()).port}`;
};
afterEach(async () => {
  await running?.close();
  running = undefined;
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, {
    method: 'POST',
    headers: {
      'content-type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json',
      ...headers,
    },
    body: body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
  });
const upload = async (bytes: Uint8Array): Promise<string> =>
  ((await (await post('/v1/fonts', bytes)).json()) as { font: string }).font;
const failure = async (response: Response) => {
  const { error } = (await response.json()) as { error: { code: string; message: string } };
  return [response.status, error.code];
};

let jukto: Jukto;
beforeAll(async () => {
  jukto = await createJukto();
});
afterAll(() => jukto.dispose());

describe('fonts', () => {
  test('are stored under their SHA-256', async () => {
    await start();
    const response = await post('/v1/fonts', BN);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ font: sha(BN), faces: 1 });
    expect(await upload(BN)).toBe(sha(BN));
  });

  test('are dropped, least recently used first, when there are too many', async () => {
    await start({ maxFonts: 2 });
    const [a, b] = [await upload(BN), await upload(fontBytes('Hind Siliguri'))];
    expect((await post('/v1/shape', { texts: [{ text: 'ক', fonts: [a] }] })).status).toBe(200);
    const c = await upload(fontBytes('Noto Sans Thai'));
    const known = async (font: string) => (await post('/v1/shape', { texts: [{ text: 'x', fonts: [font] }] })).status;
    expect([await known(a), await known(b), await known(c)]).toEqual([200, 404, 200]);
  });

  test('are dropped when they need too much memory together', async () => {
    await start({ maxTotalFontBytes: BN.length + 1000 });
    const a = await upload(BN);
    await upload(fontBytes('Hind Siliguri'));
    expect(await failure(await post('/v1/subset', { font: a, glyphs: [1] }))).toEqual([404, 'FONT_UNKNOWN']);
  });

  test('count once for every open face of a collection', async () => {
    const collection = toCollection([fontBytes('Noto Sans Thai'), BN, fontBytes('Noto Sans Tamil')]);
    await start({ maxTotalFontBytes: 2 * collection.length + BN.length / 2 });
    const [other, font] = [await upload(BN), await upload(collection)];
    const status = async (id: string) => (await post('/v1/shape', { texts: [{ text: 'x', fonts: [id] }] })).status;
    // The second face pushes the other font out, the third one the first face.
    expect(await status(`${font}#1`)).toBe(200);
    expect(await status(other)).toBe(404);
    expect(await status(`${font}#2`)).toBe(200);
    expect(await status(font)).toBe(200);
  });

  test('that are damaged, too large or not embeddable are refused', async () => {
    await start({ maxFontBytes: BN.length });
    expect(await failure(await post('/v1/fonts', new Uint8Array(100)))).toEqual([422, 'FONT_INVALID']);
    const restricted = patchTable(BN, 'OS/2', (v) => v.setUint16(8, 2));
    expect(await failure(await post('/v1/fonts', restricted))).toEqual([422, 'FONT_EMBEDDING_RESTRICTED']);
    expect(await failure(await post('/v1/fonts', new Uint8Array(BN.length + 1)))).toEqual([413, 'BODY_TOO_LARGE']);
  });
});

describe('POST /v1/shape', () => {
  test('gives the same glyph runs as core for the corpus', async () => {
    await start();
    const ids = new Map<string, string>();
    const lines = loadCorpus()
      .filter((c) => !c.maxWidth && !c.letterSpacing)
      .flatMap((c) => loadExpected(c.id).lines.map((expected) => ({ c, expected })));
    expect(lines.length).toBeGreaterThan(50);
    for (const name of new Set(lines.flatMap(({ c }) => c.font))) ids.set(name, await upload(fontBytes(name)));
    const texts = lines.map(({ c, expected }) => ({
      text: expected.text,
      fonts: c.font.map((name) => ids.get(name)),
      language: c.language,
      features: c.features,
    }));
    const { results } = (await (await post('/v1/shape', { texts })).json()) as {
      results: { runs: unknown[]; missing: number[] }[];
    };
    lines.forEach(({ c, expected }, i) => {
      expect(results[i]?.missing, c.id).toEqual([]);
      expect(results[i]?.runs, c.id).toEqual(expected.runs.map((run) => ({ ...run, font: ids.get(run.font) })));
    });
  });

  test('takes faces of a collection', async () => {
    await start();
    const thai = fontBytes('Noto Sans Thai');
    const response = await post('/v1/fonts', toCollection([thai, BN]));
    const { font, faces } = (await response.json()) as { font: string; faces: number };
    expect(faces).toBe(2);
    const shaped = await post('/v1/shape', { texts: [{ text: 'ক', fonts: [`${font}#1`] }] });
    expect(await shaped.json()).toMatchObject({
      results: [{ missing: [], runs: [{ font: `${font}#1`, script: 'Beng' }] }],
    });
    expect(await failure(await post('/v1/shape', { texts: [{ text: 'ক', fonts: [`${font}#2`] }] }))).toEqual([
      422,
      'FONT_INVALID',
    ]);
  });

  test.each([
    [{}, 'BAD_REQUEST'],
    [[], 'BAD_REQUEST'],
    [{ texts: [] }, 'BAD_REQUEST'],
    [{ texts: ['ক'] }, 'BAD_REQUEST'],
    [{ texts: [{ text: 1, fonts: ['x'] }] }, 'BAD_REQUEST'],
    [{ texts: [{ text: 'ক', fonts: [] }] }, 'BAD_REQUEST'],
    [{ texts: [{ text: 'ক', fonts: ['../etc/passwd'] }] }, 'BAD_REQUEST'],
    [{ texts: [{ text: 'ক', fonts: Array(17).fill('a'.repeat(64)) }] }, 'BAD_REQUEST'],
    [{ texts: Array(1001).fill({ text: 'ক', fonts: ['a'.repeat(64)] }) }, 'BAD_REQUEST'],
    [{ texts: [{ text: 'ক'.repeat(100_001), fonts: ['a'.repeat(64)] }] }, 'BAD_REQUEST'],
  ])('refuses %#', async (body, code) => {
    await start();
    expect(await failure(await post('/v1/shape', body))).toEqual([400, code]);
  });

  test('stops before an answer gets too large, whatever the font does', async () => {
    await start();
    const latin = fontBytes('Noto Sans');
    const plain = await upload(latin);
    const [[glyph]] = (
      (await (await post('/v1/shape', { texts: [{ text: 'a', fonts: [plain] }] })).json()) as {
        results: { runs: { glyphs: [number][] }[] }[];
      }
    ).results[0]!.runs[0]!.glyphs as [[number]];
    const ask = async (font: string, texts: number, length: number) => {
      const response = await post('/v1/shape', {
        texts: Array.from({ length: texts }, () => ({ text: 'a'.repeat(length), fonts: [font] })),
      });
      return response.ok ? 200 : failure(response);
    };
    expect(await ask(await upload(multiplying(latin, glyph, 128, 3)), 1, 1)).toEqual([422, 'FONT_INVALID']);
    const eight = await upload(multiplying(latin, glyph, 8));
    expect(await ask(eight, 10, 1000)).toBe(200);
    expect(await ask(eight, 100, 1000)).toEqual([413, 'ANSWER_TOO_LARGE']);
    expect(await ask(plain, 100, 1000)).toBe(200);
  });

  test('refuses options core does not take', async () => {
    await start();
    const font = await upload(BN);
    for (const extra of [
      { direction: 'up' },
      { language: 5 },
      { features: { 'too long': true } },
      { features: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`a${100 + i}`, true])) },
    ]) {
      const [status] = await failure(await post('/v1/shape', { texts: [{ text: 'ক', fonts: [font], ...extra }] }));
      expect(status, JSON.stringify(extra).slice(0, 40)).toBe(400);
    }
  });
});

describe('POST /v1/subset', () => {
  test('gives a font file with the glyphs', async () => {
    await start();
    const font = await upload(BN);
    const response = await post('/v1/subset', { font, glyphs: [40, 41] });
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    jukto.registerFont('bn', BN);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(await jukto.subsetFont('bn', [40, 41]));
    expect(await failure(await post('/v1/subset', { font, glyphs: [-1] }))).toEqual([400, 'BAD_OPTION']);
    expect(await failure(await post('/v1/subset', { font, glyphs: 'all' }))).toEqual([400, 'BAD_REQUEST']);
  });
});

describe('the server', () => {
  test('reports its health without a token', async () => {
    await start({ token: 'secret' });
    const response = await fetch(`${base}/healthz`);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  test('asks for the token everywhere else', async () => {
    await start({ token: 'secret' });
    expect(await failure(await post('/v1/shape', {}))).toEqual([401, 'UNAUTHORIZED']);
    expect(await failure(await post('/v1/shape', {}, { authorization: 'Bearer secret2' }))).toEqual([
      401,
      'UNAUTHORIZED',
    ]);
    expect(await failure(await post('/v1/shape', {}, { authorization: 'Bearer secret' }))).toEqual([
      400,
      'BAD_REQUEST',
    ]);
  });

  test('refuses browsers, unknown paths, methods and content types', async () => {
    await start();
    expect(await failure(await post('/v1/shape', {}, { origin: 'http://evil.example' }))).toEqual([403, 'FORBIDDEN']);
    expect(await failure(await post('/v1/nothing', {}))).toEqual([404, 'NOT_FOUND']);
    const get = await fetch(`${base}/v1/shape`);
    expect(get.headers.get('allow')).toBe('POST');
    expect(await failure(get)).toEqual([405, 'METHOD_NOT_ALLOWED']);
    expect(await failure(await post('/v1/shape', {}, { 'content-type': 'text/plain' }))).toEqual([
      415,
      'BAD_CONTENT_TYPE',
    ]);
    const broken = await fetch(`${base}/v1/shape`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    expect(await failure(broken)).toEqual([400, 'BAD_REQUEST']);
  });

  test('stops reading a body without a length once it is too large', async () => {
    await start({ maxFontBytes: 1000 });
    const { port } = new URL(base);
    const socket = connect(Number(port), '127.0.0.1');
    socket.on('error', () => {});
    socket.write('POST /v1/fonts HTTP/1.1\r\nHost: x\r\nContent-Type: font/ttf\r\nTransfer-Encoding: chunked\r\n\r\n');
    socket.write(`800\r\n${'a'.repeat(0x800)}\r\n`);
    const [answer] = (await once(socket, 'data')) as [Buffer];
    expect(answer.toString()).toMatch(/^HTTP\/1\.1 413 /);
    await once(socket, 'close');
  });

  test('limits requests per address', async () => {
    await start({ requestsPerMinute: 3 });
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await post('/v1/shape', {})).status);
    expect(statuses).toEqual([400, 400, 400, 429]);
    const limited = await post('/v1/shape', {});
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await failure(limited)).toEqual([429, 'TOO_MANY_REQUESTS']);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });

  test('has no such limit by default, except for a service that is open to others', async () => {
    const many = async () => {
      const statuses = new Set<number>();
      for (let i = 0; i < 6100; i += 50) {
        const answers = await Promise.all(Array.from({ length: 50 }, () => fetch(`${base}/v1/nothing`)));
        for (const answer of answers) {
          statuses.add(answer.status);
          await answer.arrayBuffer();
        }
      }
      return [...statuses];
    };
    await start();
    expect(await many()).toEqual([404]);
    await running?.close();
    await start({ host: '0.0.0.0', allowWithoutToken: true });
    expect(await many()).toEqual([404, 429]);
  }, 60_000);

  test('limits what all unfinished requests hold together', async () => {
    await start();
    const { port } = new URL(base);
    const part = Buffer.alloc(29 * 1024 * 1024);
    const sockets = Array.from({ length: 6 }, () => connect(Number(port), '127.0.0.1'));
    let refused = 0;
    for (const socket of sockets) {
      socket.on('error', () => {});
      socket.on('data', (answer: Buffer) => {
        if (/^HTTP\/1\.1 503 /.test(answer.toString())) refused++;
      });
      socket.write(
        `POST /v1/fonts HTTP/1.1\r\nHost: x\r\nContent-Type: font/ttf\r\nContent-Length: ${part.length + 1}\r\n\r\n`,
      );
      socket.write(part);
    }
    await expect.poll(() => refused, { timeout: 10_000 }).toBeGreaterThan(0);
    for (const socket of sockets) socket.destroy();
    // The room is free again.
    await expect.poll(async () => (await post('/v1/fonts', BN)).status, { timeout: 5000 }).toBe(200);
  });

  test('takes only tokens that fit into a header', async () => {
    for (const token of ['pässword', 'two words', 'line\n']) {
      await expect(createJuktoServer({ token, port: 0 })).rejects.toThrow(/token/);
    }
  });

  test('does not listen beyond this machine without a token, unless told to', async () => {
    await expect(createJuktoServer({ host: '0.0.0.0', port: 0 })).rejects.toThrow(/token/);
    await expect(createJuktoServer({ host: '::', port: 0 })).rejects.toThrow(/token/);
    for (const options of [{ token: 'secret' }, { allowWithoutToken: true }]) {
      const open = await createJuktoServer({ host: '0.0.0.0', port: 0, log: () => {}, ...options });
      expect(((await open.listen()) as AddressInfo).port).toBeGreaterThan(0);
      await open.close();
    }
  });

  test('reads its options from the environment', () => {
    expect(optionsFromEnv({})).toEqual({});
    expect(
      optionsFromEnv({
        JUKTO_HOST: '0.0.0.0',
        JUKTO_PORT: '9000',
        JUKTO_TOKEN: 'secret',
        JUKTO_ALLOW_WITHOUT_TOKEN: '1',
        JUKTO_MAX_FONTS: '5',
        JUKTO_MAX_FONT_BYTES: '1000',
        JUKTO_MAX_TOTAL_FONT_BYTES: '2000',
        JUKTO_REQUESTS_PER_MINUTE: '60',
      }),
    ).toEqual({
      host: '0.0.0.0',
      port: 9000,
      token: 'secret',
      allowWithoutToken: true,
      maxFonts: 5,
      maxFontBytes: 1000,
      maxTotalFontBytes: 2000,
      requestsPerMinute: 60,
    });
    expect(() => optionsFromEnv({ JUKTO_PORT: 'http' })).toThrow(/JUKTO_PORT/);
    expect(() => optionsFromEnv({ JUKTO_TOKEN: '' })).toThrow(/JUKTO_TOKEN/);
  });

  test('runs as a program and stops when asked', async () => {
    const child = spawn(
      process.execPath,
      [
        '--import',
        new URL('../../../tools/alias.mjs', import.meta.url).href,
        new URL('../src/cli.ts', import.meta.url).pathname,
      ],
      { env: { ...process.env, JUKTO_PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'] },
    );
    const [line] = (await once(child.stdout, 'data')) as [Buffer];
    const url = /http:\/\/127\.0\.0\.1:\d+/.exec(line.toString())?.[0];
    expect(await (await fetch(`${url}/healthz`)).json()).toEqual({ status: 'ok' });
    child.kill('SIGTERM');
    expect(await once(child, 'exit')).toEqual([0, null]);
  });
});
