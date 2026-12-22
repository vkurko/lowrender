/**
 * Development mode, works after import 'lowrender/dev' (before the code that creates signals).
 * Explains as text what has updated and why, and reports the mistakes that otherwise go unnoticed.
 */
import {dev, flush} from './signals.js';

const own = import.meta.url.replace(/[^/]*$/, '');
const places = new WeakMap();    // node => where it was created
const names = new WeakMap();
const writes = new WeakMap();    // signal => the last write
const causes = new WeakMap();    // node => the dependency that made it run last time
const read = new WeakMap();      // node => what it has read in the last run, with the versions
const bindings = new WeakMap();  // element => effects
const runs = new WeakMap();
const paths = new WeakMap();     // node => the components it was created in, the outermost first
const warned = new Set();
const running = [];              // what runs now, the innermost last: the node, when it started, the time of what it ran
let log;
let costs;                       // filled while slowest() runs: node => [own time, runs]

/** The functions of the user code that are being executed, the innermost first: the name and the line */
function frames() {
    let result = [];
    let limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 50;
    let lines = new Error().stack.split('\n');
    Error.stackTraceLimit = limit;
    for (let line of lines) {
        // "at Name (url:row:col)" and "at url:row:col" in Chrome, "name@url:row:col" in Firefox and Safari
        let [, name1, name2, url, row] =
            line.match(/^(?:\s*at (?:async )?(?:new )?(?:(.*?) \()?|(.*?)@)((?:https?|file):\/\/.+?):(\d+):\d+\)?$/) ?? [];
        if (url && !url.startsWith(own)) {
            result.push({
                name: (name1 ?? name2 ?? '').replace(/^async\*|\/<$/g, '').split('.').pop(),
                at: `${url.replace(/[?#].*/, '').split('/').slice(-2).join('/')}:${row}`
            });
        }
    }
    return result;
}

/** The lines of the user code that are being executed, the innermost first */
function place(depth = 1, list = frames()) {
    return list.slice(0, depth).map(frame => frame.at).join(' < ') || 'unknown place';
}

/**
 * The components something is created in. A component is a function whose name starts with a capital letter.
 * What is created later, in when(), swap() and each(), continues the path of what creates it.
 */
function path(list) {
    let names = list.filter(frame => /^[A-Z]/.test(frame.name)).map(frame => frame.name).reverse();
    let base = paths.get(running.at(-1)?.node) ?? [];
    return base.every((name, i) => names[i] === name) ? names : base.concat(names);
}

function show(value) {
    let result;
    if (typeof value === 'function') {
        result = `function ${value.name}`;
    } else if (value instanceof Element) {
        result = `<${value.localName}>`;
    } else {
        try {
            result = JSON.stringify(value) ?? String(value);
        } catch {
            result = String(value);
        }
    }
    return result.length > 60 ? result.slice(0, 57) + '...' : result;
}

function name(node) {
    let kind = isSource(node) ? ('fn' in node ? 'computed' : 'signal') : node.what ?? 'effect';
    return `${kind} ${names.has(node) ? `"${names.get(node)}" ` : ''}(${places.get(node)})`;
}

/** Where in the tree of components it is */
function inside(node) {
    let list = paths.get(node);
    return list?.length ? ` in ${list.join(' > ')}` : '';
}

/** A signal or a computed, not an effect */
function isSource(node) {
    return /* @__KEY__ */ 'version' in node;
}

function chain(node) {
    let result = [];
    let cause;
    while (cause = causes.get(node)) {
        let write = writes.get(cause);
        result.push(
            `${name(cause)}${write ? ` set to ${write.value} from ${write.from} at ${write.at}, ${write.by}` : ' changed'}`
        );
        node = cause;
    }
    return result;
}

/** An effect with its element and its components */
function title(node) {
    return `${node.el ? label(node.el) + ' ' : ''}${name(node)}${inside(node)}`;
}

function label(el) {
    let className = el.getAttribute?.('class');
    return (el.localName ?? 'node') + (className ? '.' + className.trim().split(/\s+/).join('.') : '');
}

dev.create = (node, name) => {
    if (name) {
        names.set(node, name);
    }
    let list = frames();
    places.set(node, place(1, list));
    let components = path(list);
    if (components.length) {
        paths.set(node, components);
    }
    if (node.el) {
        if (!bindings.has(node.el)) {
            bindings.set(node.el, []);
        }
        bindings.get(node.el).push(node);
    }
};

dev.write = (signal, value, observer) => {
    if (observer && isSource(observer)) {
        throw new Error(`lowrender: ${name(observer)} changes a signal. A computed only calculates, use an effect`);
    }
    // Who has written: the effect that runs, or else the event that is being handled
    let effect = running.findLast(entry => !isSource(entry.node))?.node;
    let {event} = globalThis;
    writes.set(signal, {
        value: show(value),
        from: show(signal.pending),
        at: place(3),
        by: effect ? `by ${name(effect)}`
            : event?.target ? `on ${event.type} of ${label(event.target)}`
            : 'outside events and effects'
    });
};

dev.run = node => {
    // The first of what it has read that did change
    let list = read.get(node) ?? [];
    let cause = list[list.findIndex((dep, i) => i % 2 === 0 && dep.version !== list[i + 1])];
    causes.set(node, cause);
    runs.set(node, (runs.get(node) ?? 0) + 1);
    if (log && cause && !isSource(node)) {
        log.push(`${title(node)}\n${chain(node).map(line => `    <- ${line}`).join('\n')}`);
    }
    running.push({node, start: performance.now(), inner: 0});
};

dev.ran = node => {
    let entry;
    while ((entry = running.pop()) && entry.node !== node) ;
    if (entry) {
        let time = performance.now() - entry.start;
        let outer = running.at(-1);
        if (outer) {
            outer.inner += time;
        }
        if (costs) {
            let cost = costs.get(node) ?? [0, 0];
            costs.set(node, [cost[0] + time - entry.inner, cost[1] + 1]);
        }
    }
    let list = [];
    for (let dep = node.deps; dep; dep = dep.nextDep) {
        list.push(dep.dep, dep.dep.version);
    }
    read.set(node, list);
};

dev.buildRead = signal => {
    let at = place(3);
    if (!warned.has(at)) {
        warned.add(at);
        console.warn(
            `lowrender: ${name(signal)} is read at ${at} while the DOM is built, so its changes will not be seen. ` +
            'Read it in a function: () => x.value, or in untrack() if that is intended'
        );
    }
};

/** The item that each() gives to the content is a signal, and reading a property of the object from it gives nothing */
dev.item = item => new Proxy(item, {
    get(target, prop) {
        if (typeof prop === 'string' && !(prop in target) && prop !== 'then') {
            let at = place(2);
            if (!warned.has(at + prop)) {
                warned.add(at + prop);
                console.warn(
                    `lowrender: the item of each() is a signal, "${prop}" is read from it at ${at} and is undefined. ` +
                    `Read it from the value: item.value.${prop}`
                );
            }
        }
        return target[prop];
    },
    set(target, prop, value) {
        target[prop] = value;
        return true;
    }
});

/** The texts of the errors, by their codes */
const errors = {
    1: () => 'a function among the children returns text. Use when(), swap() or each() for elements',
    2: () => 'an object is given as a child. Read the .value of a signal in a function: () => x.value',
    3: keys => `each() got the same key twice: ${String(keys.find((key, i) => keys.indexOf(key) < i))}`,
    4: () => 'an argument of template() can only be given as a child or as a property',
    5: () => 'template() makes one element, and what changes in it is given in the arguments of the template',
    6: () => 'an argument of template() is given to an element that is not in the template',
    7: () => 'a computed reads itself',
    8: effect => 'an effect keeps running, it changes a signal that it reads: ' +
        `${name(effect)}\n${chain(effect).map(line => `    <- ${line}`).join('\n')}`,
    9: () => 'onCleanup() is called outside of mount(), computed() and effect()'
};

dev.explain = (code, details) => `lowrender: ${errors[code](details)}`;

/** Why the element looks the way it does: its live properties, how many times and because of what they have updated */
export function why(el) {
    let lines = [label(el)];
    for (let node of bindings.get(el) ?? []) {
        lines.push(`  ${name(node)}${inside(node)} ran ${runs.get(node)}x${node.dead ? ', will not run again' : ''}`);
        lines.push(...chain(node).map(line => `    <- ${line}`));
    }
    if (lines.length === 1) {
        lines.push('  nothing in this element can change');
    }
    return lines.join('\n');
}

/** Run the function and list everything that has updated because of it */
export function changes(fn) {
    flush();
    log = [];
    try {
        fn();
        flush();
        return log.join('\n') || 'nothing has updated';
    } finally {
        log = undefined;
    }
}

/**
 * Run the function and list what has taken the most time because of it: effects and computeds with their own time,
 * without the time of what they have run inside
 */
export function slowest(fn, limit = 10) {
    flush();
    costs = new Map();
    try {
        fn();
        flush();
        let list = [...costs].sort((a, b) => b[1][0] - a[1][0]);
        let total = list.reduce((sum, [, cost]) => sum + cost[0], 0);
        let count = list.reduce((sum, [, cost]) => sum + cost[1], 0);
        let ms = time => time.toFixed(1) + ' ms';
        return [
            `${ms(total)} in ${count} runs of ${list.length} effects and computeds`,
            ...list.slice(0, limit).map(([node, cost]) => `  ${ms(cost[0])}, ${cost[1]}x: ${title(node)}`)
        ].join('\n');
    } finally {
        costs = undefined;
    }
}
