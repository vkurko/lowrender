import {computed, mount, signal, tags, when} from '../src/index.js';

let {button, div, p, span} = tags;

// The examples of the page, running

function Counter() {
    let count = signal(0);
    let double = computed(() => count.value * 2);

    return div(
        p('Count: ', () => count.value),
        p('Double: ', () => double.value),
        button({onclick: () => count.value++}, 'Add')
    );
}

function Cart() {
    let cart = signal([{name: 'Tea', price: 4}]);
    let total = computed(() => cart.value.reduce((sum, item) => sum + item.price, 0));

    return div({class: () => ['cart', total.value > 10 && 'big']},
        p('Total: ', () => total.value),
        when(() => total.value > 10, () => span({class: 'note'}, 'Free delivery')),
        // The mistake that the page tells about
        p({class: 'count'}, cart.value.length, ' items'),
        button({onclick: () => cart.value = [...cart.value, {name: 'Pot', price: 12}]}, 'addPot()'),
        button({class: 'quiet', onclick: () => cart.value = [{name: 'Tea', price: 4}]}, 'Reset')
    );
}

mount(document.getElementById('demo-counter'), Counter);
mount(document.getElementById('demo-cart'), Cart);

// The colors of the table: from the fastest to the slowest in each row

for (let row of document.querySelectorAll('.heat tbody tr')) {
    // "No library" is only a reference, it has no color
    let cells = [...row.querySelectorAll('td:not(.base)')];
    let values = cells.map(cell => Number(cell.textContent));
    let min = Math.min(...values);
    cells.forEach((cell, i) => {
        // 0 is the fastest one, 1 is 1.5 times slower or more, so a small difference looks small
        cell.style.setProperty('--t', Math.min(1, (values[i] / min - 1) / 0.5).toFixed(3));
        if (values[i] === min) {
            cell.classList.add('best');
        }
    });
}

// The colors of the code

const KEYWORDS = /^(?:import|export|from|let|const|function|return|new|await|async|if|else)$/;
let escape = text => text.replace(/[&<>]/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[char]);

for (let code of document.querySelectorAll('code.js')) {
    code.innerHTML = code.textContent.replace(
        /(\/\/.*)|('(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)(?=(\s*\()?)|([^])/g,
        (match, comment, string, number, word, call) =>
            comment ? `<span class="c">${escape(comment)}</span>`
            : string ? `<span class="s">${escape(string)}</span>`
            : number ? `<span class="n">${number}</span>`
            : word ? KEYWORDS.test(word) ? `<span class="k">${word}</span>` : call ? `<span class="f">${word}</span>` : word
            : escape(match)
    );
}
