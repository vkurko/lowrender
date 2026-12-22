import {each, mount, signal, tags, template} from 'lowrender';

let {a, button, div, h1, span, table, tbody, td, tr} = tags;

const adjectives = ["pretty", "large", "big", "small", "tall", "short", "long", "handsome", "plain", "quaint", "clean", "elegant", "easy", "angry", "crazy", "helpful", "mushy", "odd", "unsightly", "adorable", "important", "inexpensive", "cheap", "expensive", "fancy"];
const colors = ["red", "yellow", "blue", "green", "pink", "brown", "purple", "brown", "white", "black", "orange"];
const nouns = ["table", "chair", "house", "bbq", "desk", "car", "pony", "cookie", "sandwich", "burger", "pizza", "mouse", "keyboard"];

const random = max => Math.round(Math.random() * 1000) % max;

let nextId = 1;

function buildData(count) {
    let data = new Array(count);
    for (let i = 0; i < count; i++) {
        data[i] = {
            id: nextId++,
            // Each row has its own, so selecting a row updates two rows and not all of them
            selected: signal(false),
            label: signal(`${adjectives[random(adjectives.length)]} ${colors[random(colors.length)]} ${nouns[random(nouns.length)]}`)
        };
    }
    return data;
}

function App() {
    let data = signal([]);
    let selected;
    let select = row => {
        if (selected) {
            selected.selected.value = false;
        }
        selected = row;
        row.selected.value = true;
    };

    let run = () => data.value = buildData(1000);
    let runLots = () => data.value = buildData(10000);
    let add = () => data.value = [...data.value, ...buildData(1000)];
    let update = () => {
        for (let i = 0, d = data.value; i < d.length; i += 10) {
            d[i].label.value += ' !!!';
        }
    };
    let clear = () => data.value = [];
    let swapRows = () => {
        let list = data.value.slice();
        if (list.length > 998) {
            let item = list[1];
            list[1] = list[998];
            list[998] = item;
            data.value = list;
        }
    };
    let remove = id => data.value = data.value.filter(row => row.id !== id);

    let Button = (id, text, onclick) => div({class: 'col-sm-6 smallpad'},
        button({id, class: 'btn btn-primary btn-block', type: 'button', onclick}, text)
    );

    let Row = template((id, label, selected, select, remove) =>
        tr({class: selected},
            td({class: 'col-md-1'}, id),
            td({class: 'col-md-4'}, a({onclick: select}, label)),
            td({class: 'col-md-1'},
                a({onclick: remove}, span({class: 'glyphicon glyphicon-remove', 'aria-hidden': 'true'}))
            ),
            td({class: 'col-md-6'})
        )
    );
    return div({class: 'container'},
        div({class: 'jumbotron'},
            div({class: 'row'},
                div({class: 'col-md-6'}, h1('lowrender')),
                div({class: 'col-md-6'},
                    div({class: 'row'},
                        Button('run', 'Create 1,000 rows', run),
                        Button('runlots', 'Create 10,000 rows', runLots),
                        Button('add', 'Append 1,000 rows', add),
                        Button('update', 'Update every 10th row', update),
                        Button('clear', 'Clear', clear),
                        Button('swaprows', 'Swap Rows', swapRows)
                    )
                )
            )
        ),
        table({class: 'table table-hover table-striped test-data'},
            tbody(
                each(() => data.value, row => row.id, (row, id) => Row(
                    id, () => row.value.label.value, () => row.value.selected.value ? 'danger' : '',
                    () => select(row.value), () => remove(id)
                ))
            )
        ),
        span({class: 'preloadicon glyphicon glyphicon-remove', 'aria-hidden': 'true'})
    );
}

mount(document.getElementById('main'), App);
