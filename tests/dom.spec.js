import {expect, test} from '@playwright/test';

test.beforeEach(async ({page}) => {
    await page.goto('/tests/page.html');
    await page.evaluate(async () => {
        Object.assign(window, await import('/src/dev.js'), await import('/src/index.js'));
        window.root = document.getElementById('a');
    });
});

test('each() keeps the elements and puts them in order', async ({page}) => {
    let result = await page.evaluate(() => {
        let {li, b} = tags;
        let list = signal([1, 2, 3]);
        mount(root, () => each(() => list.value, x => x, x => x.value % 2
            ? li(() => x.value)
            : [b(() => x.value), when(() => list.value.length > 2, () => '+')]));
        let seed = 7;
        let random = n => (seed = seed * 48271 % 2147483647) % n;
        let nodes = new Map();
        for (let i = 0; i < 200; i++) {
            let next = Array.from({length: 8}, (_, i) => i).filter(() => random(2)).sort(() => random(3) - 1);
            let prev = new Set(list.value);
            list.value = next;
            flush();
            let expected = next.map(x => x % 2 ? x : x + (next.length > 2 ? '+' : '')).join('');
            if (root.textContent !== expected) return `${i}: ${root.textContent} instead of ${expected}`;
            [...root.children].forEach((el, j) => {
                if (prev.has(next[j]) && nodes.has(next[j]) && nodes.get(next[j]) !== el) throw new Error('recreated');
                nodes.set(next[j], el);
            });
        }
        return 'ok';
    });
    expect(result).toBe('ok');
});

test('attributes, classes, styles and handlers', async ({page}) => {
    let html = await page.evaluate(() => {
        let on = signal(false);
        mount(root, () => tags.button({
            class: () => ['a', on.value && 'b', ['c']], disabled: () => on.value, 'aria-pressed': () => on.value,
            style: () => ({color: on.value ? 'red' : null}), title: null, onclick: () => on.value = true
        }, 'x', () => on.value ? 1 : 0));
        let before = root.innerHTML;
        root.firstChild.click();
        flush();
        return [before, root.innerHTML];
    });
    expect(html).toEqual([
        '<button class="a c" aria-pressed="false">x0</button>',
        '<button class="a b c" aria-pressed="true" disabled="" style="color: red;">x1</button>'
    ]);
});

test('mistakes are explained', async ({page}) => {
    let warnings = [];
    page.on('console', message => warnings.push(message.text()));
    let errors = await page.evaluate(() => {
        let fail = fn => { try { fn(); flush(); return 'no error'; } catch (error) { return error.message; } };
        let a = signal(1);
        return [
            fail(() => mount(root, () => tags.p(() => tags.b()))),
            fail(() => mount(root, () => tags.p('x', a))),
            fail(() => mount(root, () => each(() => [1, 1], x => x, () => 'x'))),
            fail(() => mount(root, () => tags.p(() => computed(() => a.value = 2).value))),
            fail(() => mount(root, () => tags.p(a.value)))
        ];
    });
    expect(errors[0]).toContain('Use when(), swap() or each()');
    expect(errors[1]).toContain('() => x.value');
    expect(errors[2]).toContain('same key twice: 1');
    expect(errors[3]).toContain('A computed only calculates');
    expect(errors[4]).toBe('no error');
    expect(warnings.join()).toContain('is read at');
});

test('nothing is left after the content is removed', async ({page}) => {
    let result = await page.evaluate(async () => {
        let {div, p} = tags;
        let list = signal([1, 2, 3]);
        let on = signal(true);
        let outer = computed(() => list.value.length * 2);
        let double;
        let cleanups = 0;
        let remove = mount(root, () => (double = computed(() => outer.value), div({class: () => on.value && 'on'},
            when(() => on.value, () => each(() => list.value, x => x, x => {
                effect(() => { double.value; return () => cleanups++; });
                onCleanup(() => cleanups++);
                return p(() => x.value + double.value, when(() => x.value > 1, () => swap(() => double.value, v => v)));
            }))
        )));
        flush();
        list.value = [3, 4];
        on.value = false;
        on.value = true;
        flush();
        remove();
        let watchers = source => {
            let count = 0;
            for (let link = source.subs; link; link = link.nextSub) {
                count++;
            }
            return count;
        };
        return [...[list, on, outer, double].map(watchers), cleanups, root.childNodes.length];
    });
    // Cleanups: 2 + 2 of the removed items, 1 of the effect that runs again, 2 + 2 on removal.
    // The condition that was turned off and on before the update builds nothing again
    // A computed created outside of the content does not watch its sources when nobody watches it
    expect(result).toEqual([0, 0, 0, 0, 9, 0]);
});

test('each() moves as few elements as possible and gives the index', async ({page}) => {
    let result = await page.evaluate(async () => {
        let list = signal([1, 2, 3, 4, 5, 6]);
        mount(root, () => each(() => list.value, x => x, (x, key, index) => tags.b(() => `${x.value}:${index.value} `)));
        let moved = 0;
        new MutationObserver(records => records.forEach(record => moved += record.addedNodes.length))
            .observe(root, {childList: true});
        let results = [];
        for (let next of [[6, 1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [2, 1, 3, 4, 6, 5], [5, 3, 7], [7, 3, 5, 8]]) {
            moved = 0;
            list.value = next;
            flush();
            await null;
            results.push([root.textContent.trim(), moved]);
        }
        return results;
    });
    expect(result).toEqual([
        ['6:0 1:1 2:2 3:3 4:4 5:5', 1],
        ['1:0 2:1 3:2 4:3 5:4 6:5', 1],
        ['2:0 1:1 3:2 4:3 6:4 5:5', 2],
        ['5:0 3:1 7:2', 2],
        ['7:0 3:1 5:2 8:3', 3]
    ]);
});

test('svgTags creates SVG elements', async ({page}) => {
    let result = await page.evaluate(() => {
        let {svg, circle} = svgTags;
        let r = signal(2);
        mount(root, () => svg({viewBox: '0 0 8 8', class: 'icon'}, circle({cx: 4, cy: 4, r: () => r.value})));
        r.value = 3;
        flush();
        let el = root.querySelector('circle');
        return [el instanceof SVGCircleElement, el.r.baseVal.value, root.innerHTML];
    });
    expect(result).toEqual([true, 3, '<svg viewBox="0 0 8 8" class="icon"><circle cx="4" cy="4" r="3"></circle></svg>']);
});

test('forms: values are properties, a select gets its value after its options', async ({page}) => {
    let result = await page.evaluate(() => {
        let {input, select, option, textarea, video, div} = tags;
        let text = signal('a');
        let on = signal(false);
        let choice = signal('b');
        let log = [];
        mount(root, () => [
            input({id: 'text', value: () => text.value, oninput: event => text.value = event.target.value}),
            input({id: 'box', type: 'checkbox', checked: () => on.value, indeterminate: () => !on.value,
                onchange: event => on.value = event.target.checked}),
            select({id: 'select', value: () => choice.value, onchange: event => choice.value = event.target.value},
                option({value: 'a'}, 'A'), option({value: 'b'}, 'B'), option({value: 'c', selected: () => choice.value === 'c'}, 'C')),
            textarea({id: 'area', value: () => text.value}),
            video({id: 'video', muted: true, 'prop:volume': 0.5}),
            div({id: 'html', innerHTML: () => `<b>${text.value}</b>`}),
            div({id: 'scroll', onscroll: [() => log.push('scroll'), {passive: true, once: true}],
                onclick: [event => log.push('capture ' + event.eventPhase), true]}, div({id: 'inner'}, 'x'))
        ]);
        let $ = id => document.getElementById(id);
        let before = [$('text').value, $('box').checked, $('box').indeterminate, $('select').value, $('area').value,
            $('video').muted, $('video').volume, $('html').innerHTML, $('text').hasAttribute('value')];
        // The user types and chooses
        $('text').value = 'typed';
        $('text').dispatchEvent(new Event('input'));
        $('box').click();
        $('select').value = 'c';
        $('select').dispatchEvent(new Event('change'));
        $('inner').click();
        flush();
        let after = [text.value, on.value, $('box').indeterminate, choice.value, $('area').value, $('html').innerHTML,
            $('select').selectedIndex];
        // The state changes
        text.value = '';
        choice.value = 'a';
        flush();
        return {before, after, last: [$('text').value, $('area').value, $('select').value], log};
    });
    expect(result.before).toEqual(['a', false, true, 'b', 'a', true, 0.5, '<b>a</b>', false]);
    expect(result.after).toEqual(['typed', true, false, 'c', 'typed', '<b>typed</b>', 2]);
    expect(result.last).toEqual(['', '', 'a']);
    expect(result.log).toEqual(['capture 1']);
});
