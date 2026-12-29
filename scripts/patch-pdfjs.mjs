/* PDF.js reverses right-to-left runs character by character, which turns the one-glyph "لا" into "ال".
   Pre-reverse such ligatures inside the worker so they come out in the right order. */
import { readFileSync, writeFileSync } from 'node:fs';

const fix = (v) => `(/^\\u0644[\\u0627\\u0623\\u0625\\u0622]$/.test(${v})?${v}[1]+${v}[0]:${v})`;
for (const f of ['pdf.worker.mjs', 'pdf.worker.min.mjs']) {
  const path = `node_modules/pdfjs-dist/legacy/build/${f}`;
  let s = readFileSync(path, 'utf8');
  if (s.includes('/*lamalef*/')) continue;
  const re = /(const ([\w$]+)=?\s*=?\s*[\w$]+\.unicode;[\s\S]{0,120}?\.str\.push\()\2\)/;
  if (!re.test(s)) throw new Error(`patch-pdfjs: pattern not found in ${f}`);
  s = s.replace(re, (_, head, v) => `${head}/*lamalef*/${fix(v)})`);
  writeFileSync(path, s);
  console.log('patched', f);
}
