// A working token-radar-01 entry (Node 22, standard library only).
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores every
// pre-token protocol with the model in lib/model.ts, writes the ranked board to /output/board.json, and
// copies this repository's dashboard/ and screenshots/ to /output. Last, it writes /output/dossier.json,
// the summary the judge reads, with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read /output/data.js, which this program writes from the same board. A starting
// point, not a winner: it covers the watchlist, states the model and gives every protocol a farm plan.
// Change the model, the page or the plan; keep the gate's shape.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import type { BoardRow, Snapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

const USAGE = `Usage: node main.ts [--input <snapshot.json|directory>] [--output <directory>]

Reads a sealed token-radar snapshot, writes board.json and data.js, copies the
dashboard and screenshots, and finishes by writing dossier.json.

Options:
  --input <path>   Snapshot file, or a directory containing snapshot.json.
                   Default: /input
  --output <path>  Directory for the generated entry.
                   Default: MAKEFUN_OUTPUT_DIR, or /output when that
                   environment variable is not set.
  --help           Show this help and exit.

Environment:
  MAKEFUN_OUTPUT_DIR  Default output directory when --output is omitted.
`;

interface CliOptions {
  input: string;
  output: string | undefined;
}

/** Print a command-line problem in plain language and stop before doing any work. */
function commandLineError(message: string): never {
  process.stderr.write(`token radar: ${message}\nRun "node main.ts --help" for usage.\n`);
  process.exit(2);
}

/**
 * Read the two path options deliberately instead of treating a missing value
 * as a path. Both "--name value" and "--name=value" spellings are accepted;
 * an unknown or incomplete option is a usage error, not a confusing crash
 * later in the pipeline.
 */
function parseCommandLine(argv: string[]): CliOptions {
  const options: CliOptions = { input: '/input', output: undefined };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;
    if (argument === '--help' || argument === '-h') {
      process.stdout.write(USAGE);
      process.exit(0);
    }

    const equalsAt = argument.indexOf('=');
    const name = equalsAt >= 0 ? argument.slice(0, equalsAt) : argument;
    if (name !== '--input' && name !== '--output') {
      commandLineError(`unknown option "${argument}"`);
    }

    let value: string;
    if (equalsAt >= 0) {
      value = argument.slice(equalsAt + 1);
    } else {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) {
        commandLineError(`option "${name}" needs a path value`);
      }
      value = next;
      index += 1;
    }
    if (value.length === 0) commandLineError(`option "${name}" needs a non-empty path value`);

    if (name === '--input') options.input = value;
    else options.output = value;
  }

  return options;
}

/** Resolve the caller's file-or-directory spelling to the snapshot itself. */
function snapshotFileFor(input: string): string {
  return input.endsWith('.json') ? input : join(input, 'snapshot.json');
}

/** Say exactly which snapshot could not be used and stop with a nonzero code. */
function snapshotError(inputFile: string, detail: string): never {
  process.stderr.write(
    `token radar: cannot use the snapshot at ${inputFile}: ${detail}\n` +
      'Pass --input <snapshot.json|directory> pointing to the sealed snapshot and try again.\n',
  );
  process.exit(2);
}

/**
 * Load and preflight the snapshot. The model has its own detailed validator,
 * but checking the document and its two required arrays here gives the person
 * running the entry an error that names the file and the missing piece.
 */
function loadSnapshot(inputFile: string): Snapshot {
  let text: string;
  try {
    text = readFileSync(inputFile, 'utf8');
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    snapshotError(inputFile, `it could not be read (${detail})`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    snapshotError(inputFile, `it is not valid JSON (${detail})`);
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    snapshotError(inputFile, 'the top-level value must be a JSON object');
  }

  const document = raw as Record<string, unknown>;
  if (!Array.isArray(document.protocols)) {
    snapshotError(inputFile, 'the required "protocols" array is missing or is not an array');
  }
  if (!Array.isArray(document.watchlist)) {
    snapshotError(inputFile, 'the required "watchlist" array is missing or is not an array');
  }

  try {
    return parseSnapshot(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    snapshotError(inputFile, detail);
  }
}

/** Format an integer dollar value for the short stdout summary. */
function formatUsd(value: number): string {
  return `$${value.toLocaleString('en-US')}`;
}

/** Render the first five ranked rows as a compact, human-readable table. */
function topRowsSummary(board: BoardRow[]): string {
  const lines = [...board]
    .sort((left, right) => left.rank - right.rank)
    .slice(0, 5)
    .map((row) => {
      const rank = `#${row.rank}`.padEnd(4);
      const name = row.name.replace(/[\r\n]+/g, ' ');
      return `  ${rank} ${name} — ${formatUsd(row.implied_value_usd)}`;
    });
  return `token radar: top ${lines.length} rows\n${lines.join('\n')}\n`;
}

const options = parseCommandLine(process.argv.slice(2));
const inputFile = snapshotFileFor(options.input);
if (!existsSync(inputFile)) {
  snapshotError(inputFile, 'the file does not exist');
}
const out = options.output ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const snapshot = loadSnapshot(inputFile);
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n` +
    topRowsSummary(board),
);
