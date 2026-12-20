export interface Signal<T> { value: T }
export interface Computed<T> { readonly value: T }
type Cleanup = () => void;
export function signal<T>(value: T, name?: string): Signal<T>;
export function signal<T>(): Signal<T | undefined>;
export function computed<T>(fn: () => T): Computed<T>;
export function effect(fn: () => void | Cleanup): void;
export function renderEffect(fn: () => void | Cleanup): void;
/** The properties that hold signals are read and written as their values */
export type Store<T> = {[K in keyof T]: T[K] extends Signal<infer V> ? V : T[K] extends Computed<infer V> ? V : T[K]};
export function store<T extends object>(target: T): Store<T>;
export function untrack<T>(fn: () => T): T;
export function onCleanup(fn: Cleanup): void;
export function flush(): void;
export function tick(): Promise<void>;

type Text = string | number | boolean | null | undefined;
export type Child = Node | Text | (() => Text) | Child[];
type ClassValue = string | false | null | undefined | ClassValue[];
type Live<T> = T | (() => T);
type Handler<E> = (event: E) => void;
export type Props = {
    class?: Live<ClassValue>;
    style?: Live<string | Record<string, string | null | undefined> | null | undefined>;
} & {
    [K in keyof GlobalEventHandlersEventMap as `on${K}`]?: Handler<GlobalEventHandlersEventMap[K]>
        | [Handler<GlobalEventHandlersEventMap[K]>, AddEventListenerOptions | boolean] | false | null;
} & {[name: string]: unknown};
type Tag<E> = {(props: Props, ...children: Child[]): E; (...children: Child[]): E};
export const tags: {[K in keyof HTMLElementTagNameMap]: Tag<HTMLElementTagNameMap[K]>};
export const svgTags: {[K in keyof SVGElementTagNameMap]: Tag<SVGElementTagNameMap[K]>};
export function when(condition: () => unknown, content: () => Child, otherwise?: () => Child): Node;
export function swap<T>(value: () => T, content: (value: T) => Child): Node;
export function each<T>(list: () => Iterable<T>, key: (item: T, index: number) => unknown, content: (item: Computed<T>, key: any, index: Computed<number>) => Child): Node;
/** The content is built once with placeholders instead of the arguments, each call copies it and sets the arguments */
export function template<A extends unknown[], E extends Element>(content: (...args: A) => E): (...args: A) => E;
export function mount(target: Element | ShadowRoot | DocumentFragment, content: () => Child): () => void;
