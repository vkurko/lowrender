import {defineConfig} from 'vite';

// DIST=1 runs the same tests with the published files
const dist = process.env.DIST && {
    name: 'dist',
    enforce: 'pre',
    // Vitest
    resolveId: id => process.env.VITEST && /\/src\/(index|dev)\.js$/.test(id)
        ? `${import.meta.dirname}/dist/${id.split('/').pop()}` : null,
    // The browser has to see the real address, dev mode finds its own lines by it
    configureServer({middlewares}) {
        middlewares.use((request, response, next) => {
            let [, file] = request.url.match(/^\/src\/((?:index|dev)\.js)$/) ?? [];
            file ? response.writeHead(302, {location: '/dist/' + file}).end() : next();
        });
    }
};

export default defineConfig({
    plugins: [dist],
    resolve: {
        alias: [
            {find: /^lowrender$/, replacement: import.meta.dirname + '/src/index.js'},
            {find: /^lowrender\/dev$/, replacement: import.meta.dirname + '/src/dev.js'}
        ]
    },
    test: {include: ['tests/*.test.js']}
});
