// A small application for the tests of dev mode: the places and the components in the reports are taken from here
import {computed, each, effect, mount, signal, tags, when} from '../src/index.js';

let {button, div, li, p, ul} = tags;

export let items = signal([{id: 1, name: 'Tea'}], 'items');
export let mirror = signal(0, 'mirror');

function Row({item}) {
    return li({class: 'row'}, () => item.value.name);
}

function List() {
    return ul(each(() => items.value, item => item.id, item => Row({item})));
}

export function App() {
    let count = computed(() => items.value.length);
    effect(() => {
        mirror.value = count.value;
    });
    return div({class: 'app'},
        button({class: 'add', onclick: add}, 'Add'),
        p({class: 'count'}, () => count.value),
        when(() => count.value > 1, () => p({class: 'many'}, () => mirror.value)),
        List()
    );
}

export function add() {
    items.value = [...items.value, {id: items.value.length + 1, name: 'Pot'}];
}

export function rename() {
    items.value = items.value.map(item => ({...item, name: item.name + '!'}));
}

export let start = root => mount(root, App);
