/**
 * Build the two Custom UI bundles that Forge serves:
 *   static/ui/dist/panel  -> jira:issuePanel
 *   static/ui/dist/page   -> jira:projectPage
 *
 * esbuild keeps the build fast enough to run on every deploy and produces no
 * absolute paths, which matters because Forge serves these files from an
 * app-specific URL.
 */

import { build, context } from 'esbuild';
import { mkdir, writeFile, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes('--watch');

const ENTRIES = [
  { name: 'panel', title: 'Hindsight · issue context' },
  { name: 'page', title: 'Hindsight · project decisions' },
];

function html({ title }) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <div id="root"></div>
    <script src="main.js"></script>
  </body>
</html>
`;
}

async function buildOne(entry) {
  const outdir = path.join(here, 'dist', entry.name);

  const options = {
    entryPoints: [path.join(here, 'src', `${entry.name}-entry.jsx`)],
    bundle: true,
    minify: !watch,
    sourcemap: watch,
    format: 'iife',
    target: ['es2020'],
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': watch ? '"development"' : '"production"' },
    outfile: path.join(outdir, 'main.js'),
    logLevel: 'info',
  };

  if (watch) {
    const ctx = await context(options);
    await ctx.watch();
    return;
  }

  await mkdir(outdir, { recursive: true });
  await build(options);
  await cp(path.join(here, 'src', 'styles.css'), path.join(outdir, 'styles.css'));
  await writeFile(path.join(outdir, 'index.html'), html(entry));
}

for (const entry of ENTRIES) {
  // eslint-disable-next-line no-await-in-loop
  await buildOne(entry);
}

if (watch) console.log('watching…');
