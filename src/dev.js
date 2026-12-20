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
const warned = new Set();
let log;

/** The lines of the user code that are being executed, the innermost first */
function place(depth = 1) {
    let result = [];
    let limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 30;
    let lines = new Error().stack.split('\n');
    Error.stackTraceLimit = limit;
    for (let line of lines) {
        let [, url, row] = line.match(/((?:https?|file):\/\/.+?):(\d+):\d+\)?$/) ?? [];
        if (url && !url.startsWith(own)) {
            result.push(`${url.replace(/[?#].*/, '').split('/').slice(-2).join('/')}:${row}`);
            if (result.length === depth) {
                break;
            }
        }
    }
    return result.join(' < ') || 'unknown place';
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

/** A signal or a computed, not an effect */
function isSource(node) {
    return 'version' in node;
}

function chain(node) {
    let result = [];
    let cause;
    while (cause = causes.get(node)) {
        let write = writes.get(cause);
        result.push(`${name(cause)}${write ? ` set to ${write.value} from ${write.from} at ${write.at}` : ' changed'}`);
        node = cause;
    }
    return result;
}

function label(el) {
    let className = el.getAttribute?.('class');
    return (el.localName ?? 'node') + (className ? '.' + className.trim().split(/\s+/).join('.') : '');
}

dev.create = (node, name) => {
    if (name) {
        names.set(node, name);
    }
    places.set(node, place());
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
    writes.set(signal, {value: show(value), from: show(signal.pending), at: place(3)});
};

dev.run = node => {
    // The first of what it has read that did change
    let list = read.get(node) ?? [];
    let cause = list[list.findIndex((dep, i) => i % 2 === 0 && dep.version !== list[i + 1])];
    causes.set(node, cause);
    runs.set(node, (runs.get(node) ?? 0) + 1);
    if (log && cause && !isSource(node)) {
        log.push(`${node.el ? label(node.el) + ' ' : ''}${name(node)}\n${chain(node).map(line => `    <- ${line}`).join('\n')}`);
    }
};

dev.ran = node => {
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

dev.describe = effect => `: ${name(effect)}\n${chain(effect).map(line => `    <- ${line}`).join('\n')}`;

/** Why the element looks the way it does: its live properties, how many times and because of what they have updated */
export function why(el) {
    let lines = [label(el)];
    for (let node of bindings.get(el) ?? []) {
        lines.push(`  ${name(node)} ran ${runs.get(node)}x${node.dead ? ', will not run again' : ''}`);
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
