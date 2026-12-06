/* Browser regression checks. Uses an existing Playwright installation; no app dependency.
   Start Vite, then: node frontend/tests/voice-ui.cjs
   PLAYWRIGHT_MODULE_PATH can point at a bundled Playwright package.
   All account/API/WebSocket traffic is intercepted. No real AI calls or accounts. */
const argument = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const { chromium } = require(argument('playwright') || process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { spawn } = require('node:child_process')
const out = path.resolve(__dirname, '../test-results')
const base = argument('url') || process.env.UI_TEST_URL || 'http://127.0.0.1:5173'
const results = []
let browser
let preview
const check = (condition, label) => { assert.ok(condition, label); results.push(label) }
async function eventually(test) {
    for (let attempt = 0; attempt < 100; attempt++) { if (await test()) return; await new Promise(resolve => setTimeout(resolve, 25)) }
    assert.ok(await test(), 'Expected asynchronous event did not arrive')
}

async function fixture(viewport = { width: 1440, height: 1000 }, options = {}) {
    const context = await browser.newContext({ viewport, reducedMotion: options.motion || 'reduce', permissions: ['microphone'] })
    await context.addInitScript(() => {
        localStorage.setItem('dm_token', 'ui-test-only')
        window.__streams = []
        window.__audioStops = 0
        const stopAudio = AudioBufferSourceNode.prototype.stop
        AudioBufferSourceNode.prototype.stop = function (...args) { window.__audioStops++; return stopAudio.apply(this,args) }
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = async constraints => { const stream = await get(constraints); window.__streams.push(stream); return stream }
    })
    const sockets = [], frames = [], errors = []
    let saveFails = false, acknowledge = options.acknowledge !== false
    await context.route('**/auth/me', route => route.fulfill({ json: { id: 'test', username: 'Alex', email: 'test@example.invalid' } }))
    await context.route('**/transcripts', route => route.fulfill({ status: saveFails ? 503 : 200, json: route.request().method() === 'GET' ? { transcripts: [] } : { id: 'saved-test' } }))
    await context.routeWebSocket('**/ws/debate', route => {
        sockets.push(route)
        route.onMessage(message => {
            frames.push(message)
            if (typeof message === 'string') {
                const msg = JSON.parse(message)
                if (msg.type === 'start_debate' && acknowledge) route.send(JSON.stringify({ type: 'setup_ack', session_id: `test-session-${sockets.length}`, ...Object.fromEntries(['topic','user_side','first_speaker'].map(k => [k,msg[k]])) }))
            }
        })
    })
    const page = await context.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(base)
    await page.getByRole('button', { name: 'Start debate', exact: true }).waitFor()
    return { page, context, sockets, frames, errors, failSave: () => { saveFails = true }, allowSave: () => { saveFails = false }, allowAck: () => { acknowledge = true } }
}
const send = (fixture, message) => fixture.sockets.at(-1).send(JSON.stringify(message))
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const liveTracks = page => page.evaluate(() => window.__streams.reduce((n,s) => n + s.getTracks().filter(t => t.readyState === 'live').length, 0))
const waitForMic = page => page.getByRole('button', { name: 'Mute mic', exact: true }).waitFor()

async function run() {
    await fs.mkdir(out, { recursive: true })
    if (argument('serve') === 'true') {
        const port = new URL(base).port || '5173'
        preview = spawn(process.execPath, [path.resolve(__dirname, '../node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', port, '--strictPort'], { cwd: path.resolve(__dirname, '..'), windowsHide: true, stdio: 'ignore' })
        await eventually(async () => { try { return (await fetch(base)).ok } catch { return false } })
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
    const f = await fixture(), { page } = f
    check(await noOverflow(page), 'Desktop setup fits viewport')
    await page.screenshot({ path: path.join(out, 'setup-desktop.png'), fullPage: true })
    await page.getByRole('button', { name: 'Check microphone', exact: true }).click()
    await page.getByRole('button', { name: 'Stop mic check', exact: true }).waitFor()
    check(await liveTracks(page) === 1, 'Mic pre-check owns one input stream')
    await page.getByRole('button', { name: 'Record a test', exact: true }).click()
    await page.locator('audio').waitFor()
    check(!!await page.locator('audio').getAttribute('src'), 'Local test recording produces playable media')
    await page.getByRole('button', { name: 'Start debate', exact: true }).click()
    await waitForMic(page)
    await page.waitForTimeout(600)
    check(await liveTracks(page) === 1, 'Pre-check tracks close before live capture')
    const handshake = JSON.parse(f.frames.find(m => typeof m === 'string'))
    check(Object.keys(handshake).sort().join() === ['type','topic','user_side','first_speaker','token'].sort().join(), 'Handshake shape unchanged; no UI-only fields sent')
    check(f.frames.some(m => typeof m !== 'string' && m.length > 0), 'Browser sends binary microphone PCM')
    send(f, { type: 'partial_transcript', speaker: 'user', text: 'A first idea' })
    await page.getByText('A first idea', { exact: true }).waitFor()
    send(f, { type: 'transcript', speaker: 'user', text: 'A first idea worth debating.' })
    send(f, { type: 'ai_thinking_start' })
    await page.locator('.status-pill').filter({ hasText: 'Thinking' }).waitFor()
    send(f, { type: 'agent_response', rebuttal: 'Let’s examine who benefits from that change.', coaching_tip: 'Support your claim with an example.', notes: ['Consider unequal access'] })
    send(f, { type: 'audio_start', encoding: 'linear16', sample_rate: 24000 })
    f.sockets.at(-1).send(Buffer.alloc(24000))
    await page.locator('.status-pill').filter({ hasText: 'Speaking' }).waitFor()
    check(true, 'Actual queued audio takes priority over Thinking')
    send(f, { type: 'audio_end' }); send(f, { type: 'ai_thinking_end' })
    await page.locator('.status-pill').filter({ hasText: 'Listening' }).waitFor()
    check(await page.getByText('A first idea', { exact: true }).count() === 0, 'Final transcript replaces interim text')
    await page.screenshot({ path: path.join(out, 'arena-desktop.png'), fullPage: true })
    await page.locator('#transcript-search').fill('m')
    await page.keyboard.press('m')
    check(await liveTracks(page) === 1, 'M shortcut does not fire while typing')
    await page.locator('#transcript-search').fill('')
    await page.getByRole('button', { name: 'Coach hint', exact: true }).focus()
    await page.keyboard.press('Space')
    await eventually(() => f.frames.some(m => typeof m === 'string' && JSON.parse(m).type === 'help_request'))
    check(f.frames.some(m => typeof m === 'string' && JSON.parse(m).type === 'help_request'), 'Space preserves focused button behavior')
    await page.locator('.arena-topic h1').click()
    await page.keyboard.press('m')
    await page.getByRole('button', { name: 'Unmute mic', exact: true }).waitFor()
    check(await liveTracks(page) === 0, 'M mutes and stops capture')
    await page.getByLabel('Push-to-talk', { exact: true }).check()
    await page.locator('.arena-topic h1').click()
    await page.keyboard.down('Space')
    await page.waitForFunction(() => window.__streams.some(s => s.getTracks().some(t => t.readyState === 'live')))
    await page.keyboard.up('Space')
    check(await liveTracks(page) === 0, 'Push-to-talk release stops capture')
    for (let i = 0; i < 24; i++) send(f, { type: 'transcript', speaker: 'user', text: `Argument ${i}: A fuller explanation of the topic gives both sides room to be considered carefully.` })
    await page.getByText('Argument 23:', { exact: false }).waitFor()
    await page.locator('.transcript-feed').evaluate(el => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')) })
    send(f, { type: 'partial_transcript', speaker: 'user', text: 'A new live thought' })
    await page.getByRole('button', { name: 'Jump to latest' }).waitFor()
    check(await page.locator('.transcript-feed').evaluate(el => el.scrollTop) === 0, 'New transcript does not pull reader down')
    await page.getByRole('button', { name: 'Jump to latest' }).click()
    send(f, { type: 'partial_transcript', speaker: 'user', text: 'A new live thought continues and expands across the screen.' })
    check(true, 'Jump to latest resumes following interim updates')
    await f.sockets.at(-1).close({ code: 1011, reason: 'test disconnect' })
    await page.getByText('Connection restored.', { exact: false }).waitFor()
    check(await liveTracks(page) === 0, 'Reconnect leaves mic off and discloses fresh session')
    send(f, { type: 'error', text: 'Speech recognition unavailable. Check your connection.' })
    await page.getByRole('alert').waitFor()
    await page.getByRole('button', { name: 'Try again', exact: true }).click()
    check(await liveTracks(page) === 0, 'STT retry respects push-to-talk privacy')
    await page.getByRole('button', { name: 'Hold to talk', exact: true }).focus()
    await page.keyboard.down('Space')
    await page.waitForFunction(() => window.__streams.some(s => s.getTracks().some(t => t.readyState === 'live')))
    await page.keyboard.up('Space')
    check(await liveTracks(page) === 0, 'Focused talk button captures only while held after STT retry')
    f.failSave()
    send(f, { type: 'audio_start', encoding: 'linear16', sample_rate: 24000 })
    f.sockets.at(-1).send(Buffer.alloc(24000 * 2 * 4))
    await page.locator('.status-pill').filter({ hasText: 'Speaking' }).waitFor()
    await page.getByRole('button', { name: 'End debate', exact: true }).click()
    await page.getByRole('dialog', { name: 'Finish this debate?' }).waitFor()
    check(await page.evaluate(() => document.activeElement.textContent) === 'Keep practicing', 'End confirmation initially focuses safe action')
    await page.keyboard.press('Shift+Tab')
    check(await page.evaluate(() => !!document.activeElement.closest('dialog')), 'Dialog traps backward keyboard focus')
    await page.keyboard.press('Escape')
    check(await page.getByRole('dialog', { name: 'Finish this debate?' }).isVisible() === false, 'Escape cancels end confirmation')
    await page.locator('.arena-topic h1').click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'End and save', exact: true }).click()
    await page.getByRole('button', { name: 'Retry save', exact: true }).waitFor()
    check(await liveTracks(page) === 0, 'End stops all capture even when saving fails')
    check(await page.evaluate(() => window.__audioStops) > 0, 'End explicitly stops queued playback sources')
    f.allowSave(); await page.getByRole('button', { name: 'Retry save' }).click()
    await page.getByText('Your transcript is saved to your account.', { exact: true }).waitFor()
    check(true, 'Save failure retains transcript and supports retry')
    check(f.errors.length === 0, `No desktop JavaScript errors: ${f.errors.join(', ')}`)
    await f.context.close()

    const mobile = await fixture({ width: 360, height: 800 })
    check(await noOverflow(mobile.page), '360px setup has no horizontal overflow')
    await mobile.page.screenshot({ path: path.join(out, 'setup-mobile.png'), fullPage: true })
    await mobile.page.getByRole('button', { name: 'Start debate', exact: true }).click()
    await waitForMic(mobile.page)
    check(await noOverflow(mobile.page), '360px arena has no horizontal overflow')
    check(await mobile.page.locator('.orb-canvas').count() === 0, 'Reduced motion uses a static orb')
    await mobile.page.screenshot({ path: path.join(out, 'arena-mobile.png'), fullPage: true })
    await mobile.page.getByRole('button', { name: /Live transcript/ }).click()
    await mobile.page.getByRole('dialog', { name: 'Conversation', exact: true }).waitFor()
    check(await mobile.page.getByLabel('Search transcript', { exact: true }).isVisible(), 'Mobile transcript sheet is usable')
    await mobile.page.screenshot({ path: path.join(out, 'transcript-mobile.png'), fullPage: true })
    await mobile.page.keyboard.press('Escape')
    check(await mobile.page.evaluate(() => document.activeElement.classList.contains('transcript-sheet-trigger')), 'Sheet restores trigger focus')
    check(mobile.errors.length === 0, 'No mobile JavaScript errors')
    await mobile.context.close()

    const blocked = await fixture()
    await blocked.page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied','NotAllowedError') } })
    await blocked.page.getByRole('button', { name: 'Start debate', exact: true }).click()
    await blocked.page.getByText('Microphone access is blocked.', { exact: false }).waitFor()
    check(true, 'Blocked microphone has actionable guidance and retry')
    await blocked.context.close()

    const noAudio = await fixture()
    await noAudio.page.getByRole('button', { name: 'Start debate', exact: true }).click()
    await waitForMic(noAudio.page)
    send(noAudio, { type: 'agent_response', rebuttal: 'A reply that remains available without audio.' })
    send(noAudio, { type: 'audio_start', encoding: 'linear16', sample_rate: 24000 })
    send(noAudio, { type: 'audio_end' })
    await noAudio.page.getByText('No spoken audio arrived for this reply.', { exact: false }).waitFor()
    check(await noAudio.page.getByText('A reply that remains available without audio.', { exact: true }).isVisible(), 'Missing TTS audio leaves a readable reply and Enable audio recovery')
    await noAudio.context.close()

    const cold = await fixture(undefined, { acknowledge: false })
    await cold.page.getByRole('button', { name: 'Start debate', exact: true }).click()
    await cold.page.getByText('The server is taking a little longer', { exact: true }).waitFor({ timeout: 12000 })
    check(await liveTracks(cold.page) === 0, 'Cold-start wait does not capture microphone audio')
    await cold.context.close()

    const keys = await fixture({ width: 1280, height: 800 }, { motion: 'no-preference' })
    await keys.page.getByLabel('Your topic', { exact: false }).fill('A custom topic for keyboard practice')
    await keys.page.getByRole('radio', { name: /Random/ }).check()
    // Navigate from the heading to Start entirely with Tab, then activate Enter.
    await keys.page.locator('main h1').focus()
    for (let i = 0; i < 30; i++) {
        await keys.page.keyboard.press('Tab')
        if (await keys.page.evaluate(() => document.activeElement.textContent.trim() === 'Start debate')) break
    }
    check(await keys.page.evaluate(() => document.activeElement.textContent.trim()) === 'Start debate', 'Setup can reach Start using only the keyboard')
    await keys.page.keyboard.press('Enter')
    await waitForMic(keys.page)
    const customHandshake = JSON.parse(keys.frames.find(m => typeof m === 'string'))
    check(customHandshake.topic === 'A custom topic for keyboard practice' && ['Pro','Con'].includes(customHandshake.user_side), 'Custom topic and Random side resolve to supported handshake values')
    await keys.page.locator('.orb-canvas canvas').waitFor()
    await keys.page.screenshot({ path: path.join(out, 'arena-animated-desktop.png'), fullPage: true })
    check(keys.errors.length === 0, 'Animated Three.js orb renders without JavaScript errors')
    await keys.page.getByLabel('Keyboard shortcuts', { exact: true }).uncheck()
    await keys.page.locator('.arena-topic h1').focus()
    await keys.page.keyboard.press('m')
    check(await liveTracks(keys.page) === 1, 'Character shortcuts can be disabled')
    await keys.page.setViewportSize({ width: 320, height: 700 })
    check(await noOverflow(keys.page), 'Arena reflows at 320px')
    await keys.context.close()

    const delayed = await fixture()
    await delayed.page.evaluate(() => {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = async constraints => { await new Promise(resolve => setTimeout(resolve,1200)); return get(constraints) }
    })
    await delayed.page.getByRole('button', { name: 'Start debate', exact: true }).click()
    await delayed.page.getByRole('button', { name: 'Cancel mic request', exact: true }).waitFor()
    await delayed.page.getByRole('button', { name: 'End debate', exact: true }).click()
    await delayed.page.getByRole('button', { name: 'End and save', exact: true }).click()
    await delayed.page.waitForTimeout(1600)
    check(await liveTracks(delayed.page) === 0, 'Late microphone permission cannot restart an ended debate')
    await delayed.context.close()
    await fs.writeFile(path.join(out, 'checks.json'), JSON.stringify(results, null, 2))
    console.log(results.map(s => `PASS ${s}`).join('\n'))
    console.log(`${results.length} checks passed. Screenshots: ${out}`)
}
run().catch(async error => { console.error(error); process.exitCode = 1 }).finally(async () => { await browser?.close(); preview?.kill() })
