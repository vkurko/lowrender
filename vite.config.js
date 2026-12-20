import {defineConfig} from 'vite';

export default defineConfig({
    resolve: {
        alias: [
            {find: /^lowrender$/, replacement: import.meta.dirname + '/src/index.js'},
            {find: /^lowrender\/dev$/, replacement: import.meta.dirname + '/src/dev.js'}
        ]
    },
    test: {include: ['tests/*.test.js']}
});
