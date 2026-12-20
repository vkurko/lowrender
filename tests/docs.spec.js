// Every example of the documentation is run in dev mode: it has to work, with no errors and no warnings
import {expect, test} from '@playwright/test';
import fs from 'node:fs';

for (let file of ['AGENTS.md', 'README.md']) {
    let text = fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    let blocks = [...text.matchAll(/^```js\n([\s\S]*?)^```/gm)].map(match => ({
        code: match[1],
        line: text.slice(0, match.index).split('\n').length
    }));

    test(`${file} has examples`, () => {
        expect(blocks.length).toBeGreaterThan(file === 'AGENTS.md' ? 15 : 0);
    });

    for (let {code, line} of blocks) {
        test(`${file}:${line}`, async ({page}) => {
            let problems = [];
            page.on('pageerror', error => problems.push(error.message));
            page.on('console', message => {
                if (['error', 'warning', 'assert'].includes(message.type()) && !/Failed to load resource/.test(message.text())) {
                    problems.push(message.text());
                }
            });
            await page.goto('/tests/page.html');
            await page.evaluate(async code => {
                let dev = await import('/src/dev.js');
                let lib = await import('/src/index.js');
                let names = Object.keys({...lib, ...dev});
                // The imports of an example are the exports of the library
                code = code.replace(/^import .*$/gm, '');
                let run = new (Object.getPrototypeOf(async function () {}).constructor)(...names, code);
                await run(...names.map(name => lib[name] ?? dev[name]));
                // Let the effects and the requests of the example finish
                lib.flush();
                await new Promise(resolve => setTimeout(resolve, 100));
            }, code);
            expect(problems).toEqual([]);
        });
    }
}
