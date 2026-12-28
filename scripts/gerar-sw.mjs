import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const arqs = readdirSync('out', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.slice(3))
  .filter((f) => !/^\/(sw\.js|404|_not-found|_headers)/.test(f) && !/\.map$/.test(f)).sort();
const h = createHash('sha256'); for (const f of arqs) h.update(f).update(readFileSync('out' + f));
const urls = arqs.map((f) => f.replace(/index\.html$/, ''));
writeFileSync('out/sw.js', readFileSync('scripts/sw-modelo.js', 'utf8').replace('__VERSAO__', h.digest('hex').slice(0, 12)).replace('__ARQUIVOS__', JSON.stringify(urls)));
console.log(`Modo sem internet: ${urls.length} arquivos.`);
