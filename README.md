# lowrender.js

A small library for building widgets in the browser. Components are functions that run once and return real DOM elements.
No compiler, no virtual DOM. Made for coding agents.

```js
import {computed, mount, signal, tags} from 'lowrender';
let {button, div, p} = tags;

function Counter() {
    let count = signal(0);
    let double = computed(() => count.value * 2);

    return div(
        p('Count: ', () => count.value, ', double: ', () => double.value),
        button({onclick: () => count.value++}, 'Add')
    );
}

mount(document.body, Counter);
```

- Less than 5 KB (brotli), no dependencies
- The whole API is 16 exports
- Updates only the attributes and texts that use the changed signal
- `why(element)` tells as text what has changed an element, and because of what

## Where it comes from

lowrender was written for [EventCalendar](https://vkurko.github.io/calendar/), a drag & drop event calendar with
resource and timeline views that is used on more than 70,000 websites.

Up to version 5 it was built with Svelte. Between Svelte 5.35 and 5.61 the runtime in its bundle grew from 9 to 16 KB,
and what the calendar did not use could not be left out.

By that time most of the code of the calendar was written with coding agents. A template language and a compiler save
typing for a person, but an agent does not need that. It needs code that runs as it is written, and an answer in text
when something goes wrong.

lowrender was made for these two reasons: it has only what a widget needs, and it hides nothing from the agent. Version
6 of the calendar runs on it.

| EventCalendar with all plugins | Version 5.24 on Svelte 5.61 | Version 6.0 on lowrender 0.4 |
|---|---|---|
| The bundle, JavaScript, brotli | 43.6 KB | 26.1 KB |
| Creating the month view with 800 events | 106 ms | 71 ms |
| Creating the week view with 800 events | 63 ms | 50 ms |
| Creating the timeline of a month with 800 events | 131 ms | 91 ms |
| Updating one event in the month view | 53 ms | 40 ms |

The time is for the first calendar on the page, from the click until it is painted. The 480 tests written for the Svelte
version passed on lowrender without changes.

## Made for coding agents

Dev mode answers as text: why did this update, and why did this not.

```js no-run
import {computed, mount, signal, tags, when} from 'lowrender';
let {div, p, span} = tags;

export let cart = signal([{name: 'Tea', price: 4}], 'cart');

function Cart() {
    let total = computed(() => cart.value.reduce((sum, item) => sum + item.price, 0));

    return div({class: () => ['cart', total.value > 10 && 'big']},
        p('Total: ', () => total.value),
        when(() => total.value > 10, () => span({class: 'note'}, 'Free delivery')),
        p({class: 'count'}, cart.value.length, ' items')
    );
}

mount(document.body, Cart);

export function addPot() {
    cart.value = [...cart.value, {name: 'Pot', price: 12}];
}
```

The last paragraph of the component has a mistake: the number of items is read once and will never update. With
`import 'lowrender/dev'` the library says so when the component is built, with the place and the fix:

```
lowrender: signal "cart" (Cart.js:4) is read at Cart.js:12 < Cart.js:16 while the DOM is built, so its changes
will not be seen. Read it in a function: () => x.value, or in untrack() if that is intended
```

`changes(fn)` runs a function and returns everything that has updated in the page, and because of what:

```
> changes(addPot)

p text (Cart.js:10) in Cart
    <- computed (Cart.js:7) changed
    <- signal "cart" (Cart.js:4) set to [{"name":"Tea","price":4},{"name":"Pot","price":12}] from [{"name":"Tea","price":4}] at Cart.js:19, outside events and effects
effect (Cart.js:11) in Cart
    <- computed (Cart.js:11) changed
    <- computed (Cart.js:7) changed
    <- signal "cart" (Cart.js:4) set to [{"name":"Tea","price":4},{"name":"Pot","price":12}] from [{"name":"Tea","price":4}] at Cart.js:19, outside events and effects
div.cart class (Cart.js:9) in Cart
    <- computed (Cart.js:7) changed
    <- signal "cart" (Cart.js:4) set to [{"name":"Tea","price":4},{"name":"Pot","price":12}] from [{"name":"Tea","price":4}] at Cart.js:19, outside events and effects
```

`why(element)` tells what can change in an element and what has changed it last:

```
> why(document.querySelector('.cart'))

div.cart.big
  class (Cart.js:9) in Cart ran 2x
    <- computed (Cart.js:7) changed
    <- signal "cart" (Cart.js:4) set to [{"name":"Tea","price":4},{"name":"Pot","price":12}] from [{"name":"Tea","price":4}] at Cart.js:19, outside events and effects

> why(document.querySelector('.count'))

p.count
  nothing in this element can change
```

Each line names the place in the code and the components it is in. A write says who has made it: an event with its
element (`on click of button.add`), an effect, or neither. `slowest(fn)` runs a function and lists the effects and
the computeds that have taken the most time.

The rest follows from the same idea:

- There is no compiler. The code that runs is the code that is written, and a line in a stack trace is a line in
  the source.
- There is one way to do each thing, and the whole API is 16 functions.
- Components run once. There are no re-renders, no rules about the order of hooks, no stale closures.
- The documentation is one file, [AGENTS.md](AGENTS.md), which comes with the package, and every example in it is
  run by the tests.

## Performance

The operations of [js-framework-benchmark](https://github.com/krausest/js-framework-benchmark), in milliseconds, December 2026.
[How it is measured](https://github.com/vkurko/lowrender/tree/main/benchmark)

| | lowrender 0.4 | Solid 2.0 | Svelte 5.63 | Preact 11.0 + Signals 2.3 | ArrowJS 1.0 | No library |
|---|---|---|---|---|---|---|
| Create 1,000 rows | 22.1 | 21.2 | 20.1 | 24.6 | 20.3 | 20.7 |
| Replace 1,000 rows | 23.5 | 23.3 | 23.9 | 28.9 | 26.7 | 21.5 |
| Update every 10th row | 11.1 | 11.9 | 12.6 | 11.8 | 12.9 | 10.6 |
| Select a row | 3.8 | 4.8 | 6.4 | 4.7 | 4.3 | 3.4 |
| Swap two rows | 13.8 | 13.5 | 14.2 | 15.5 | 14.1 | 11.7 |
| Remove a row | 10.5 | 12.5 | 12.4 | 11.3 | 10.8 | 11.3 |
| Create 10,000 rows | 214 | 209 | 219 | 258 | 233 | 197 |
| Append 1,000 rows to 1,000 | 25.9 | 24.8 | 25.3 | 28.3 | 26.5 | 24.8 |
| Clear 1,000 rows | 10.7 | 10.6 | 11.4 | 14.7 | 11.2 | 8.8 |
| The page with its JavaScript, brotli | 4.8 KB | 19.8 KB | 13.1 KB | 8.3 KB | 7.9 KB | 1.8 KB |

## Documentation

**[AGENTS.md](AGENTS.md)** is the complete documentation. It comes with the package, and its examples are run by the tests.
Tell your agent:

```
Before writing code that uses lowrender, read node_modules/lowrender/AGENTS.md
```

## When to use it

For a widget, a calendar, a form, a panel inside a page.

Not for a whole web site: there is no server rendering, no router, no animations.

## Development

- `npm run test:all` - everything below
- `npm test` - reactivity
- `npm run test:types` - the type definitions
- `npm run test:e2e` - the DOM and the examples of the documentation

## Credits

How changes are propagated is the algorithm of [alien-signals](https://github.com/stackblitz/alien-signals) by
Johnson Chu: `src/system.js` is its core, copied without changes. Scopes, the queues of effects and their order,
`store()`, the DOM and dev mode are built on top of it.

## License

MIT
