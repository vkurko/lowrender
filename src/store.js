/**
 * Store: an object whose properties are read and written as usual, and are watched like signals.
 * It is for the state that many components share, where a signal per value would have to be passed everywhere.
 */
import {isSignal, signal} from './signals.js';

const KEYS = Symbol('keys');

/**
 * let state = store({count: 0, double: computed(() => state.count * 2)});
 * state.count++ updates everyone who has read state.count or state.double.
 *
 * - Only the properties of the object itself are watched, not what is inside their values
 * - A property that holds a signal or a computed is read and written as its value
 * - An array has one watcher for all its elements and its length: setting any element or changing the length
 *   updates everyone who has read any of them. What is inside an element is not watched
 */
export function store(target) {
    let whole = Array.isArray(target);
    let versions = new Map();
    let counter = 0;

    function version(prop) {
        let key = whole ? '' : prop;
        let result = versions.get(key);
        if (!result) {
            // The name is shown by dev mode
            versions.set(key, result = signal(0, whole ? 'array' : String(prop.description ?? prop)));
        }
        return result;
    }

    function changed(prop) {
        version(prop).value = ++counter;
    }

    // What is inherited, like the methods of an array, is not watched
    let own = (target, prop) => Object.hasOwn(target, prop) || !(prop in target);

    return new Proxy(target, {
        get(target, prop, receiver) {
            let value = Reflect.get(target, prop, receiver);
            if (isSignal(value)) {
                return value.value;
            }
            if (typeof prop === 'string' && own(target, prop)) {
                version(prop).value;
            }
            return value;
        },
        set(target, prop, value, receiver) {
            let current = target[prop];
            if (isSignal(current) && !isSignal(value)) {
                current.value = value;
                return true;
            }
            let added = !Object.hasOwn(target, prop);
            let result = Reflect.set(target, prop, value, receiver);
            if (whole || current !== value) {
                changed(prop);
            }
            if (added && !whole) {
                changed(KEYS);
            }
            return result;
        },
        deleteProperty(target, prop) {
            let had = Object.hasOwn(target, prop);
            let result = Reflect.deleteProperty(target, prop);
            if (had) {
                changed(prop);
                if (!whole) {
                    changed(KEYS);
                }
            }
            return result;
        },
        has(target, prop) {
            if (typeof prop === 'string' && own(target, prop)) {
                version(prop).value;
            }
            return prop in target;
        },
        ownKeys(target) {
            version(KEYS).value;
            return Reflect.ownKeys(target);
        }
    });
}
