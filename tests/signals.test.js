import {expect, test, vi} from 'vitest';
import {computed, effect, flush, onCleanup, renderEffect, signal, tick, untrack} from '../src/index.js';

/** How many nodes watch the signal or the computed */
function watchers(source) {
    let count = 0;
    for (let link = source.subs; link; link = link.nextSub) {
        count++;
    }
    return count;
}

test('computed is lazy and cached', () => {
    let a = signal(1);
    let fn = vi.fn(() => a.value * 2);
    let b = computed(fn);
    expect(fn).toHaveBeenCalledTimes(0);
    expect(b.value + b.value).toBe(4);
    expect(fn).toHaveBeenCalledTimes(1);
    a.value = 2;
    expect(b.value).toBe(4);
});

test('diamond runs the effect once and never shows a mixed state', () => {
    let a = signal(1);
    let b = computed(() => a.value + 1);
    let c = computed(() => a.value * 10);
    let seen = [];
    renderEffect(() => { seen.push([b.value, c.value]); });
    a.value = 2;
    flush();
    expect(seen).toEqual([[2, 10], [3, 20]]);
});

test('nothing runs when the computed value is the same', () => {
    let a = signal(1);
    let odd = computed(() => a.value % 2);
    let next = vi.fn(() => odd.value);
    let c = computed(next);
    let fn = vi.fn(() => { c.value; });
    renderEffect(fn);
    a.value = 3;
    flush();
    expect(next).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledTimes(1);
    a.value = 4;
    flush();
    expect(fn).toHaveBeenCalledTimes(2);
});

test('dependencies are dynamic', () => {
    let on = signal(true);
    let a = signal(1);
    let fn = vi.fn(() => { on.value && a.value; });
    renderEffect(fn);
    on.value = false;
    flush();
    a.value = 2;
    flush();
    expect(fn).toHaveBeenCalledTimes(2);
    on.value = true;
    flush();
    a.value = 3;
    flush();
    expect(fn).toHaveBeenCalledTimes(4);
});

test('a computed behind a condition is not evaluated when the condition turns off', () => {
    let item = signal({x: 1});
    let x = computed(() => item.value.x);
    let seen = [];
    renderEffect(() => { seen.push(item.value ? x.value : null); });
    item.value = null;
    flush();
    expect(seen).toEqual([1, null]);
});

test('the parent effect goes before the nested one and removes it', () => {
    let item = signal({x: 1});
    let seen = [];
    renderEffect(() => {
        if (item.value) {
            renderEffect(() => { seen.push(item.value.x); });
        }
    });
    item.value = null;
    flush();
    item.value = {x: 2};
    flush();
    expect(seen).toEqual([1, 2]);
});

test('effects run after render effects', async () => {
    let a = signal(1);
    let seen = [];
    effect(() => { seen.push('effect' + a.value); });
    renderEffect(() => { seen.push('render' + a.value); });
    await tick();
    a.value = 2;
    await tick();
    expect(seen).toEqual(['render1', 'effect1', 'render2', 'effect2']);
});

test('cleanups run before the next run', () => {
    let a = signal(1);
    let seen = [];
    renderEffect(() => {
        let {value} = a;
        onCleanup(() => seen.push('a' + value));
        return () => seen.push('b' + value);
    });
    a.value = 2;
    flush();
    expect(seen).toEqual(['a1', 'b1']);
});

test('an effect may write to its own dependency until it settles', () => {
    let a = signal(0);
    renderEffect(() => { if (a.value < 5) a.value++; });
    flush();
    expect(a.value).toBe(5);
});

test('an endless loop is reported, the rest keeps working', () => {
    let a = signal(0);
    let b = signal(0);
    renderEffect(() => { if (b.value) a.value++; });
    b.value = 1;
    expect(flush).toThrow('lowrender: error 8');
    let fn = vi.fn(() => { b.value; });
    renderEffect(fn);
    b.value = 0;
    flush();
    expect(fn).toHaveBeenCalledTimes(2);
});

test('an error in one effect does not stop the others, and it recovers', () => {
    let a = signal(0);
    let seen = [];
    renderEffect(() => { if (a.value === 1) throw new Error('oops'); seen.push('x' + a.value); });
    renderEffect(() => { seen.push('y' + a.value); });
    a.value = 1;
    expect(flush).toThrow('oops');
    a.value = 2;
    flush();
    expect(seen).toEqual(['x0', 'y0', 'y1', 'x2', 'y2']);
});

test('an error in a computed is thrown to every reader and goes away', () => {
    let a = signal(1);
    let b = computed(() => { if (a.value) throw new Error('oops'); return 'ok'; });
    expect(() => b.value).toThrow('oops');
    expect(() => b.value).toThrow('oops');
    a.value = 0;
    expect(b.value).toBe('ok');
});

test('untrack', () => {
    let a = signal(1);
    let fn = vi.fn(() => { untrack(() => a.value); });
    renderEffect(fn);
    a.value = 2;
    flush();
    expect(fn).toHaveBeenCalledTimes(1);
});

test('random graphs give the same result as a plain calculation', () => {
    let seed = 1;
    let random = n => (seed = seed * 48271 % 2147483647) % n;
    for (let round = 0; round < 300; round++) {
        let sources = Array.from({length: 4}, () => signal(random(5)));
        let nodes = [...sources];
        let plain = sources.map(source => () => untrack(() => source.value));
        for (let i = 0; i < 12; i++) {
            let [a, b, c] = [random(nodes.length), random(nodes.length), random(nodes.length)];
            let mod = 2 + random(4);
            let [A, B, C] = [nodes[a], nodes[b], nodes[c]];
            let [pa, pb, pc] = [plain[a], plain[b], plain[c]];
            nodes.push(computed(() => (A.value % 2 ? B.value : C.value + 1) % mod));
            plain.push(() => (pa() % 2 ? pb() : pc() + 1) % mod);
        }
        let seen = [];
        // Some nodes are watched all the time, some from time to time, some are only read
        let watched = signal(0);
        nodes.forEach((node, i) => renderEffect(() => {
            seen[i] = i % 3 === 0 || i % 3 === 1 && watched.value % 2 ? node.value : undefined;
        }));
        for (let step = 0; step < 12; step++) {
            for (let i = random(3); i >= 0; i--) {
                sources[random(4)].value = random(5);
            }
            if (!random(3)) {
                watched.value++;
            }
            flush();
            let expected = plain.map(fn => fn());
            expect(seen.map((value, i) => value ?? expected[i])).toEqual(expected);
            expect(seen.filter((value, i) => i % 3 === 0)).toEqual(expected.filter((value, i) => i % 3 === 0));
            expect(nodes.map(node => untrack(() => node.value))).toEqual(expected);
        }
    }
});

test('effects run from the inside out, in the order of creation within a scope', async () => {
    let a = signal(0);
    let seen = [];
    let log = name => effect(() => { a.value; seen.push(name); });
    renderEffect(() => {
        log('outer 1');
        renderEffect(() => {
            log('inner 1');
            renderEffect(() => { log('deep'); });
            log('inner 2');
        });
        renderEffect(() => { log('sibling'); });
        log('outer 2');
    });
    await tick();
    let order = ['deep', 'inner 1', 'inner 2', 'sibling', 'outer 1', 'outer 2'];
    expect(seen).toEqual(order);
    a.value = 1;
    await tick();
    expect(seen).toEqual([...order, ...order]);
});

// The published files have other names for the inner properties that watchers() reads
test.skipIf(process.env.DIST)('a computed that nobody watches does not watch its sources, and is still correct', () => {
    let a = signal(1);
    let fn = vi.fn(() => a.value * 2);
    let b = computed(fn);
    let c = computed(() => b.value + 1);
    expect(c.value).toBe(3);
    expect(watchers(a)).toBe(0);
    // Not calculated again while nothing has changed
    expect(c.value).toBe(3);
    expect(fn).toHaveBeenCalledTimes(1);
    a.value = 2;
    expect(c.value).toBe(5);

    let seen = [];
    renderEffect(() => {
        if (a.value < 10) {
            seen.push(c.value);
        }
    });
    expect(watchers(a)).toBe(2);
    a.value = 3;
    flush();
    // The effect stops reading the computed, and reads it again later
    a.value = 10;
    flush();
    expect(watchers(b)).toBe(0);
    expect(watchers(a)).toBe(1);
    a.value = 4;
    flush();
    expect(seen).toEqual([5, 7, 9]);
    expect(watchers(a)).toBe(2);
    a.value = 5;
    flush();
    expect(seen).toEqual([5, 7, 9, 11]);
});
