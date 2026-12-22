# lowrender.js changelog

## 0.4.0
December 22, 2026

* Made removing items from `each()` faster
* Made the library smaller
* Moved the texts of the errors to dev mode, without it an error has only its code, see AGENTS.md
* `import` now takes the minified files from `dist`, before it was the source code from `src`
* Added the benchmark: how the performance table is measured and the code for it, see `benchmark`

## 0.3.0
December 21, 2026

* Added `slowest()` to dev mode: the effects and the computeds that have taken the most time
* Added the components and the author of a write, an event or an effect, to the reports of `changes()` and `why()`
* Added `llms.txt` to the site
* Updated the performance table to Solid 2.0

## 0.2.1
December 20, 2026

* Added a warning in dev mode when a property is read from the item of `each()`, which is a signal
* Made the rules about functions and about the item of `each()` more explicit in AGENTS.md

## 0.2.0
December 20, 2026

* Added `template()` for content that is created many times: it is built once and copied
* Made creating and removing the blocks of `each()` faster

## 0.1.0
December 20, 2026

* The first release
