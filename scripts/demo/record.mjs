// Record docs/demo.gif: npm run demo-gif
// Serves the real popup with scripts/demo/stub.js (fake data), drives Google
// Chrome over the DevTools protocol, then encodes the frames with ffmpeg.
// Needs google-chrome (or CHROME=/path/to/chrome) and ffmpeg.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const output = join(root, 'docs/demo.gif');
const FPS = 10;
const WIDTH = 404;
const HEIGHT = 620;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };

// ---- static server: the popup, with the stub injected before popup.js ----
const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^\/+/, '');
    if (path.startsWith('..')) {
        response.writeHead(403).end();
        return;
    }
    try {
        let body = readFileSync(join(root, path));
        if (path === 'popup/popup.html') {
            body = String(body).replace('<script type="module" src="popup.js">',
                '<script src="/scripts/demo/stub.js"></script><script type="module" src="popup.js">');
        }
        response.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
    } catch {
        response.writeHead(404).end();
    }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/popup/popup.html`;

// ---- Chrome over a DevTools pipe ----
const profile = mkdtempSync(join(tmpdir(), 'pos-demo-chrome-'));
const frames = mkdtempSync(join(tmpdir(), 'pos-demo-frames-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
    `--user-data-dir=${profile}`, '--remote-debugging-pipe', 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let nextId = 0;
let buffer = '';
const pending = new Map();
chrome.stdio[4].on('data', (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
        const message = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        pending.get(message.id)?.(message);
        pending.delete(message.id);
    }
});
const send = (method, params = {}, sessionId) => new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, resolve);
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let frameCount = 0;
try {
    const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
    const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    const run = (expression) => page('Runtime.evaluate', { expression, awaitPromise: true });
    await page('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, mobile: false });
    await page('Page.navigate', { url });
    await sleep(1200);

    /** Hold the current screen for `seconds` (one PNG, copied for each frame). */
    async function hold(seconds) {
        const { result } = await page('Page.captureScreenshot', { format: 'png' });
        const first = join(frames, `f${String(frameCount).padStart(4, '0')}.png`);
        execFileSync('sh', ['-c', `cat > "${first}"`], { input: Buffer.from(result.data, 'base64') });
        frameCount++;
        for (let i = 1; i < Math.round(seconds * FPS); i++) {
            copyFileSync(first, join(frames, `f${String(frameCount++).padStart(4, '0')}.png`));
        }
    }
    const clickSummary = (title) => run(`[...document.querySelectorAll('details.group > summary')]
        .find((summary) => summary.textContent.includes(${JSON.stringify(title)})).click()`);

    await hold(1.4); //                                   all sections closed
    await clickSummary('Pos Demo');
    await sleep(350);
    await hold(1.6); //                                   records with their toggles
    await run(`document.querySelector('input[data-recipe="fast_payment"]').click()`);
    await sleep(250);
    await hold(1.0); //                                   one record switched off
    await clickSummary('Restaurant Demo');
    await sleep(350);
    await hold(1.3); //                                   exclusive accordion: Pos Demo closes
    await clickSummary('Restaurant Demo');
    await run(`document.getElementById('settings-toggle').click()`);
    await sleep(300);
    await hold(1.6); //                                   gear: the credentials
    await run(`document.getElementById('settings-toggle').click()`);
    await sleep(250);
    await run(`document.getElementById('load').click()`);
    for (let i = 0; i < 11; i++) { //                     wave progress and live log tiles
        await sleep(160);
        await hold(0.35);
    }
    await sleep(2500);
    await run(`document.getElementById('log').scrollTop = 1e6; window.scrollTo(0, document.body.scrollHeight)`);
    await sleep(200);
    await hold(3.0); //                                   the log tiles, a warning tile open
} finally {
    chrome.kill();
    server.close();
}

execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'f%04d.png'),
    '-vf', `scale=${WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full:max_colors=256[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
    '-loop', '0', output,
]);
rmSync(frames, { recursive: true, force: true });
rmSync(profile, { recursive: true, force: true });
console.log(`Wrote ${output} (${frameCount} frames)`);
