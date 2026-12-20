/**
 * DOM: real elements, created once. What can change is given as a function and is updated in place.
 */
import {Scope, computed, currentScope, renderEffect, signal, untrack} from './signals.js';

/** let {div, button} = tags; div({class: 'a'}, 'text') */
export const tags = new Proxy({}, {
    get: (_, name) => (...args) => createElement(document.createElement(name), args)
});

/** let {svg, path} = svgTags; svg({viewBox: '0 0 8 8'}, path({d: 'M0 0L8 8'})) */
export const svgTags = new Proxy({}, {
    get: (_, name) => (...args) => createElement(document.createElementNS('http://www.w3.org/2000/svg', name), args)
});

function createElement(el, children) {
    let props = isProps(children[0]) ? children.shift() : undefined;
    // The children go first: the value of a select needs its options
    append(el, children);
    for (let name in props) {
        let value = props[name];
        if (name.startsWith('on')) {
            if (Array.isArray(value)) {
                // A handler with the options of addEventListener(): [handler, {passive: true}]
                el.addEventListener(name.slice(2), value[0], value[1]);
            } else if (value) {
                el.addEventListener(name.slice(2), value);
            }
        } else if (typeof value === 'function') {
            renderEffect(() => setProp(el, name, value()), el, name);
        } else {
            setProp(el, name, value);
        }
    }
    return el;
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
    return value && Object.getPrototypeOf(value) === Object.prototype;
}

function setProp(el, name, value) {
    if (name === 'class') {
        value = Array.isArray(value) ? value.flat(Infinity).filter(Boolean).join(' ') : value;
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
    if (Array.isArray(child)) {
        for (let item of child) {
            append(parent, item);
        }
    } else if (typeof child === 'function') {
        let node = text();
        renderEffect(() => {
            let value = child();
            if (value instanceof Object) {
                throw new Error(
                    'lowrender: a function among the children returns text. Use when(), swap() or each() for elements'
                );
            }
            node.data = toText(value);
        }, parent, 'text');
        parent.append(node);
    } else if (child instanceof Node) {
        parent.append(child);
    } else if (child instanceof Object) {
        throw new Error('lowrender: an object is given as a child. Read the .value of a signal in a function: () => x.value');
    } else if (toText(child)) {
        parent.append(child);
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
    let node = fragment(scope.build(fn));
    if (!node.firstChild) {
        node.append(text());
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
    let blocks = new Map();
    renderEffect(() => {
        let values = [...list()];
        untrack(() => {
            let keys = values.map(key);
            let unique = new Set(keys);
            if (unique.size < keys.length) {
                throw new Error(
                    `lowrender: each() got the same key twice: ${String(keys.find((key, i) => keys.indexOf(key) < i))}`
                );
            }
            for (let [key, block] of blocks) {
                if (!unique.has(key)) {
                    remove(block);
                }
            }
            let next = new Map();
            let order = keys.map((key, i) => {
                let block = blocks.get(key);
                if (block) {
                    block.item.value = values[i];
                    block.was = block.at;
                    block.at = i;
                    if (block.index) {
                        block.index.value = i;
                    }
                } else {
                    let item = signal(values[i]);
                    block = {item, at: i, was: -1};
                    // Most lists do not need the index, so its signal is created when it is read
                    let index = {
                        get value() {
                            return (block.index ??= signal(block.at)).value;
                        }
                    };
                    Object.assign(block, render(new Scope(scope), () => content(item, key, index)));
                }
                next.set(key, block);
                return block;
            });
            blocks = next;
            // The blocks that keep their order stay, the others are put between them, from the last to the first
            let stay = increasing(order.map(block => block.was));
            let after = end;
            for (let i = order.length - 1; i >= 0; i--) {
                let {first, last} = order[i];
                if (!stay.has(i)) {
                    after.before(...nodesBetween(first, last));
                }
                after = first;
            }
        });
    });
    return result;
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
