#!/usr/bin/env node
import { createJuktoServer, optionsFromEnv } from './index.ts';

try {
  const server = await createJuktoServer(optionsFromEnv(process.env));
  const { address, family, port } = await server.listen();
  console.log(`Jukto listens on http://${family === 'IPv6' ? `[${address}]` : address}:${port}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close().then(() => process.exit(0)));
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
