// Runs the examples the way a user would, with packed packages instead of
// published ones, and looks for text in the PDFs they make:
//   node tools/test-examples.ts [example ...]
// The PDFs end up in .example-pdfs. Run `pnpm build` first.
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, '.example-pdfs');
const work = mkdtempSync(join(tmpdir(), 'jukto-examples-'));
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', WRANGLER_SEND_METRICS: 'false', CI: '1' };
const running: ChildProcess[] = [];
mkdirSync(out, { recursive: true });

const run = (command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): string => {
  try {
    return execFileSync(command, args, {
      cwd: work,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    throw new Error(`${command} ${args.join(' ')} failed:\n${stdout ?? ''}${stderr ?? ''}`);
  }
};

/** The packages as they would be published, by name. */
const packed = new Map<string, string>();
for (const directory of readdirSync(join(root, 'packages'))) {
  const cwd = join(root, 'packages', directory);
  const { name } = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as { name: string };
  const file = run('pnpm', ['pack', '--pack-destination', work, '--json'], { cwd });
  const { filename } = JSON.parse(file.slice(file.search(/[[{]/))) as { filename: string };
  packed.set(name, filename.startsWith('/') ? filename : join(work, filename));
}

/** Copies an example and installs it with the packed packages. */
function install(example: string): string {
  const cwd = join(work, example);
  cpSync(join(root, 'examples', example), cwd, { recursive: true });
  const path = join(cwd, 'package.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as { dependencies: Record<string, string> };
  for (const name of Object.keys(manifest.dependencies)) {
    const file = packed.get(name);
    if (file) manifest.dependencies[name] = `file:${file}`;
  }
  writeFileSync(path, JSON.stringify(manifest, null, 2));
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], { cwd });
  return cwd;
}

/** Starts a server, waits until it answers and saves what it returns. */
async function download(cwd: string, command: string[], url: string, file: string): Promise<void> {
  const [program = '', ...args] = command;
  const { port } = new URL(url);
  const child = spawn(program, args, {
    cwd,
    env: { ...env, PORT: port },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  running.push(child);
  let log = '';
  child.stdout?.on('data', (data) => (log += data));
  child.stderr?.on('data', (data) => (log += data));
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url).catch(() => undefined);
    if (response?.ok) {
      writeFileSync(join(out, file), new Uint8Array(await response.arrayBuffer()));
      break;
    }
    if (attempt > 300 || child.exitCode !== null)
      throw new Error(`${url} does not answer (${response?.status}):\n${log}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  stop(child);
  if (log.includes('empty box')) throw new Error(`characters are missing:\n${log}`);
}

function stop(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    // The whole group: these programs start others.
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // Already gone.
  }
}

/** The text of a PDF without the marks pdftotext puts around right-to-left lines. */
function expectText(file: string, wanted: string[]): void {
  // In the container, whose tools are the ones all other tests use.
  run('bash', [join(root, 'tools/ci-image/run.sh'), 'qpdf', '--check', `.example-pdfs/${file}`]);
  const text = run('bash', [
    join(root, 'tools/ci-image/run.sh'),
    'pdftotext',
    '-layout',
    `.example-pdfs/${file}`,
    '-',
  ]).replace(/[\u202a-\u202e]/g, '');
  // Boxes for missing characters copy as the character, so the text does not show them.
  const missing = wanted.filter((part) => !text.includes(part));
  if (missing.length > 0) throw new Error(`${file} does not contain ${JSON.stringify(missing)}:\n${text}`);
}

const EXAMPLES: Record<string, () => Promise<void> | void> = {
  'pdf-lib-invoice': () => {
    const cwd = install('pdf-lib-invoice');
    const log = run('sh', ['-c', 'npm start 2>&1'], { cwd });
    if (log.includes('empty box')) throw new Error(log);
    cpSync(join(cwd, 'invoice.pdf'), join(out, 'invoice.pdf'));
    expectText('invoice.pdf', ['পদ্মা ক্ষুদ্র উদ্যোগ', 'নকশিকাঁথা (বড়), সূক্ষ্ম কাজ', '৳ ১৭,০০০', 'সর্বমোট', 'Eco Bag']);
  },
  'jspdf-certificate': () => {
    const cwd = install('jspdf-certificate');
    run('npm', ['run', 'build'], { cwd });
    // The browsers run in a container that sees this directory only.
    const site = join(root, '.example-site');
    rmSync(site, { recursive: true, force: true });
    cpSync(join(cwd, 'dist'), site, { recursive: true });
    run('bash', [join(root, 'tools/test-browsers.sh')], {
      env: { ...env, JUKTO_BROWSER_SCRIPT: 'tools/example-certificate.ts' },
    });
    rmSync(site, { recursive: true, force: true });
    expectText('certificate.pdf', ['সনদপত্র', 'মোছাঃ শ্রাবন্তী উজ্জ্বল', 'কৃতিত্বের সঙ্গে সম্পন্ন']);
  },
  'nextjs-receipt': async () => {
    const cwd = install('nextjs-receipt');
    run('npm', ['run', 'build'], { cwd });
    const query = new URLSearchParams({ name: 'হোসেন স্বাস্থ্য কেন্দ্র', amount: '1500' });
    const server = ['npx', 'next', 'start', '-H', '127.0.0.1', '-p', '18301'];
    await download(cwd, server, `http://127.0.0.1:18301/receipt?${query}`, 'receipt.pdf');
    expectText('receipt.pdf', ['অর্থ প্রাপ্তির রসিদ', 'হোসেন স্বাস্থ্য কেন্দ্র', '৳ ১,৫০০']);
  },
  'cloudflare-worker': async () => {
    const cwd = install('cloudflare-worker');
    const server = ['npx', 'wrangler', 'dev', '--ip', '127.0.0.1', '--port', '18302'];
    await download(cwd, server, 'http://127.0.0.1:18302/', 'arabic-receipt.pdf');
    expectText('arabic-receipt.pdf', ['مقهى الياسمين', 'المجموع', 'كعكة التمر والجوز']);
  },
  'express-pdfkit': async () => {
    const cwd = install('express-pdfkit');
    await download(cwd, ['node', 'server.js'], 'http://127.0.0.1:18303/result', 'exam-result.pdf');
    expectText('exam-result.pdf', [
      'মাধ্যমিক পরীক্ষার ফলাফল ২০২৬',
      'মোঃ রাশেদ আহ্‌মেদ চৌধুরী',
      'তথ্য ও যোগাযোগ প্রযুক্তি',
      'উল্লেখযোগ্য',
    ]);
  },
};

const chosen = process.argv.slice(2);
try {
  for (const name of chosen.length > 0 ? chosen : Object.keys(EXAMPLES)) {
    const example = EXAMPLES[name];
    if (!example || !existsSync(join(root, 'examples', name))) throw new Error(`there is no example "${name}"`);
    await example();
    console.log(`ok  ${name}`);
  }
} catch (error) {
  console.error(`FAILED  ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  running.forEach(stop);
  rmSync(work, { recursive: true, force: true });
}
