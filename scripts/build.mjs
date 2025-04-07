import esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeIcons } from './make-icons.mjs';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const out = join(root, 'extension');
const vendor = join(root, 'vendor', 'pdfjs');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'dist'), { recursive: true });
mkdirSync(vendor, { recursive: true });

const pdfSource = join(root, 'node_modules', 'pdfjs-dist', 'legacy', 'build');
for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  cpSync(join(pdfSource, file), join(vendor, file));
}
cpSync(join(root, 'node_modules', 'pdfjs-dist', 'LICENSE'), join(vendor, 'LICENSE'));
cpSync(vendor, join(out, 'vendor', 'pdfjs'), { recursive: true });

await esbuild.build({
  entryPoints: [join(root, 'src', 'content', 'content.js')],
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outfile: join(out, 'dist', 'content.js'),
  legalComments: 'none'
});

cpSync(join(root, 'src'), join(out, 'src'), { recursive: true });
cpSync(join(root, 'samples'), join(out, 'samples'), { recursive: true });
cpSync(join(root, 'manifest.json'), join(out, 'manifest.json'));
writeIcons(join(out, 'icons'));
console.log('Built the extension in extension/');
