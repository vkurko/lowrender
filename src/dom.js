/**
 * DOM: real elements, created once. What can change is given as a function and is updated in place.
 */
import {Scope, computed, currentScope, dev, fail, renderEffect, signal, untrack} from './signals.js';

/** let {div, button} = tags; div({class: 'a'}, 'text') */
export const tags = new Proxy({}, {
    get: (_, name) => (...args) => createElement(undefined, name, args)
});

/** let {svg, path} = svgTags; svg({viewBox: '0 0 8 8'}, path({d: 'M0 0L8 8'})) */
export const svgTags = new Proxy({}, {
    get: (_, name) => (...args) => createElement('http://www.w3.org/2000/svg', name, args)
});

function createElement(ns, name, args) {
    let props = isProps(args[0]) ? args[0] : undefined;
    let el = ns ? document.createElementNS(ns, name) : document.createElement(name);
    // The children go first: the value of a select needs its options
    for (let i = props ? 1 : 0; i < args.length; i++) {
        append(el, args[i]);
    }
    for (let name in props) {
        let value = props[name];
        if (slots !== undefined && value instanceof Slot) {
            slots.push({index: value.index, node: el, name, at: 0});
        } else {
            applyProp(el, name, value);
        }
    }
    return el;
}

function applyProp(el, name, value) {
    if (isEvent(name)) {
        listen(el, name, value);
    } else if (typeof value === 'function') {
        bindProp(el, name, value);
    } else {
        setProp(el, name, value);
    }
}

function isEvent(name) {
    return name.charCodeAt(0) === 111 && name.charCodeAt(1) === 110;
}

function listen(el, name, value) {
    if (Array.isArray(value)) {
        // A handler with the options of addEventListener(): [handler, {passive: true}]
        el.addEventListener(name.slice(2), value[0], value[1]);
    } else if (value) {
        el.addEventListener(name.slice(2), value);
    }
}

function bindProp(el, name, value) {
    renderEffect(() => setProp(el, name, value()), el, name);
}

function bindText(node, value, parent) {
    renderEffect(() => {
        let result = value();
        if (result instanceof Object) {
            throw fail(1);
        }
        node.data = toText(result);
    }, parent, 'text');
}

/**
 * What is set as a property of the element, everything else is set as an attribute. These either have no attribute
 * or their attribute is only the initial state. Any other property: 'prop:name'
 */
const PROPERTIES = new Set([
    'value', 'checked', 'selected', 'indeterminate', 'muted', 'volume', 'currentTime', 'playbackRate', 'srcObject',
    'scrollTop', 'scrollLeft', 'innerHTML', 'textContent'
]);

function isProps(value) {
    return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

function setProp(el, name, value) {
    if (name === 'class') {
        value = Array.isArray(value) ? value.flat(Infinity).filter(Boolean).join(' ') : value;
        if (typeof value === 'string' && el instanceof HTMLElement) {
            el.className = value;
            return;
        }
    } else if (name === 'style' && isProps(value)) {
        for (let prop in value) {
            el.style.setProperty(prop, value[prop] ?? '');
        }
        return;
    } else if (name === 'style') {
        // Unlike the attribute, it is allowed by a strict Content Security Policy
        el.style.cssText = value ?? '';
        return;
    } else if (PROPERTIES.has(name)) {
        // Not written when it is the same: writing the value of an input moves the cursor
        if (el[name] !== value) {
            el[name] = value ?? (name === 'value' || name === 'innerHTML' || name === 'textContent' ? '' : value);
        }
        return;
    } else if (name.startsWith('prop:')) {
        el[name.slice(5)] = value;
        return;
    }
    if (value == null || value === false && !name.startsWith('aria-')) {
        el.removeAttribute(name);
    } else {
        el.setAttribute(name, value === true && !name.startsWith('aria-') ? '' : value);
    }
}

function append(parent, child) {
    let type = typeof child;
    if (type === 'string') {
        if (child) {
            parent.appendChild(document.createTextNode(child));
        }
    } else if (type === 'number') {
        parent.appendChild(document.createTextNode(child));
    } else if (Array.isArray(child)) {
        for (let i = 0; i < child.length; i++) {
            append(parent, child[i]);
        }
    } else if (type === 'function') {
        let node = text();
        bindText(node, child, parent);
        parent.appendChild(node);
    } else if (child instanceof Node) {
        parent.appendChild(child);
    } else if (slots !== undefined && child instanceof Slot) {
        slots.push({index: child.index, node: parent.appendChild(text()), name: undefined, at: 0});
    } else if (child instanceof Object) {
        throw fail(2);
    } else if (toText(child)) {
        parent.appendChild(document.createTextNode(toText(child)));
    }
}

function toText(value) {
    return value == null || typeof value === 'boolean' ? '' : String(value);
}

function text() {
    return document.createTextNode('');
}

function fragment(...children) {
    let result = document.createDocumentFragment();
    append(result, children);
    return result;
}

/** Build the content in the scope and find its edges, which stay the same while the content changes */
function render(scope, fn) {
    let node = scope.build(fn);
    if (node instanceof Element) {
        // The usual case, it needs no fragment
        return {scope, node, first: node, last: node};
    }
    node = fragment(node);
    if (!node.firstChild) {
        node.appendChild(text());
    }
    return {scope, node, first: node.firstChild, last: node.lastChild};
}

function nodesBetween(first, last) {
    let nodes = [first];
    while (first !== last) {
        nodes.push(first = first.nextSibling);
    }
    return nodes;
}

function remove({scope, first, last}) {
    scope.dispose();
    for (let node of nodesBetween(first, last)) {
        node.remove();
    }
}

function update({item, index}, value, i) {
    item.value = value;
    index.set(i);
}

/** Build the content again each time the value changes: swap(() => view.value, View => View()) */
export function swap(value, content) {
    let start = text();
    let end = text();
    let result = fragment();
    result.append(start, end);
    let scope = currentScope();
    let current = computed(value);
    let block;
    renderEffect(() => {
        let value = current.value;
        if (block) {
            remove(block);
        }
        block = render(new Scope(scope), () => content(value));
        end.before(block.node);
    });
    return result;
}

/** when(() => open.value, () => Popup(), () => Closed()) */
export function when(condition, content, otherwise) {
    return swap(() => !!condition(), condition => condition ? content() : otherwise?.());
}

/**
 * each(() => events.value, event => event.id, (event, id, index) => li(() => event.value.title))
 * The content gets the signal with the item, its key and the signal with its index.
 * The key is (item, index) => index for a list without keys
 */
export function each(list, key, content) {
    let start = text();
    let end = text();
    let result = fragment();
    result.append(start, end);
    let scope = currentScope();
    let keys = [];
    let blocks = [];
    renderEffect(() => {
        let values = [...list()];
        untrack(() => {
            let prevKeys = keys;
            let prevBlocks = blocks;
            let nextKeys = values.map(key);
            let {length} = nextKeys;
            let less = prevKeys.length - length;
            if (length && less >= 0) {
                // The usual case, nothing is added or moved: the start and the end of the list are the same
                let from = 0;
                let to = length;
                while (from < to && nextKeys[from] === prevKeys[from]) {
                    from++;
                }
                while (to > from && nextKeys[to - 1] === prevKeys[to - 1 + less]) {
                    to--;
                }
                if (from === to) {
                    let gone = blocks.splice(from, less);
                    keys = nextKeys;
                    gone.forEach(remove);
                    blocks.forEach((block, i) => update(block, values[i], i));
                    return;
                }
            }
            let unique = new Set(nextKeys);
            if (unique.size < length) {
                throw fail(3, nextKeys);
            }
            let places = new Map();
            let gone = [];
            prevKeys.forEach((key, i) => unique.has(key) ? places.set(key, i) : gone.push(prevBlocks[i]));
            if (gone.length > 1 && !places.size) {
                // Nothing stays: all the nodes are removed at once
                for (let block of gone) {
                    block.scope.dispose();
                }
                let range = document.createRange();
                range.setStartAfter(start);
                range.setEndBefore(end);
                range.deleteContents();
            } else {
                gone.forEach(remove);
            }
            let was = [];
            let nextBlocks = nextKeys.map((key, i) => {
                let place = places.get(key);
                let block;
                if (place === undefined) {
                    let item = signal(values[i]);
                    let index = new Index(i);
                    // Dev mode watches how the item is read
                    let given = dev.item ? dev.item(item) : item;
                    block = render(new Scope(scope), () => content(given, key, index));
                    block.item = item;
                    block.index = index;
                } else {
                    block = prevBlocks[place];
                    update(block, values[i], i);
                }
                was[i] = place ?? -1;
                return block;
            });
            keys = nextKeys;
            blocks = nextBlocks;
            // The blocks that keep their order stay, the others are put between them, from the last to the first
            let stay = increasing(was);
            let after = end;
            for (let i = length - 1; i >= 0; i--) {
                let {node, first, last} = blocks[i];
                if (was[i] < 0) {
                    // A new block, its nodes are still together
                    after.parentNode.insertBefore(node, after);
                } else if (!stay.has(i)) {
                    after.before(...nodesBetween(first, last));
                }
                after = first;
            }
        });
    });
    return result;
}

// The places for the arguments of the template that is being made
let slots;

/** Stands for an argument while the template is made */
class Slot {
    constructor(index) {
        this.index = index;
    }

    [Symbol.toPrimitive]() {
        throw fail(4);
    }
}

/**
 * For what is created many times. The content is built once, and each call copies it as a whole and sets only
 * the arguments, which is faster than creating the elements one by one:
 * let Row = template((id, title, onclick) => tr(td({class: 'id'}, id), td(a({onclick}, title))));
 * Row(5, () => item.value.title, open)
 * An argument is given as a child or as a property, and everything that differs or changes is an argument
 */
export function template(content) {
    let prev = slots;
    let holes = slots = [];
    let scope = new Scope(null);
    let root;
    try {
        root = scope.build(() => content(...Array.from({length: content.length}, (_, i) => new Slot(i))));
    } finally {
        slots = prev;
    }
    if (scope.owned || !(root instanceof Element)) {
        scope.dispose();
        throw fail(5);
    }
    // The step that leads to each node that is needed: from its parent or from the node before it
    let nodes = [root];
    let from = [0];
    let first = [false];
    let find = node => {
        let at = nodes.indexOf(node);
        if (!node) {
            throw fail(6);
        }
        if (at < 0) {
            let before = node.previousSibling;
            let source = find(before ?? node.parentNode);
            at = nodes.push(node) - 1;
            from[at] = source;
            first[at] = !before;
        }
        return at;
    };
    for (let hole of holes) {
        hole.at = find(hole.node);
        hole.node = undefined;
    }
    nodes = undefined;
    return (...args) => {
        let copy = [root.cloneNode(true)];
        for (let i = 1; i < from.length; i++) {
            copy[i] = first[i] ? copy[from[i]].firstChild : copy[from[i]].nextSibling;
        }
        for (let i = 0; i < holes.length; i++) {
            let {index, at, name} = holes[i];
            let node = copy[at];
            let value = args[index];
            if (name !== undefined) {
                applyProp(node, name, value);
            } else if (typeof value === 'function') {
                bindText(node, value, node.parentNode);
            } else if (value instanceof Object) {
                node.replaceWith(fragment(value));
            } else {
                node.data = toText(value);
            }
        }
        return copy[0];
    };
}

/** The index of an item. Most lists do not need it, so its signal is created when it is read */
class Index {
    constructor(at) {
        this.at = at;
        this.signal = undefined;
    }

    get value() {
        return (this.signal ??= signal(this.at)).value;
    }

    set(at) {
        this.at = at;
        if (this.signal) {
            this.signal.value = at;
        }
    }
}

/** The positions of a longest increasing run in the list, negative numbers are skipped */
function increasing(list) {
    let tails = [];
    let prev = [];
    list.forEach((value, i) => {
        if (value >= 0) {
            let lo = 0;
            let hi = tails.length;
            while (lo < hi) {
                let mid = (lo + hi) >> 1;
                if (list[tails[mid]] < value) {
                    lo = mid + 1;
                } else {
                    hi = mid;
                }
            }
            prev[i] = lo ? tails[lo - 1] : -1;
            tails[lo] = i;
        }
    });
    let result = new Set();
    for (let i = tails.length ? tails.at(-1) : -1; i >= 0; i = prev[i]) {
        result.add(i);
    }
    return result;
}

/** Returns a function that removes the content */
export function mount(target, content) {
    let block = render(new Scope(null), content);
    target.append(block.node);
    return () => remove(block);
}
