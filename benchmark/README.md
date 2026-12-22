# How the performance table is measured

The table is measured by us with the tool of [js-framework-benchmark](https://github.com/krausest/js-framework-benchmark).
These are not its [official results](https://krausest.github.io/js-framework-benchmark/current.html).

- Chrome 158 without a window, an Apple M5 Pro, December 2026, one library after another
- The time is from the click until the result is painted. Most of it is the work of the browser and not of the library
- Creating, replacing and appending rows: the median of 15 runs, with the tool as it is
- Updating, selecting, swapping, removing and clearing: the median of 25 runs (35 for selecting), measured in a
  separate session with one change in the tool, see below. The tool slows the processor down for them, 2 times for
  removing and 4 times for the others
- lowrender 0.4, Solid 2.0.6, Svelte 5.63.0, Preact 11.0.0 with Signals 2.3.1, ArrowJS 1.0.6
- The implementations of the other libraries are taken from the benchmark without changes, only the versions of Solid and
  Svelte in them are raised to the ones above
- "No library" is plain JavaScript that changes the page by hand. It shows what is possible at all. For the size its code is
  minified by us, in the benchmark it is not
- VanJS is not in the table: its implementation selects, swaps and clears the rows by hand, without the library
  ([note 772](https://github.com/krausest/js-framework-benchmark/issues/772))

## The change in the tool

The browser paints 60 times a second, and a short operation also waits for the next frame
([known since 2018](https://github.com/krausest/js-framework-benchmark/issues/403)). The tool clicks after a constant pause,
so one library waits in almost every run and another one never does, and a shift of the click by 4 ms makes them change
places. So we click at a random moment, for all the libraries. In `forkedBenchmarkRunnerPuppeteer.js`, after
`await forceGC(page)`:

```js
await wait(Math.random() * 17);
```

## Our implementation

[main.js](main.js). Rows are created with `template()`. Each row has its own signal for being selected, while the benchmark
prefers one value for the whole table ([note 800](https://github.com/krausest/js-framework-benchmark/issues/800)).
