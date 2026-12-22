/**
 * An HTTP server that shapes text and subsets fonts for other languages, such as PHP.
 *
 * @module @jukto/server
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createJukto, JuktoError, type JuktoErrorCode, type ShapeOptions } from '@jukto/core';

/** Options of {@link createJuktoServer}. */
export interface ServerOptions {
  /** Address to listen on. Default `127.0.0.1`: this machine only. */
  host?: string;
  /** Default 8787; 0 picks a free port. */
  port?: number;
  /** Clients must send it as `Authorization: Bearer <token>`. */
  token?: string;
  /** Accept other machines without a token, for networks that are private. */
  allowWithoutToken?: boolean;
  /** Largest font file, in bytes. Default 30 MB. */
  maxFontBytes?: number;
  /** How many fonts to keep. The least recently used one goes first. Default 32. */
  maxFonts?: number;
  /** How many bytes of fonts to keep; every open face of a collection counts. Default 256 MB. */
  maxTotalFontBytes?: number;
  /**
   * Per client address; 0 turns the limit off. Default: 6000 with
   * `allowWithoutToken`, else no limit, because clients are known then.
   */
  requestsPerMinute?: number;
  /** Receives one line per unexpected error; never any text or font data. Default `console.error`. */
  log?: (message: string) => void;
}

/** A server made by {@link createJuktoServer}. */
export interface JuktoServer {
  /** Starts to accept connections. */
  listen(): Promise<AddressInfo>;
  /** Finishes running requests, then frees everything. */
  close(): Promise<void>;
}

const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_TEXTS = 1000;
const MAX_TEXT_LENGTH = 100_000;
const MAX_FONTS_PER_TEXT = 16;
const MAX_FEATURES = 64;
/** Glyphs in one answer. Real fonts make fewer glyphs than there are characters. */
const MAX_GLYPHS = 4 * MAX_TEXT_LENGTH;
/** Bytes that all requests and answers under way may hold together. */
const MAX_HELD_BYTES = 128 * 1024 * 1024;
/** How long running requests get when the server stops. */
const CLOSE_TIMEOUT = 5000;
const FONT_ID = /^([0-9a-f]{64})(?:#(\d{1,3}))?$/;
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|::1)$/;

type ErrorCode =
  | JuktoErrorCode
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'BODY_TOO_LARGE'
  | 'BAD_CONTENT_TYPE'
  | 'ANSWER_TOO_LARGE'
  | 'TOO_MANY_REQUESTS'
  | 'BUSY'
  | 'INTERNAL';

/** An answer other than 200. */
class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly headers: Record<string, string>;
  constructor(status: number, code: ErrorCode, message: string, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}
const bad = (message: string): HttpError => new HttpError(400, 'BAD_REQUEST', message);

const STATUS: Partial<Record<JuktoErrorCode, number>> = {
  BAD_OPTION: 400,
  TEXT_TOO_LONG: 400,
  FONT_UNKNOWN: 404,
  FONT_TOO_LARGE: 413,
  FONT_INVALID: 422,
  FONT_UNSUPPORTED: 422,
  FONT_EMBEDDING_RESTRICTED: 422,
  SUBSET_FAILED: 422,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Counts bytes until their request is finished. */
type Hold = (request: IncomingMessage, bytes: number) => void;

async function readBody(request: IncomingMessage, limit: number, hold: Hold): Promise<Buffer> {
  // Closing the connection is the only way to stop a client that keeps sending.
  const tooLarge = () => new HttpError(413, 'BODY_TOO_LARGE', `The limit is ${limit} bytes`, { connection: 'close' });
  if (Number(request.headers['content-length'] ?? 0) > limit) throw tooLarge();
  const parts: Buffer[] = [];
  let length = 0;
  // Leaving the loop must not destroy the request: the answer still has to go out.
  for await (const part of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    length += part.length;
    if (length > limit) throw tooLarge();
    hold(request, part.length);
    parts.push(part);
  }
  return Buffer.concat(parts, length);
}

async function readJson(request: IncomingMessage, hold: Hold): Promise<Record<string, unknown>> {
  const body = await readBody(request, MAX_JSON_BYTES, hold);
  let value: unknown;
  try {
    value = JSON.parse(body.toString('utf8'));
  } catch {
    throw bad('The body is not JSON');
  }
  if (!isObject(value)) throw bad('The body must be a JSON object');
  return value;
}

/** Creates the HTTP service. Nothing is written to disk and no text is logged. */
export async function createJuktoServer(options: ServerOptions = {}): Promise<JuktoServer> {
  const {
    host = '127.0.0.1',
    port = 8787,
    token,
    maxFontBytes = 30 * 1024 * 1024,
    maxFonts = 32,
    maxTotalFontBytes = 256 * 1024 * 1024,
    requestsPerMinute = options.allowWithoutToken && !token ? 6000 : 0,
    log = console.error,
  } = options;
  if (!LOOPBACK.test(host) && !token && !options.allowWithoutToken) {
    throw new Error(
      `Refusing to listen on ${host} without a token, because every machine that can reach it could use it. ` +
        'Set a token, or allow it on purpose if the network is private.',
    );
  }
  if (token && !/^[\x21-\x7e]+$/.test(token)) {
    throw new Error('The token may only have the letters, digits and signs of ASCII, and no spaces');
  }
  const digest = (text: string): Buffer => createHash('sha256').update(text).digest();
  const expected = token ? digest(`Bearer ${token}`) : undefined;
  const jukto = await createJukto({ limits: { maxFontBytes }, onWarning: () => {} });
  await jukto.preload();

  const maxHeld = Math.max(MAX_HELD_BYTES, 2 * maxFontBytes);
  const held = new WeakMap<IncomingMessage, number>();
  let totalHeld = 0;
  const hold: Hold = (request, bytes) => {
    if (totalHeld + bytes > maxHeld) {
      throw new HttpError(503, 'BUSY', 'Too many requests at once', { 'retry-after': '1', connection: 'close' });
    }
    totalHeld += bytes;
    held.set(request, (held.get(request) ?? 0) + bytes);
  };
  const release = (request: IncomingMessage): void => {
    totalHeld -= held.get(request) ?? 0;
    held.delete(request);
  };

  /** Fonts by hash, the least recently used first. */
  const fonts = new Map<string, { bytes: Buffer; faces: Set<string> }>();
  const drop = (hash: string): void => {
    for (const face of fonts.get(hash)?.faces ?? []) jukto.removeFont(face);
    fonts.delete(hash);
  };
  /** Makes room; every open face is a copy of its file. Spares the face just used. */
  const makeRoom = (current: string, name: string): void => {
    const total = (): number => {
      let bytes = 0;
      for (const { bytes: file, faces } of fonts.values()) bytes += file.length * Math.max(1, faces.size);
      return bytes;
    };
    for (const hash of [...fonts.keys()]) {
      if (fonts.size <= maxFonts && total() <= maxTotalFontBytes) return;
      if (hash !== current) drop(hash);
    }
    const { faces } = fonts.get(current) as { faces: Set<string> };
    for (const face of faces) {
      if (total() <= maxTotalFontBytes) return;
      if (face === name) continue;
      jukto.removeFont(face);
      faces.delete(face);
    }
  };
  /** Opens a face and returns its name in core. */
  const open = (id: unknown): string => {
    const [, hash, index = '0'] = (typeof id === 'string' && FONT_ID.exec(id)) || [];
    if (!hash) throw bad('A font is named by its SHA-256, for example "9f86d0…", or "9f86d0…#1" for the second face');
    const entry = fonts.get(hash);
    if (!entry) throw new HttpError(404, 'FONT_UNKNOWN', `Font ${hash} is not loaded; send it to /v1/fonts first`);
    fonts.delete(hash);
    fonts.set(hash, entry);
    const name = id as string;
    if (!entry.faces.has(name)) {
      jukto.registerFont(name, entry.bytes, { index: Number(index) });
      entry.faces.add(name);
      makeRoom(hash, name);
    }
    return name;
  };

  const addFont = async (request: IncomingMessage): Promise<object> => {
    const bytes = await readBody(request, maxFontBytes, hold);
    const font = createHash('sha256').update(bytes).digest('hex');
    if (!fonts.has(font)) {
      fonts.set(font, { bytes, faces: new Set() });
      try {
        open(font);
      } catch (error) {
        drop(font);
        throw error;
      }
    }
    const isCollection = bytes.subarray(0, 4).toString('latin1') === 'ttcf';
    return { font, faces: isCollection ? bytes.readUInt32BE(8) : 1 };
  };

  const shape = async (request: IncomingMessage): Promise<object> => {
    const { texts } = await readJson(request, hold);
    if (!Array.isArray(texts) || texts.length === 0 || texts.length > MAX_TEXTS) {
      throw bad(`"texts" must be a list of 1 to ${MAX_TEXTS} items`);
    }
    let length = 0;
    for (const item of texts) {
      if (!isObject(item) || typeof item.text !== 'string') throw bad('Every item needs a "text"');
      length += item.text.length;
      if (!Array.isArray(item.fonts) || item.fonts.length === 0 || item.fonts.length > MAX_FONTS_PER_TEXT) {
        throw bad(`"fonts" must be a list of 1 to ${MAX_FONTS_PER_TEXT} fonts`);
      }
      if (
        item.features !== undefined &&
        (!isObject(item.features) || Object.keys(item.features).length > MAX_FEATURES)
      ) {
        throw bad(`"features" must be an object with at most ${MAX_FEATURES} tags`);
      }
      if (item.language !== undefined && typeof item.language !== 'string') throw bad('"language" must be a string');
    }
    if (length > MAX_TEXT_LENGTH) throw bad(`All texts together may have ${MAX_TEXT_LENGTH} characters`);
    let glyphs = 0;
    return {
      results: (texts as Record<string, unknown>[]).map(({ text, fonts: ids, language, direction, features }) => {
        const settings = { font: (ids as unknown[]).map(open), size: 1, language, direction, features };
        const given = Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
        const line = jukto.shape(text as string, given as unknown as ShapeOptions);
        for (const run of line.runs) glyphs += run.glyphs.length;
        if (glyphs > MAX_GLYPHS) {
          throw new HttpError(413, 'ANSWER_TOO_LARGE', `The answer would have more than ${MAX_GLYPHS} glyphs`);
        }
        return {
          missing: line.missing,
          runs: line.runs.map((run) => ({
            font: run.font.name,
            start: run.start,
            end: run.end,
            script: run.script,
            rtl: run.rtl,
            glyphs: run.glyphs.map((g) => [g.gid, g.cluster, g.xAdvance, g.xOffset, g.yOffset]),
          })),
        };
      }),
    };
  };

  const subset = async (request: IncomingMessage): Promise<Uint8Array> => {
    const { font, glyphs } = await readJson(request, hold);
    if (!Array.isArray(glyphs) || glyphs.length > 65535) throw bad('"glyphs" must be a list of glyph IDs');
    return jukto.subsetFont(open(font), glyphs);
  };

  const counts = new Map<string, number>();
  let windowStart = Date.now();
  const limit = (address: string): void => {
    if (requestsPerMinute === 0) return;
    const now = Date.now();
    if (now - windowStart >= 60_000) {
      windowStart = now;
      counts.clear();
    }
    const count = (counts.get(address) ?? 0) + 1;
    counts.set(address, count);
    if (count <= requestsPerMinute) return;
    const wait = Math.ceil((windowStart + 60_000 - now) / 1000);
    throw new HttpError(429, 'TOO_MANY_REQUESTS', `The limit is ${requestsPerMinute} requests per minute`, {
      'retry-after': `${Math.max(1, wait)}`,
    });
  };

  const ROUTES: Record<string, { type: RegExp; run: (request: IncomingMessage) => Promise<object> }> = {
    '/v1/fonts': { type: /^(application\/octet-stream|font\/[\w-]+)$/, run: addFont },
    '/v1/shape': { type: /^application\/json$/, run: shape },
    '/v1/subset': { type: /^application\/json$/, run: subset },
  };

  const answer = async (request: IncomingMessage): Promise<object> => {
    const path = (request.url ?? '').split('?')[0] as string;
    if (path === '/healthz' && (request.method === 'GET' || request.method === 'HEAD')) return { status: 'ok' };
    limit(request.socket.remoteAddress ?? '');
    // Programs do not send this header; a web page that tries to reach a
    // service on its visitor's machine does.
    if (request.headers.origin !== undefined)
      throw new HttpError(403, 'FORBIDDEN', 'Web pages cannot use this service');
    if (expected && !timingSafeEqual(expected, digest(request.headers.authorization ?? ''))) {
      throw new HttpError(401, 'UNAUTHORIZED', 'The bearer token is missing or wrong', {
        'www-authenticate': 'Bearer',
      });
    }
    const route = Object.hasOwn(ROUTES, path) ? ROUTES[path] : undefined;
    if (!route) throw new HttpError(404, 'NOT_FOUND', 'There is nothing at this address');
    if (request.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use POST', { allow: 'POST' });
    const type = (request.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    if (!route.type.test(type)) throw new HttpError(415, 'BAD_CONTENT_TYPE', `This address does not take "${type}"`);
    return route.run(request);
  };

  const send = (response: ServerResponse, status: number, body: object, headers: Record<string, string> = {}): void => {
    const binary = body instanceof Uint8Array;
    const data = binary ? body : Buffer.from(JSON.stringify(body));
    // An answer counts until the client has taken it.
    const { req } = response;
    held.set(req, (held.get(req) ?? 0) + data.length);
    totalHeld += data.length;
    response.writeHead(status, {
      'content-type': binary ? 'application/octet-stream' : 'application/json; charset=utf-8',
      'content-length': data.length,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    });
    response.end(response.req.method === 'HEAD' ? undefined : data);
  };

  const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, (request, response) => {
    // Also when the client goes away.
    response.once('close', () => release(request));
    answer(request).then(
      (body) => send(response, 200, body),
      (error: unknown) => {
        if (request.destroyed && !request.complete) return;
        const known =
          error instanceof JuktoError
            ? new HttpError(STATUS[error.code] ?? 500, error.code, error.message)
            : error instanceof HttpError
              ? error
              : new HttpError(500, 'INTERNAL', 'Something went wrong');
        if (known.status === 500) log(`[jukto] ${error instanceof Error ? error.stack : error}`);
        send(response, known.status, { error: { code: known.code, message: known.message } }, known.headers);
      },
    );
  });
  server.maxConnections = 256;

  return {
    listen: () =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve(server.address() as AddressInfo);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        const deadline = setTimeout(() => server.closeAllConnections(), CLOSE_TIMEOUT);
        server.close(() => {
          clearTimeout(deadline);
          jukto.dispose();
          resolve();
        });
        server.closeIdleConnections();
      }),
  };
}

/** Reads `JUKTO_HOST`, `JUKTO_PORT`, `JUKTO_TOKEN` and so on. */
export function optionsFromEnv(env: Record<string, string | undefined>): ServerOptions {
  const number = (name: string): number | undefined => {
    const value = env[name];
    if (value === undefined) return undefined;
    if (!/^\d+$/.test(value)) throw new Error(`${name} must be a whole number, got "${value}"`);
    return Number(value);
  };
  // An empty token is a mistake in a deployment, not a wish for no token.
  if (env.JUKTO_TOKEN === '') throw new Error('JUKTO_TOKEN is set but empty');
  const options: ServerOptions = {
    host: env.JUKTO_HOST,
    port: number('JUKTO_PORT'),
    token: env.JUKTO_TOKEN,
    allowWithoutToken: env.JUKTO_ALLOW_WITHOUT_TOKEN === '1' || undefined,
    maxFonts: number('JUKTO_MAX_FONTS'),
    maxFontBytes: number('JUKTO_MAX_FONT_BYTES'),
    maxTotalFontBytes: number('JUKTO_MAX_TOTAL_FONT_BYTES'),
    requestsPerMinute: number('JUKTO_REQUESTS_PER_MINUTE'),
  } as ServerOptions;
  return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
}
