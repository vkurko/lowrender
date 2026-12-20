/**
 * Reactivity: signal, computed, effect.
 *
 * How changes are propagated is the algorithm of alien-signals, see system.js: a write marks everything that depends
 * on the signal as possibly stale, nothing is calculated at that moment. A node that is possibly stale checks its
 * dependencies when it is read (computed) or when its turn comes (effect), and runs again only if one of them did
 * change.
 *
 * What is here on top of it: scopes that own what is created in them and remove it all together, two queues of
 * effects with their order, and the hooks of dev mode.
 */
import {createReactiveSystem} from './system.js';

// Filled by dev.js, the hooks are not called in production
export const dev = {};

// Flags of a node, see ReactiveFlags in system.js
const MUTABLE = 1;    // has a value that others depend on
const WATCHING = 2;   // an effect that waits for changes and is not in a queue
const RUNNING = 4;
const RECURSED = 8;
const DIRTY = 16;
const PENDING = 32;   // possibly stale

let owner = null;        // the scope that new nodes belong to
let active;              // the computed or the effect that is running and collects its dependencies
let building = false;    // the DOM is being built, reads are not tracked
let ids = 0;
let cycle = 0;
let runDepth = 0;        // effects that are running

const {link, unlink, propagate, checkDirty, shallowPropagate} = createReactiveSystem({
    update: node => node.update(),
    notify(effect) {
        effect.flags &= ~WATCHING;
        enqueue(effect);
    },
    // A computed that nobody watches does not watch its dependencies either, so it is not kept in memory by them
    unwatched(node) {
        if (node.depsTail !== undefined) {
            release(node);
        }
    }
});

/** Owns nodes, nested scopes and cleanups, and disposes them all together */
export class Scope {
    constructor(parent = owner) {
        // A parent is always older than its children
        this.id = ++ids;
        this.parent = parent;
        this.depth = parent ? parent.depth + 1 : 0;
        this.owned = null;
        this.dead = false;
        parent?.own(this);
    }

    own(item) {
        (this.owned ??= new Set()).add(item);
    }

    build(fn) {
        return run(fn, this, undefined, true);
    }

    reset() {
        let {owned} = this;
        if (owned) {
            this.owned = null;
            for (let item of owned) {
                item instanceof Scope ? item.dispose() : run(item, null, undefined, false);
            }
        }
    }

    dispose() {
        if (!this.dead) {
            this.dead = true;
            this.parent?.owned?.delete(this);
            this.reset();
        }
    }
}

class Signal {
    constructor(value, name) {
        this.current = value;
        this.pending = value;
        this.subs = undefined;
        this.subsTail = undefined;
        this.flags = MUTABLE;
        this.version = 0;
        dev.create?.(this, name);
    }

    get value() {
        if (this.flags & DIRTY && this.update()) {
            let {subs} = this;
            if (subs !== undefined) {
                shallowPropagate(subs);
            }
        }
        track(this);
        return this.current;
    }

    set value(value) {
        if (!Object.is(value, this.pending)) {
            dev.write?.(this, value, active);
            this.pending = value;
            this.version++;
            this.flags = MUTABLE | DIRTY;
            let {subs} = this;
            if (subs !== undefined) {
                propagate(subs, runDepth > 0);
            }
        }
    }

    /** A value that is set and then set back before anyone reads it is not a change */
    update() {
        this.flags = MUTABLE;
        return !Object.is(this.current, this.current = this.pending);
    }
}

class Computed extends Scope {
    constructor(fn) {
        super();
        this.fn = fn;
        this.current = undefined;
        this.failed = false;
        this.subs = undefined;
        this.subsTail = undefined;
        this.deps = undefined;
        this.depsTail = undefined;
        this.flags = 0;
        this.version = 0;
        this.released = undefined;
        dev.create?.(this);
    }

    get value() {
        if (this.dead) {
            // Its scope is gone, so there is nothing to keep up to date
            return this.fn();
        }
        let {flags} = this;
        if (flags & RUNNING) {
            throw new Error('lowrender: a computed reads itself');
        }
        if (
            flags & DIRTY ? !this.valid() :
            flags & PENDING ? checkDirty(this.deps, this) || (this.flags = flags & ~PENDING, false) : !flags
        ) {
            if (this.update() && flags) {
                let {subs} = this;
                if (subs !== undefined) {
                    shallowPropagate(subs);
                }
            }
        }
        if (active !== undefined) {
            link(this, active, cycle);
        } else {
            if (building) {
                dev.buildRead?.(this);
            }
            if (this.parent === null && this.subs === undefined && this.depsTail !== undefined) {
                // Nothing will ever remove it, so it must not stay with its dependencies
                release(this);
            }
        }
        if (this.failed) {
            throw this.current;
        }
        return this.current;
    }

    /** Whether the value is still right after the dependencies were released: nothing of what it has read did change */
    valid() {
        let {released} = this;
        if (released === undefined || active !== undefined) {
            // It has to run to watch its dependencies again
            return false;
        }
        for (let i = 0; i < released.length; i += 2) {
            let dep = released[i];
            if (dep.fn !== undefined) {
                try {
                    dep.value;
                } catch {
                    // Its version tells whether it is another error
                }
            }
            if (dep.version !== released[i + 1]) {
                return false;
            }
        }
        return true;
    }

    update() {
        this.reset();
        dev.run?.(this);
        this.released = undefined;
        this.depsTail = undefined;
        this.flags = MUTABLE | RUNNING;
        let prevOwner = owner;
        let prevActive = active;
        let prevBuilding = building;
        owner = active = this;
        building = false;
        let value;
        let failed = false;
        try {
            ++cycle;
            value = this.fn();
        } catch (error) {
            value = error;
            failed = true;
        }
        owner = prevOwner;
        active = prevActive;
        building = prevBuilding;
        this.flags &= ~RUNNING;
        purge(this);
        let changed = failed || this.failed || !this.version || !Object.is(value, this.current);
        this.current = value;
        this.failed = failed;
        if (changed) {
            this.version++;
        }
        dev.ran?.(this);
        return changed;
    }

    dispose() {
        super.dispose();
        unlinkAll(this);
        this.flags = 0;
    }
}

class Effect extends Scope {
    constructor(fn, queue, el, what) {
        super();
        this.fn = fn;
        this.queue = queue;
        this.el = el;
        this.what = what;
        this.deps = undefined;
        this.depsTail = undefined;
        this.flags = DIRTY;
        this.flushed = 0;
        this.runs = 0;
        dev.create?.(this);
    }

    /** Run if something of what it has read did change */
    refresh() {
        let {flags} = this;
        if (this.dead) {
            return;
        }
        if (flags & DIRTY || flags & PENDING && checkDirty(this.deps, this)) {
            this.run();
        } else {
            this.flags = WATCHING;
        }
    }

    run() {
        this.reset();
        dev.run?.(this);
        this.depsTail = undefined;
        this.flags = WATCHING | RUNNING;
        let prevOwner = owner;
        let prevActive = active;
        let prevBuilding = building;
        owner = active = this;
        building = false;
        let cleanup;
        try {
            ++cycle;
            ++runDepth;
            cleanup = this.fn();
        } finally {
            --runDepth;
            owner = prevOwner;
            active = prevActive;
            building = prevBuilding;
            this.flags &= ~RUNNING;
            purge(this);
            dev.ran?.(this);
        }
        if (typeof cleanup === 'function') {
            this.own(cleanup);
        } else if (this.deps === undefined && !this.owned) {
            // Nothing can make it run again
            this.dispose();
            return;
        }
        if (this.flags & (PENDING | DIRTY)) {
            // It has changed what it had read, so it runs again
            this.flags &= ~(RECURSED | WATCHING);
            enqueue(this);
        }
    }

    dispose() {
        super.dispose();
        unlinkAll(this);
        this.flags = 0;
    }
}

function run(fn, newOwner, newActive, newBuilding) {
    let prevOwner = owner;
    let prevActive = active;
    let prevBuilding = building;
    owner = newOwner;
    active = newActive;
    building = newBuilding;
    try {
        return fn();
    } finally {
        owner = prevOwner;
        active = prevActive;
        building = prevBuilding;
    }
}

function track(source) {
    if (active !== undefined) {
        link(source, active, cycle);
    } else if (building) {
        dev.buildRead?.(source);
    }
}

/** Remove the dependencies that were not read in the last run */
function purge(sub) {
    let {depsTail} = sub;
    let dep = depsTail !== undefined ? depsTail.nextDep : sub.deps;
    while (dep !== undefined) {
        dep = unlink(dep, sub);
    }
}

function unlinkAll(sub) {
    let dep = sub.depsTail;
    while (dep !== undefined) {
        let prev = dep.prevDep;
        unlink(dep, sub);
        dep = prev;
    }
}

/** Stop watching the dependencies of the computed, and remember their versions to see later if they did change */
function release(computed) {
    let released;
    if (!(computed.flags & (DIRTY | PENDING))) {
        // Its value is up to date, so it is right for these versions
        released = [];
        for (let dep = computed.deps; dep !== undefined; dep = dep.nextDep) {
            released.push(dep.dep, dep.dep.version);
        }
    }
    computed.released = released;
    computed.flags = MUTABLE | DIRTY;
    unlinkAll(computed);
}

/**
 * Effects that update the DOM go first, from the outside in: a block removes its content before the content
 * updates. Then the effects that need the updated DOM, from the inside out: the content of when(), each() and
 * swap() runs its effects before the scope they are in, so that it can measure what they have rendered.
 * Effects of the same scope run in the order they were created
 */
let renderQueue = createQueue((a, b) => a.id - b.id);
let effectQueue = createQueue((a, b) => {
    let x = a;
    let y = b;
    while (x.depth > y.depth) {
        x = x.parent;
    }
    while (y.depth > x.depth) {
        y = y.parent;
    }
    if (x === y) {
        // One is inside the other
        return b.depth - a.depth;
    }
    while (x.parent !== y.parent) {
        x = x.parent;
        y = y.parent;
    }
    // An effect of the scope goes after the nested scopes
    return (x === a) - (y === b) || x.id - y.id;
});
let scheduled = false;
let flushing = false;
let flushes = 0;

/**
 * Effects that wait for their turn, from head to tail. They mostly come in the right order, so sorting is rarely
 * needed. The array is not shortened, as it would be allocated again by the next effect
 */
function createQueue(order) {
    return {order, items: [], head: 0, tail: 0, sorted: true};
}

function enqueue(effect) {
    let {queue} = effect;
    let {items, tail} = queue;
    if (queue.sorted && tail > queue.head && queue.order(items[tail - 1], effect) > 0) {
        queue.sorted = false;
    }
    items[tail] = effect;
    queue.tail = tail + 1;
    if (!scheduled) {
        // One microtask is enough until it comes, however many times flush() is called before that
        scheduled = true;
        queueMicrotask(scheduledFlush);
    }
}

function take(queue) {
    let {items, head, tail} = queue;
    if (head === tail) {
        queue.head = queue.tail = 0;
        return;
    }
    if (!queue.sorted) {
        let rest = items.slice(head, tail).sort(queue.order);
        for (let i = 0; i < rest.length; i++) {
            items[head + i] = rest[i];
        }
        queue.sorted = true;
    }
    queue.head = head + 1;
    let effect = items[head];
    items[head] = undefined;
    return effect;
}

function scheduledFlush() {
    scheduled = false;
    flush();
}

/** Run everything that waits for its turn right now */
export function flush() {
    if (flushing) {
        return;
    }
    flushing = true;
    let id = ++flushes;
    let errors;
    let effect;
    while (effect = take(renderQueue) ?? take(effectQueue)) {
        if (effect.flushed !== id) {
            effect.flushed = id;
            effect.runs = 0;
        }
        if (++effect.runs > 100) {
            for (let queue of [renderQueue, effectQueue]) {
                let waiting;
                while (waiting = take(queue)) {
                    waiting.flags |= WATCHING;
                }
            }
            effect.flags |= WATCHING;
            (errors ??= []).unshift(new Error(
                `lowrender: an effect keeps running, it changes a signal that it reads${dev.describe?.(effect) ?? ''}`
            ));
            break;
        }
        try {
            effect.refresh();
        } catch (error) {
            // The other effects still have to run
            (errors ??= []).push(error);
        }
    }
    flushing = false;
    if (errors) {
        throw errors[0];
    }
}

/** Resolves when the DOM is up to date */
export function tick() {
    return Promise.resolve().then(flush);
}

export function isSignal(value) {
    return value instanceof Signal || value instanceof Computed;
}

/** The name is shown by dev mode, it is needed only when many signals are created in the same line */
export function signal(value, name) {
    return new Signal(value, name);
}

export function computed(fn) {
    return new Computed(fn);
}

/** Runs after the DOM is updated. The returned function is called before the next run and on removal */
export function effect(fn) {
    enqueue(new Effect(fn, effectQueue));
}

/** Runs right away, and then before the DOM is updated */
export function renderEffect(fn, el, what) {
    new Effect(fn, renderQueue, el, what).refresh();
}

/** Read signals without depending on them */
export function untrack(fn) {
    return run(fn, owner, undefined, false);
}

export function onCleanup(fn) {
    if (!owner) {
        throw new Error('lowrender: onCleanup() is called outside of mount(), computed() and effect()');
    }
    owner.own(fn);
}

export function currentScope() {
    return owner;
}
