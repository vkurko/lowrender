# lowrender.js

A small library for building widgets and embedded interfaces in the browser. No compiler, no virtual DOM, no build
step: components are functions that run once and return real DOM elements, state is kept in signals, and only what
depends on a changed signal is updated.

It is made to be written and debugged by coding agents: one way to do each thing, nothing hidden by a compiler,
mistakes reported with the fix, and debugging as text.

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

- About 4 KB (brotli), no dependencies
- The whole API is 16 exports
- Updates only the attribute or the text that has changed
- `why(element)` tells as text what has changed an element, because of which signal and who has written it

## Where it comes from

lowrender was written for [EventCalendar](https://vkurko.github.io/calendar/), a drag & drop event calendar with
resource and timeline views that is used on over 70,000 websites.

The calendar was built with Svelte. Over the last versions of Svelte the runtime that comes with every compiled
component grew from 9 to 16 KB in the bundle of the calendar, while the code of the calendar stayed the same, and
there was no way to leave out what the calendar did not use. At the same time most of the new code of the calendar
started to be written with coding agents, which need a template language and a compiler much less than a person does.

So the calendar was moved to a runtime of its own, with only what a widget needs. That runtime is this library.
Version 6 of EventCalendar runs on it:

| EventCalendar with all plugins | On Svelte 5.61 | On lowrender |
|---|---|---|
| The bundle, JavaScript, brotli | 43.6 KB | 26.2 KB |
| Creating the week view with 800 events | 59 ms | 30 ms |
| Creating the month view with 800 events | 49 ms | 25 ms |
| Updating one event | 27 ms | 25 ms |
| Destroying the calendar | 4.3 ms | 1.3 ms |

The 480 tests of the calendar, written for the Svelte version, pass on lowrender without changes. So this is not
a demo: the library is as large as a real application of that size needed it to be, and not larger.

## Made for coding agents

An agent does not look at the page, it reads text. In dev mode the library answers in text the two questions that
take the most time when something is wrong: why did this update, and why did this not.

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

The operations of [js-framework-benchmark](https://github.com/krausest/js-framework-benchmark), in milliseconds.
The implementations of the other libraries are taken from that project without changes.

| | lowrender 0.2 | lowrender 0.2 with `template()` | Solid 2.0 | Svelte 5.62 | Preact 11 + Signals | VanJS 1.5 | ArrowJS 1.0 | No library |
|---|---|---|---|---|---|---|---|---|
| Create 1,000 rows | 17.2 | 16.2 | 16.4 | 16.3 | 18.6 | 16.9 | 13.1 | 12.7 |
| Replace 1,000 rows | 16.1 | 15.2 | 15.6 | 16.3 | 21.8 | 22.6 | 21.1 | 16.4 |
| Update every 10th row | 1.8 | 1.8 | 1.9 | 2.1 | 2.1 | 7.9 | 1.9 | 1.6 |
| Select a row | 0.7 | 0.6 | 0.6 | 0.7 | 1.0 | 6.1 | 0.5 | 0.4 |
| Swap two rows | 2.3 | 2.2 | 2.2 | 2.2 | 2.9 | 1.8 | 2.0 | 1.5 |
| Remove a row | 2.2 | 2.3 | 2.1 | 2.0 | 3.6 | 9.1 | 2.1 | 1.8 |
| Create 10,000 rows | 177 | 166 | 167 | 166 | 216 | 201 | 173 | 146 |
| Append 1,000 rows to 1,000 | 16.8 | 16.1 | 15.3 | 15.0 | 19.9 | 23.8 | 19.2 | 17.3 |
| Clear 1,000 rows | 1.7 | 1.7 | 1.8 | 2.0 | 3.0 | 1.7 | 1.9 | 1.4 |
| The page, JavaScript, brotli | 4.3 KB | 4.6 KB | 21.0 KB | 14.3 KB | 8.3 KB | 1.7 KB | 7.0 KB | 1.4 KB |

Solid and Svelte have a compiler that turns the markup of a row into a template, and a row is created as a copy of
it. Without a compiler lowrender creates the elements one by one, which is about 5% slower for a thousand rows.
For such places there is `template()`: the row is written the same way, is built once and is copied after that.
With it lowrender creates rows as fast as the compiled frameworks, and updates them at the same speed in both cases.

These are not the official results of that benchmark. Each number is the median of 10 runs in headless Chromium,
each in a new page after the warm-up of the benchmark, from the click to the end of the layout: script, style and
layout, without painting and without CPU throttling.

## Documentation

**[AGENTS.md](AGENTS.md)** is the complete documentation: the rules, the API, patterns, typical mistakes, debugging.
It is written for the agent that writes the code, and it is in the package. Tell your agent to read it:

```
Before writing code that uses lowrender, read node_modules/lowrender/AGENTS.md
```

Every example in it is run by the tests of the library.

## When to use it

For a widget, a calendar, a form, a panel inside a page.

Not for a whole web site: there is no server rendering, no router, no animations. The list of what is missing is
at the end of AGENTS.md.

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
