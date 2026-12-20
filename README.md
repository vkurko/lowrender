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
- The whole API is 15 exports
- Updates only the attribute or the text that has changed
- `why(element)` tells as text what has changed an element and because of which signal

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
