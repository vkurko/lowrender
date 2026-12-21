import {expect, test} from '@playwright/test';

test.beforeEach(async ({page}) => {
    await page.goto('/tests/page.html');
    await page.evaluate(async () => {
        Object.assign(window, await import('/src/dev.js'), await import('/src/index.js'), await import('/tests/dev-app.js'));
        start(document.getElementById('a'));
        flush();
    });
});

test('changes() tells the components of what has updated and who has written the signal', async ({page}) => {
    let text = await page.evaluate(() => changes(() => document.querySelector('.add').click()));
    // The text of the paragraph is created in App
    expect(text).toMatch(/p\.count text \(tests\/dev-app\.js:\d+\) in App\n/);
    // The signal is written in the handler of the click
    expect(text).toMatch(/signal "items" \(tests\/dev-app\.js:\d+\) set to .* at tests\/dev-app\.js:\d+, on click of button\.add\n/);
    // A write outside events and effects
    text = await page.evaluate(() => changes(add));
    expect(text).toContain(', outside events and effects');
});

test('what is created later continues the path of what creates it', async ({page}) => {
    let text = await page.evaluate(() => {
        add();
        flush();
        return changes(rename) + '\n' + why(document.querySelector('.row')) + '\n' + why(document.querySelector('.many'));
    });
    // The rows are created by each() when the list changes, not while App runs
    expect(text).toMatch(/li\.row text \(tests\/dev-app\.js:\d+\) in App > List > Row\n/);
    expect(text).toMatch(/li\.row\n  text \(tests\/dev-app\.js:\d+\) in App > List > Row ran 2x/);
    // The paragraph of when() is created later too, and its signal is written by an effect
    expect(text).toMatch(/p\.many\n  text \(tests\/dev-app\.js:\d+\) in App ran/);
    expect(text).toMatch(/signal "mirror" .* set to 2 from 1 at tests\/dev-app\.js:\d+, by effect \(tests\/dev-app\.js:\d+\)/);
});

test('slowest() lists what has taken the most time', async ({page}) => {
    let text = await page.evaluate(() => slowest(add, 3));
    let lines = text.split('\n');
    expect(lines[0]).toMatch(/^\d+\.\d ms in \d+ runs of \d+ effects and computeds$/);
    expect(lines.length).toBe(4);
    expect(lines[1]).toMatch(/^  \d+\.\d ms, \d+x: .+ \(tests\/dev-app\.js:\d+\)/);
});
