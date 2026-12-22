/**
 * The published files: src is minified into dist, with short names for the properties that only the library uses.
 * Minifiers of applications cannot shorten them, as they do not know that nobody else reads them.
 */
import {build} from 'esbuild';
import fs from 'node:fs';
import {brotliCompressSync} from 'node:zlib';

const root = new URL('..', import.meta.url).pathname;
const {version} = JSON.parse(fs.readFileSync(root + 'package.json', 'utf8'));

// Only names that are not in the DOM, in JavaScript or in the API of the library
const names = [
    // signals.js and system.js
    'owned', 'depth', 'dead', 'pending', 'subs', 'subsTail', 'deps', 'depsTail', 'nextDep', 'prevDep', 'nextSub',
    'prevSub', 'dep', 'sub', 'released', 'failed', 'flushed', 'runs', 'queue', 'sorted', 'order', 'version', 'own',
    'flags', 'current', 'parent', 'update', 'reset', 'link', 'dispose', 'refresh', 'valid', 'unwatched', 'notify', 'propagate', 'checkDirty', 'shallowPropagate', 'unlink',
    // dom.js
    'scope', 'item', 'index', 'node',
    // The hooks of dev mode
    'write', 'ran', 'buildRead', 'explain'
];

fs.rmSync(root + 'dist', {recursive: true, force: true});
let {metafile, warnings} = await build({
    entryPoints: [root + 'src/index.js', root + 'src/dev.js'],
    outdir: root + 'dist',
    bundle: true,
    // Dev mode and the library have to share the signals
    splitting: true,
    chunkNames: 'shared',
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    // Not /*!, minifiers would keep it in every application
    banner: {js: `/*\n * lowrender v${version}\n * https://github.com/vkurko/lowrender\n */`},
    mangleProps: new RegExp(`^(${names.join('|')})$`),
    metafile: true
});
if (warnings.length) {
    throw new Error('The build has warnings');
}
for (let file of Object.keys(metafile.outputs)) {
    let content = fs.readFileSync(file);
    console.log(file.padEnd(16), content.length, 'bytes,', brotliCompressSync(content).length, 'brotli');
}
