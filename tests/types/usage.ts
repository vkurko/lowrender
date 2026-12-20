// The type definitions against the ways the library is used. Checked by tsc, not run
import {computed, each, effect, flush, mount, onCleanup, renderEffect, signal, store, svgTags, swap, tags, template, tick,
    untrack, when} from 'lowrender';
import {changes, why} from 'lowrender/dev';

let {button, div, input, li, ul} = tags;
let {svg, circle} = svgTags;

let count = signal(0);
let name = signal<string>('', 'name');
let double = computed(() => count.value * 2);
let total: number = double.value + count.value;
// @ts-expect-error a computed cannot be written
double.value = 1;
// @ts-expect-error the type of the value is kept
count.value = 'text';

let state = store({count: 0, double: computed(() => 2), name, items: store([1, 2])});
let unwrapped: number = state.double + state.count + state.items.length;
state.name = 'text';
// @ts-expect-error
state.count = 'text';

effect(() => { count.value; });
effect(() => () => {});
renderEffect(() => {});
onCleanup(() => {});
let untracked: number = untrack(() => count.value);
flush();
tick().then(() => {});

let el: HTMLDivElement = div({class: ['a', count.value > 1 && 'b'], style: {color: 'red', '--x': null}},
    'text', 1, null, false, () => count.value,
    button({onclick: event => event.clientX, disabled: () => !count.value, 'aria-pressed': true}, 'Add'),
    input({value: () => name.value, oninput: event => name.value = (event.target as HTMLInputElement).value,
        onscroll: [() => {}, {passive: true}]}),
    svg({viewBox: '0 0 8 8'}, circle({r: 3})),
    when(() => count.value, () => 'yes', () => div()),
    swap(() => count.value, value => String(value.toFixed())),
    ul(each(() => [{id: 1, title: 'a'}], item => item.id, (item, key, index) => li(() => item.value.title + index.value)))
);
let Row = template((id: number, title: () => string, onclick: (event: MouseEvent) => void, more: Node) =>
    li({class: 'row', onclick}, id, div(title), more));
let row: HTMLLIElement = Row(1, () => name.value, event => event.clientX, when(() => count.value, () => 'yes'));
// @ts-expect-error the arguments of a template have the types of its content
Row('1', () => name.value, () => {}, div());
let remove: () => void = mount(document.body, () => el);
// @ts-expect-error an object is not a child
div({}, {});
let text: string = why(el) + changes(() => count.value++);
export {total, unwrapped, untracked, remove, text, row};
