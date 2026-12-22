# lowrender.js for coding agents

This file is the complete documentation. It is written for the agent that writes the code, read it before the first line.

lowrender.js is a small library for building user interfaces in the browser: widgets and embedded components.
There is no compiler, no virtual DOM and no build step. Components are functions that run once and return real DOM
elements, what changes is kept in signals, and only the attribute or the text that depends on a signal is updated.

What other libraries do in `componentDidMount` or `onMount` is `effect()` here.

Use it for a widget, a calendar, a form, a panel inside a page that something else renders.
Do not use it for a whole web site: there is no server rendering, no router, no animations (see "What is not here").

## Setup

```sh
npm install lowrender
```

```js no-run
import {signal, computed, effect, tags, when, each, mount} from 'lowrender';
```

While developing, import the dev mode first, before anything that creates signals. It reports mistakes with the place
in the code and adds two functions for debugging, see "Debugging". Do not import it in production.

```js no-run
import 'lowrender/dev';
```

Add this to the instructions of the project (CLAUDE.md, AGENTS.md) so that every agent reads this file:

```
Before writing code that uses lowrender, read node_modules/lowrender/AGENTS.md
```

## The rules

1. A component is a function that is called once. It creates signals and returns DOM elements. It never runs again.
2. What can change is a `signal()` or a `computed()`, and it is read as `x.value`.
   State shared by many components can be a `store()`, whose properties are read as usual: `state.count`.
3. **A property or a text that has to stay up to date is given as a function**: `class: () => open.value && 'open'`,
   `() => count.value`. A value given without a function is read once and never updates: `p(count.value)` shows
   the first value forever. This is not JSX, nothing re-renders. It is the most common mistake here.
   The exception is `on...`: a function there is an event handler.
4. Elements appear and disappear only through `when()`, `swap()` and `each()`.
5. Props that can change are passed as signals or as functions, not as values. There is no context: pass what is needed.
6. `effect()` runs when the DOM is up to date. Effects of what is nested in `when()`, `each()` and `swap()` run
   before the effects of the scope around them, so an effect can measure what is inside its scope.

```js
let {button, div, li, p, ul} = tags;

function Counter({step}) {
    let count = signal(0);
    let double = computed(() => count.value * 2);
    let history = signal([]);

    function add() {
        count.value += step;
        history.value = [...history.value, {id: history.value.length, value: count.value}];
    }

    return div({class: () => ['counter', count.value > 5 && 'high']},
        p('Count: ', () => count.value, ', double: ', () => double.value),
        button({onclick: add}, 'Add ', step),
        when(() => history.value.length,
            () => ul(each(() => history.value, item => item.id, item => li(() => item.value.value))),
            () => p('Nothing yet')
        )
    );
}

let remove = mount(document.body, () => Counter({step: 2}));
// remove() takes the elements away, stops the effects and runs the cleanups
```

## State

### signal(value, name?)

A value that can change. `x.value` reads it, `x.value = 1` writes it. Writing the same value does nothing.
The optional name is shown by dev mode.

```js
let count = signal(0);
count.value++;

let list = signal([1, 2]);
list.value = [...list.value, 3];   // a new array: changing the array in place is not seen
```

### computed(fn)

A value calculated from other values. It is calculated when it is read, and again only after something it has read
did change. It only calculates: do not change signals in it.

```js
let price = signal(10);
let quantity = signal(2);
let total = computed(() => price.value * quantity.value);
total.value;   // 20
```

### store(object)

An object for the state that is read all over the application, like options. Its properties are read and written as
usual and are watched like signals.

```js
let state = store({
    count: 0,
    items: store([]),
    double: computed(() => state.count * 2)
});

state.count++;         // updates everyone who has read state.count or state.double
state.items.push(1);   // updates everyone who has read an element or the length of state.items
```

- Only the properties of the object itself are watched, not what is inside their values. `state.user.name = 'x'`
  updates nobody. Either replace the object: `state.user = {...state.user, name: 'x'}`, or make it a store too:
  `user: store({name: ''})`.
- A property that holds a signal or a computed is read and written as its value: `state.double`, not `state.double.value`.
- An array has one watcher for all its elements and its length. What is inside an element is not watched. For a big
  array whose elements are changed in place, tell about the change with `list.length = list.length`.
- What is inherited is not watched: the methods of a class, what is in the prototype.
- Reading a property is the same as reading a signal: `let {count} = state` in a component reads it once.

### untrack(fn)

Reads signals without depending on them.

```js
let a = signal(1);
let b = signal(2);
let sum = computed(() => a.value + untrack(() => b.value));   // is calculated again only when a changes
```

## Effects

### effect(fn)

Runs after the DOM is updated, and again each time something it has read did change. Use it for what is outside of
the library: measuring elements, listeners on `window`, timers, requests, other libraries.
If the function returns a function, that is the cleanup: it is called before the next run and on removal.

```js
let {div} = tags;

function Clock() {
    let now = signal(new Date());
    effect(() => {
        let timer = setInterval(() => now.value = new Date(), 1000);
        return () => clearInterval(timer);
    });
    return div(() => now.value.toLocaleTimeString());
}

mount(document.body, Clock);
```

An effect that changes a signal that it has read runs again. After 100 runs in a row it is stopped with an error.

### onCleanup(fn)

Registers a function to call when the component is removed, or before the effect or the computed it is called in
runs again.

```js
let {div} = tags;

function Size() {
    let width = signal(window.innerWidth);
    let update = () => width.value = window.innerWidth;
    window.addEventListener('resize', update);
    onCleanup(() => window.removeEventListener('resize', update));
    return div('Width: ', () => width.value);
}

mount(document.body, Size);
```

### renderEffect(fn)

Like `effect()`, but it runs right away and then before the other effects. Properties and texts given as functions
are render effects. Use it only to update the DOM by hand; anything that needs the updated DOM is an `effect()`.

### flush() and tick()

Changes are applied together, in a microtask after the code that made them. `flush()` applies them right now,
`await tick()` waits until they are applied. Use them in tests and before measuring the DOM in an event handler.

```js
let {p} = tags;
let count = signal(0);
let el = p(() => count.value);
mount(document.body, () => el);

count.value = 5;
el.textContent;   // still '0'
flush();
el.textContent;   // '5'
```

## Elements

### tags

`tags.div(props?, ...children)` creates a real element. Take the tags you need: `let {div, span} = tags;`.
For SVG use `svgTags` the same way.

```js
let {a, div, span} = tags;
let {svg, circle} = svgTags;

let active = signal(false);
let el = div({class: 'card', id: 'main'},
    'Text, ',
    span({class: () => active.value ? 'on' : 'off'}, 'a child element'),
    a({href: '/more'}, ' and a link'),
    svg({viewBox: '0 0 8 8', width: 16}, circle({cx: 4, cy: 4, r: 3}))
);
mount(document.body, () => el);
```

The element is the result of the call, so there are no refs: keep it in a variable and use it.

**Props** is a plain object, the first argument. It can be left out.

| Prop | Value |
|---|---|
| `class` | A string, or an array: `['a', open && 'b', ['c']]`, falsy items are skipped |
| `style` | A string, or an object: `{color: 'red', '--size': '2px'}`. In an object, `null` removes a property; keep the same keys in each update |
| `on<event>` | A handler: `onclick: event => ...`. With options: `onscroll: [handler, {passive: true}]`. The name is the name of the DOM event in lower case. Handlers cannot be functions of signals: read the signals inside the handler |
| `value`, `checked`, `selected`, `indeterminate`, `muted`, `volume`, `currentTime`, `playbackRate`, `srcObject`, `scrollTop`, `scrollLeft`, `innerHTML`, `textContent` | Set as properties of the element |
| `'prop:name'` | Sets any other property: `'prop:myData': value` |
| anything else | An attribute. `null`, `undefined` and `false` remove it, `true` sets it empty. For `aria-*`, `true` and `false` are written as text |

Every prop except `on<event>` can be a function, then it is updated when what it reads changes.

**Children** are the rest of the arguments.

| Child | Result |
|---|---|
| a string, a number | Text |
| an element, the result of `when()`, `each()`, `swap()` | Inserted |
| an array | Each item |
| a function | Text that is updated: `() => count.value`. It must return text, not elements |
| `null`, `undefined`, `true`, `false` | Nothing |

### when(condition, content, otherwise?)

Shows `content()` while the condition is truthy, and `otherwise()` while it is not. The content is built again only
when the condition changes between truthy and falsy.

```js
let {button, div, p} = tags;
let open = signal(false);

mount(document.body, () => div(
    button({onclick: () => open.value = !open.value}, 'Toggle'),
    when(() => open.value, () => p('Open'), () => p('Closed'))
));
```

### swap(value, content)

Builds `content(value)` again each time the value changes. Use it to choose between several components.

```js
let {div, p} = tags;
let tab = signal('one');
let tabs = {one: () => p('First'), two: () => p('Second')};

mount(document.body, () => div(swap(() => tab.value, name => tabs[name]())));
tab.value = 'two';
```

### each(list, key, content)

A list of elements. `key(item, index)` returns what identifies the item: the element of an item with the same key is
kept and moved, not built again. `content(item, key, index)` is called once per key; `item` is a signal with the
item and `index` is a signal with its position.

```js
let {li, ul} = tags;
let users = signal([{id: 1, name: 'Ann'}, {id: 2, name: 'Bob'}]);

mount(document.body, () => ul(
    each(() => users.value, user => user.id, (user, id, index) =>
        li(() => `${index.value + 1}. ${user.value.name}`)
    )
));

users.value = [{id: 2, name: 'Bob'}, {id: 1, name: 'Anna'}];   // the two elements swap, the text of one updates
```

**The item is a signal, not the object itself**: write `user.value.name`, not `user.name`. `user.name` is
`undefined`, so it shows nothing and gives no error; dev mode warns: "the item of each() is a signal". The item is a signal because the element is kept when the
list gets another object with the same key, and has to show the new one.

For a list without identifiers use the index as the key: `each(() => list.value, (item, index) => index, ...)`.
Keys must be different, the same key twice is an error.

### template(content)

Only for what is created hundreds of times, like the rows of a long list. The content is built once, and the
function that `template()` returns copies it as a whole and sets only the arguments, which is faster than creating
the elements one by one. Everything else is written without it.

```js
let {a, li, span, ul} = tags;
let tasks = signal([{id: 1, title: 'Write'}, {id: 2, title: 'Test'}]);
let current = signal(1);

let Task = template((id, title, className, onclick) =>
    li({class: className},
        span({class: 'id'}, id),
        a({href: '#', onclick}, title)
    )
);

mount(document.body, () => ul(
    each(() => tasks.value, task => task.id, (task, id) => Task(
        id,
        () => task.value.title,
        () => current.value === id ? 'current' : '',
        () => current.value = id
    ))
));
```

The content of a template runs once, with placeholders instead of the arguments, so:

- An argument is only put in its place, as a child or as the value of a property. It cannot be used in
  an expression or a condition: not `'#' + id`, not `id ? a : b`, not `class: ['row', className]`. Calculate
  the value where the template is called and pass the result.
- Everything that differs between the copies or changes later is an argument: text, functions, handlers,
  `when()` and `each()`. A handler or a function written in the content itself is an error.
- The content returns one element.

An argument is the same as what is written in its place without a template: a value, a function that reads signals,
a handler, an element.

### mount(target, content)

Builds `content()` and appends it to the target. Returns a function that removes it.

## Patterns

### A component with props

Props that do not change are plain values. Props that change are signals or functions.

```js
let {div, h3, p} = tags;

// title never changes, text is a signal, highlighted is a function
function Card({title, text, highlighted}) {
    return div({class: () => ['card', highlighted() && 'highlighted']},
        h3(title),
        p(() => text.value)
    );
}

let text = signal('Hello');
let selected = signal(1);
mount(document.body, () => Card({title: 'First', text, highlighted: () => selected.value === 1}));
```

### A form

There is no two-way binding. Set the value and write it back in the handler.

```js
let {form, input, label, option, select} = tags;

function Form() {
    let name = signal('');
    let agree = signal(false);
    let color = signal('red');

    return form({onsubmit: event => event.preventDefault()},
        input({value: () => name.value, oninput: event => name.value = event.target.value}),
        label(
            input({type: 'checkbox', checked: () => agree.value, onchange: event => agree.value = event.target.checked}),
            ' I agree'
        ),
        select({value: () => color.value, onchange: event => color.value = event.target.value},
            option({value: 'red'}, 'Red'),
            option({value: 'blue'}, 'Blue')
        )
    );
}

mount(document.body, Form);
```

### Measuring the DOM

The element is a variable. Read its size in an `effect()`, which runs when the DOM is up to date.

```js
let {div} = tags;

function Box({text}) {
    let height = signal(0);
    let el = div(() => text.value);
    effect(() => {
        text.value;   // measure again when the text changes
        height.value = el.offsetHeight;
    });
    return [el, div('Height: ', () => height.value)];
}

mount(document.body, () => Box({text: signal('Some text')}));
```

### Loading data

```js
let {div} = tags;

function User({id}) {
    let user = signal();
    let failed = signal(false);

    effect(() => {
        let controller = new AbortController();
        user.value = undefined;
        failed.value = false;
        fetch(`/users/${id.value}.json`, {signal: controller.signal})
            .then(response => response.json())
            .then(data => user.value = data)
            .catch(error => failed.value = error.name !== 'AbortError');
        // The request of the previous id is cancelled when the id changes or the component is removed
        return () => controller.abort();
    });

    return div(
        when(() => failed.value, () => 'Could not load'),
        when(() => user.value, () => div(() => user.value.name), () => when(() => !failed.value, () => 'Loading'))
    );
}

mount(document.body, () => User({id: signal(1)}));
```

### Content from another library

Give the element to the other library in an `effect()` and remove what it made in the cleanup.

```js
let {div} = tags;

function Chart({data}) {
    let el = div({class: 'chart'});
    effect(() => {
        // Stands for a call of the other library
        let canvas = document.createElement('canvas');
        canvas.title = data.value.join();
        el.append(canvas);
        return () => canvas.remove();
    });
    return el;
}

mount(document.body, () => Chart({data: signal([1, 2, 3])}));
```

## Mistakes

| Wrong | Right | Why |
|---|---|---|
| `p(count.value)` | `p(() => count.value)` | Without a function the value is read once. Dev mode warns: "is read ... while the DOM is built" |
| `div({class: open.value && 'open'})` | `div({class: () => open.value && 'open'})` | The same |
| `let {count} = state` in a component, then `p(count)` | `p(() => state.count)` | Reading a property of a store is reading a signal |
| `p(() => open.value ? span('a') : span('b'))` | `when(() => open.value, () => span('a'), () => span('b'))` | A function among the children returns text. Error: "Use when(), swap() or each() for elements" |
| `div(count)` | `div(() => count.value)` | A signal is not a child. Error: "an object is given as a child" |
| `each(..., user => li(user.name))` | `each(..., user => li(() => user.value.name))` | The content of `each()` gets a signal with the item. `user.name` is `undefined` and shows nothing. Dev mode warns: "the item of each() is a signal" |
| `list.value.push(x)` | `list.value = [...list.value, x]` | A signal sees only a new value. Or keep the list in `store([])` |
| `state.user.name = 'x'` with `state = store({user: {...}})` | `state.user = {...state.user, name: 'x'}` | A store watches only its own properties |
| `Card({title: title.value})` for a title that changes | `Card({title})` and `() => title.value` inside | A value passed to a component is read once |
| `button({onclick: enabled.value ? save : null})` | `button({onclick: () => enabled.value && save()})` | Handlers are set once |
| `computed(() => { other.value = 1; ... })` | An `effect()` | A computed only calculates |
| `useState`, `useEffect`, `onMount`, `ref` | `signal`, `effect`, the element in a variable | They do not exist here |
| `template(id => li({id: 'row-' + id}))` | `template(id => li({id}))` and `Row('row-' + id)` | The content of a template runs once, without the values. Error: "an argument of template() can only be given as a child or as a property" |
| Reading `el.offsetHeight` right after `x.value = 1` | `flush()` first, or do it in an `effect()` | The DOM is updated in a microtask |

## Debugging

With `import 'lowrender/dev'` as the first import:

- mistakes from the table above are reported with the file and the line;
- `changes(fn)` runs the function and returns a text with everything that has updated and because of what;
- `why(element)` returns a text with the properties of the element that can update, how many times they did, and
  the chain of signals that has changed them last;
- `slowest(fn, limit = 10)` runs the function and returns a text with the effects and the computeds that have taken
  the most time, with their own time and the number of runs.

```js no-run
import {changes, slowest, why} from 'lowrender/dev';

console.log(changes(() => document.querySelector('.add').click()));
// p text (Counter.js:12) in App > Counter
//     <- signal "count" (Counter.js:5) set to 1 from 0 at Counter.js:30, on click of button.add

console.log(why(document.querySelector('.counter')));
// div.counter
//   class (Counter.js:10) in App > Counter ran 2x
//     <- signal "count" (Counter.js:5) set to 6 from 4 at Counter.js:30, by effect (Counter.js:28)

console.log(slowest(() => state.count++));
// 0.4 ms in 3 runs of 3 effects and computeds
//   0.3 ms, 1x: computed (Counter.js:7) in App > Counter
//   0.1 ms, 1x: p text (Counter.js:12) in App > Counter
```

How to read a line:

- `(Counter.js:12)` is where it was created, `in App > Counter` are the components it was created in, the
  outermost first. A component is a function whose name starts with a capital letter, so name components that way;
- a write ends with who has made it: `on click of button.add` is the event that was being handled and its element,
  `by effect (...)` is the effect that was running, `outside events and effects` is a timer, a promise or the code
  that runs when the page loads;
- the time in `slowest()` is the own time of an effect or a computed, without what it has run inside. Times
  under 0.1 ms are shown as 0.0: browsers round the clock.

When something does not update, call `why()` on the element. "nothing in this element can change" means that the
value was given without a function. When an action is slow, call `slowest()` with it.

## Tests

Components are plain functions that return elements, so a test mounts one, changes signals, calls `flush()` and
looks at the DOM. Any test runner with a DOM works.

```js
let {button, div} = tags;

function Toggle() {
    let on = signal(false);
    return button({onclick: () => on.value = !on.value}, () => on.value ? 'On' : 'Off');
}

let host = div();
let remove = mount(host, Toggle);
host.querySelector('button').click();
flush();
console.assert(host.textContent === 'On');
remove();
console.assert(host.childNodes.length === 0);
```

## The order of updates

1. A write to a signal marks what depends on it. Nothing runs yet.
2. In a microtask, or in `flush()`: first the properties, texts and blocks (`when`, `each`, `swap`) are updated, from
   the outside in, so a block removes its content before the content would update.
3. Then the effects run, from the inside out, and in the order of creation within one scope.
4. A change made by an effect is applied in the same pass.

A computed is calculated at most once per pass, and nobody sees a mix of old and new values.

## Error codes

The texts of the errors are in dev mode, without it an error has only its code: `lowrender: error 3`. Import
`lowrender/dev` to see the text with the details.

| Code | Error |
|---|---|
| 1 | A function among the children returns an element. Use `when()`, `swap()` or `each()` |
| 2 | An object is given as a child, usually a signal without `.value` |
| 3 | `each()` got the same key twice |
| 4 | An argument of `template()` is used not as a child or a property |
| 5 | `template()` does not make one element, or something in it can change without being an argument |
| 6 | An argument of `template()` is given to an element that is not in the template |
| 7 | A computed reads itself |
| 8 | An effect keeps running, it changes a signal that it reads |
| 9 | `onCleanup()` is called outside of `mount()`, `computed()` and `effect()` |

## What is not here

- Server rendering and hydration
- Animations and transitions
- Error boundaries: an error in an effect is thrown after the other effects have run
- Two-way bindings, scoped styles, context
- Event delegation
- A router, anything for forms or data, hot reloading that keeps the state

## Inside

How changes are propagated is the algorithm of [alien-signals](https://github.com/stackblitz/alien-signals), its core
is `src/system.js`. Everything else is in `src/signals.js`, `src/store.js`, `src/dom.js` and `src/dev.js`, about
1000 lines that can be read in one go.
