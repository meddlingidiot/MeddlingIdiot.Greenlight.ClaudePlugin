import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const T0 = Date.parse('2026-12-11T10:00:00Z')
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString()
const run = (over: Record<string, unknown> = {}) => ({
  id: 1, provider: 'GitHub', project: 'App', pipeline: 'CI', branch: 'refs/heads/main', status: 'InProgress',
  result: 'Unknown', queuedAt: at(0), webUrl: 'https://ci/1', ...over,
})
const passed = run({ status: 'Completed', result: 'Succeeded', finishedAt: at(1) })
const failed = run({ status: 'Completed', result: 'Failed', finishedAt: at(1) })
const old = run({ id: 9, pipeline: 'Old', status: 'Completed', result: 'Succeeded', finishedAt: at(-60) })

const snapshot = (status: string, builds: unknown[]) =>
  JSON.stringify({ t: 'snapshot', seq: 1, data: { status, isBuilding: builds.some(b => (b as { status: string }).status === 'InProgress'), reason: 'Because.', builds } })

// One pixel.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/** Stands for Claude Code and for Greenlight, which writes what the test tells it to. */
const stage = (on: On, kept: Record<string, unknown> = {}) => {
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => { kept[e.key] = e.value; return { value: undefined } })
  on('store.delete', (_, e) => { delete kept[e.key]; return { value: undefined } })
  const clock = mock.clock(on, { now: T0 })
  const toasts: string[] = []
  const prompts: { text: string; wait?: boolean; context?: readonly string[] }[] = []
  const opened: { placement?: string }[] = []
  const happened: string[] = []
  const wanted: number[] = []
  const files: Record<string, { text: string; at: number }> = {}
  const pictures = { mascot: PNG }

  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'greenlight' } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__greenlight__${e.name}` } }))
  on('ui.close', () => { happened.push('close'); return { value: undefined } })
  on('ui.open', (_, e) => { happened.push('open'); opened.push(e); return { value: { isPlaced: true } } })
  on('ui.toast', (_, e) => { toasts.push(String(e.text)); return { value: undefined } })
  on('prompt.submit', (_, e) => { prompts.push(e); return { text: e.text } })
  on('env.get', () => ({ value: 'C:/Users/somebody' }))
  on('fs.stat', (_, e) => {
    const file = files[e.path.split(/[\\/]/).pop()!]
    return file ? { value: { kind: 'file', size: file.text.length, mtimeMs: file.at, isLink: false } } : { deny: 'ENOENT' }
  })
  on('fs.read', (_, e) => {
    if (e.path.endsWith('mascot-small.png')) return pictures.mascot ? { value: { base64: pictures.mascot } } : { deny: 'ENOENT' }
    const file = files[e.path.split(/[\\/]/).pop()!]
    return file ? { value: file.text } : { deny: 'ENOENT' }
  })
  on('fs.write', (_, e) => {
    expect(e.path.replaceAll('\\', '/')).toBe('C:/Users/somebody/.greenlight/claude/wanted')
    wanted.push(clock.now() - T0)
    return { value: undefined }
  })

  const said: string[] = []
  on('session.id', () => ({ value: 'abc' }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('process.run', (_, e) => {
    expect(e.argv).toEqual(['C:/Users/somebody/.greenlight/Greenlight.AgentHook.exe'])
    said.push(String(e.init?.stdin))
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })

  let stamp = T0
  const write = (file: string, text: string, at = ++stamp) => { files[file] = { text, at } }
  const look = () => clock.advance(1_500)

  const say = async (line: string) => {
    write('latest.json', line)
    write('alive', '1')
    await look()
  }
  return { pictures, said, toasts, prompts, opened, happened, wanted, clock, write, look, say }
}

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const TYPED = { wait: false, origin: { kind: 'composer' } } as const
const PANE = (placement: 'widget' | 'dock') => ({
  plugin: 'greenlight', component: 'Pane', requestId: 'stoplight',
  props: { title: 'Greenlight', isFocused: false, bodyColumns: 30, placement, ...(placement === 'widget' ? { anchoredEdges: [] } : {}), scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const)

const lightOf = async ($: Engine) => String((await $.tool.call({ tool: 'mcp__greenlight__builds' })).result)

test('it asks Greenlight to write, at once and then every minute', async ($, on) => {
  const { wanted, write, look } = stage(on)
  await $.session.start(START)
  for (let i = 0; i < 85; i++) {
    write('alive', '1')
    await look()
  }
  expect(wanted).toEqual([0, 60_000, 120_000])
})

test('it asks again as soon as Greenlight goes quiet, as it does when the PC has slept', async ($, on) => {
  const { wanted, say, look } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old]))
  for (let i = 0; i < 6; i++) await look()
  expect(wanted.length).toBe(2)
  expect(await lightOf($)).toContain('shows Green')
})

test('a session that finds Greenlight writing already reads at once', async ($, on) => {
  const { write, look, say } = stage(on)
  write('latest.json', snapshot('Red', [failed]))
  write('alive', '1')
  await $.session.start(START)
  await look()
  expect(await lightOf($)).toContain('shows Red')
  await say(snapshot('Green', [passed]))
  expect(await lightOf($)).toContain('shows Green')
})

test('what a Greenlight long gone left behind is not taken for now', async ($, on) => {
  const { write, look, say } = stage(on)
  write('latest.json', snapshot('Green', [old]), T0 - 86_400_000)
  write('alive', '1', T0 - 86_400_000)
  await $.session.start(START)
  await look()
  expect(await lightOf($)).toContain('Looking for Greenlight')
  await say(snapshot('Red', [old, failed]))
  expect(await lightOf($)).toContain('shows Red')
})

test('with Greenlight silent it stops claiming to know, and misses nothing once it is back', async ($, on) => {
  const { look, say, write, toasts } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old, run()]))
  for (let i = 0; i < 25; i++) await look()
  expect(await lightOf($)).toContain('isn’t running')
  write('alive', '1')
  await look()
  expect(await lightOf($)).toContain('shows Green')
  expect(toasts).toEqual([])
  await say(snapshot('Red', [old, failed]))
  expect(toasts).toEqual(['✗ App / CI on main failed'])
})

test('a Greenlight too old to write anything is told apart from one that said goodbye', async ($, on) => {
  const { look, say } = stage(on)
  await $.session.start(START)
  const paneSays = async () => {
    const ui = await $.ui.mount({ ...PANE('widget'), surface: 'desktop' })
    const words = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    await ui.unmount()
    return words
  }
  for (let i = 0; i < 25; i++) await look()
  expect(await paneSays()).toEqual(['Greenlight isn’t running', 'This needs Greenlight 1.0.52 or newer.'])
  await say(snapshot('Green', [old]))
  await say('{"t":"bye","reason":"shutdown"}')
  expect(await paneSays()).toEqual(['Greenlight isn’t running'])
})

test('the pane opens small on the desktop, and not at all in a terminal', async ($, on) => {
  const { opened } = stage(on)
  await $.session.start(START)
  expect(opened.map(o => o.placement)).toEqual(['widget'])
  await $.session.start({ ...START, surface: 'terminal' })
  expect(opened.length).toBe(1)
})

test('/greenlight brings back a pane that is open in a hidden panel', async ($, on) => {
  const { happened, clock } = stage(on)
  await $.session.start(START)
  const answer = $.command.run({ command: 'greenlight', args: '', origin: TYPED.origin, presentation: { isFullscreen: false, columns: 80 } })
  await clock.advance(250)
  expect((await answer).text).toBe('Looking for Greenlight.')
  expect(happened).toEqual(['open', 'close', 'open'])
})

test('the stoplight follows Greenlight, on every surface', async ($, on) => {
  const { say, toasts } = stage(on)
  await $.session.start(START)

  for (const surface of ['desktop', 'terminal', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE('widget'), surface })
    expect((await ui.find({ type: 'Text', text: /Looking for Greenlight|Building|failed|running/ })) !== undefined).toBe(true)
    await ui.unmount()
  }

  await say(snapshot('Green', [old]))
  await say(snapshot('Green', [old, run()]))
  expect(toasts).toEqual(['● App / CI on main started building'])

  const ui = await $.ui.mount({ ...PANE('widget'), surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Building$/ }))?.text).toBe('Building')
  await ui.unmount()

  await say(snapshot('Red', [old, failed]))
  expect(toasts[1]).toBe('✗ App / CI on main failed')

  for (const placement of ['widget', 'dock'] as const) {
    const red = await $.ui.mount({ ...PANE(placement), surface: 'desktop' })
    expect((await red.find({ type: 'Text', text: /^Build failed$/ }))?.text).toBe('Build failed')
    await red.unmount()
  }
})

test('the full pane says who made it, and the small one keeps its room for builds', async ($, on) => {
  const { say } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old]))

  for (const surface of ['desktop', 'terminal', 'vscode', 'mobile'] as const) {
    const full = await $.ui.mount({ ...PANE('dock'), surface })
    expect(await full.find({ type: 'Text', text: /Made by/ })).toBeDefined()
    expect((await full.find({ type: 'Image' })) !== undefined).toBe(surface === 'desktop')
    await full.unmount()
  }

  const small = await $.ui.mount({ ...PANE('widget'), surface: 'desktop' })
  expect(await small.find({ type: 'Text', text: /Made by/ })).toBeUndefined()
  expect(await small.find({ type: 'Image' })).toBeUndefined()
  await small.unmount()
})

test('without its picture the pane still draws', async ($, on) => {
  const { pictures, say } = stage(on)
  pictures.mascot = ''
  await $.session.start(START)
  await say(snapshot('Green', [old]))

  const ui = await $.ui.mount({ ...PANE('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Made by/ })).toBeDefined()
  expect(await ui.find({ type: 'Image' })).toBeUndefined()
  await ui.unmount()
})

test('the small light beside the message box', async ($, on) => {
  const { say, happened, clock } = stage(on)
  await $.session.start(START)
  const ui = await $.ui.mount({
    plugin: 'greenlight', component: 'BesidePrompt', requestId: 'site:beside-prompt', surface: 'desktop',
    props: { maxColumns: 20, floatRows: 10, floatColumns: 80, isWorking: false, view: {} },
  })
  const lit = async () => {
    const dots = await ui.findAll({ type: 'Text', in: 'lamp' })
    expect(dots.length).toBe(3)
    return dots.flatMap((dot, i) => (['#ff5f56', '#ffc83d', '#4fd06a'].includes(String(dot.props.color)) ? [['red', 'yellow', 'green'][i]] : []))
  }
  expect(await lit()).toEqual([])

  await say(snapshot('Green', [old]))
  expect(await lit()).toEqual(['green'])
  await ui.advance(900)
  expect(await lit()).toEqual(['green'])

  await say(snapshot('Green', [old, run()]))
  expect(await lit()).toEqual(['green'])
  await ui.advance(900)
  expect(await lit()).toEqual([])
  await ui.advance(900)
  expect(await lit()).toEqual(['green'])
  await ui.advance(900)
  await ui.setMotionReduced(true)
  expect(await lit()).toEqual(['green'])

  await say(snapshot('Red', [old, failed]))
  expect(await lit()).toEqual(['red'])
  await say('{"t":"bye","reason":"shutdown"}')
  expect(await lit()).toEqual([])

  expect(happened).toEqual(['open'])
  const press = ui.pointer({ type: 'down', x: 0, y: 1, button: 'left' })
  await clock.advance(250)
  await press
  expect(happened).toEqual(['open', 'close', 'open'])
  await ui.unmount()
})

test('it drops its frame where there is room for one character', async ($, on) => {
  stage(on)
  await $.session.start(START)
  const frameAt = async (maxColumns: number) => {
    const ui = await $.ui.mount({
      plugin: 'greenlight', component: 'BesidePrompt', requestId: 'site:beside-prompt', surface: 'desktop',
      props: { maxColumns, floatRows: 10, floatColumns: 80, isWorking: false, view: {} },
    })
    const box = (await ui.findAll({ type: 'Box' })).find(b => b.props.backgroundColor === '#17191c')!.props
    expect((await ui.findAll({ type: 'Text', in: 'lamp' })).length).toBe(3)
    await ui.unmount()
    return { width: box.width, border: box.borderStyle, padding: box.paddingX }
  }
  const slim = { width: 1, border: undefined, padding: undefined }
  expect(await frameAt(1)).toEqual(slim)
  expect(await frameAt(3)).toEqual(slim)
  expect(await frameAt(4)).toEqual({ width: undefined, border: 'round', padding: 1 })
})

test('the next message carries what changed, once', async ($, on) => {
  const { say, toasts, prompts } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old]))
  await say(snapshot('Green', [old, run()]))
  await say(snapshot('Green', [old, passed]))

  await $.prompt.submit({ text: 'hello', ...TYPED })
  await $.prompt.submit({ text: 'again', ...TYPED })

  expect(prompts.map(p => p.text)).toEqual(['hello', 'again'])
  expect(prompts[0]!.context!.join()).toContain('CI on main passed (https://ci/1)')
  expect(prompts[1]!.context).toBe(undefined)
})

const type = async ($: Engine, args: string) =>
  (await $.command.run({ command: 'greenlight', args, origin: TYPED.origin, presentation: { isFullscreen: false, columns: 80 } })).text

test('news can be switched off, and what was asked for still comes', async ($, on) => {
  const { say, toasts, prompts, happened } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old]))
  expect(await type($, 'off')).toContain('Build news is off. That goes for all your sessions.')
  expect(happened).toEqual(['open']) // changing it leaves the pane alone

  await say(snapshot('Green', [old, run()]))
  await $.prompt.submit({ text: 'hello', ...TYPED })
  expect(toasts).toEqual([])
  expect(prompts[0]!.context).toBe(undefined)
  expect(await lightOf($)).toContain('CI on main')

  await $.tool.call({ tool: 'mcp__greenlight__watch_builds' })
  await say(snapshot('Red', [old, failed]))
  expect(toasts).toEqual([])
  expect(prompts[1]!.text).toContain('App / CI on main failed')

  expect(await type($, 'ON')).toContain('Build news is on, for every project.')
  await say(snapshot('Red', [old, failed, run({ id: 3 })]))
  expect(toasts).toEqual(['● App / CI on main started building'])
})

test('news can be kept to some projects', async ($, on) => {
  const { say, toasts, prompts } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old]))
  const answer = await type($, 'only docs, Nowhere')
  expect(answer).toContain('Build news is only about “docs” and “Nowhere”.')
  expect(answer).toContain('No build has “docs” or “Nowhere” in its name so far.')

  const builds = [run(), run({ id: 2, pipeline: 'Docs' }), run({ id: 3, project: 'Docs-site' })]
  await say(snapshot('Green', [old, ...builds]))
  expect(toasts).toEqual(['● App / Docs on main started building', '● Docs-site / CI on main started building'])
  expect(await type($, 'only docs')).not.toContain('No build has')

  await $.prompt.submit({ text: 'hello', ...TYPED })
  expect(prompts[0]!.context!.join()).toContain('App / Docs on main')
  expect(prompts[0]!.context!.join()).not.toContain('App / CI on main')
})

test('what another session chose counts here too, also for news that is already waiting', async ($, on) => {
  const kept: Record<string, unknown> = { only: ['docs'] }
  const { say, toasts, prompts, clock } = stage(on, kept)
  await $.session.start(START)
  await say(snapshot('Green', [old]))
  await say(snapshot('Green', [old, run(), run({ id: 2, pipeline: 'Docs' })]))
  expect(toasts).toEqual(['● App / Docs on main started building'])

  kept.only = []
  await $.prompt.submit({ text: 'hello', ...TYPED })
  expect(prompts[0]!.context).toBe(undefined)

  const shown = type($, '')
  await clock.advance(250)
  expect(await shown).toBe('2 builds running. Build news is off.')
})

test('words it does not know change nothing', async ($, on) => {
  const kept = { only: ['docs'] }
  stage(on, kept)
  await $.session.start(START)
  for (const words of ['only', 'only ,', 'quiet please']) expect(await type($, words)).toContain('Say /greenlight off')
  expect(kept.only).toEqual(['docs'])
})

test('a session that asked is told, once, and nobody else is woken', async ($, on) => {
  const { say, toasts, prompts } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old]))
  await say(snapshot('Green', [old, run(), run({ id: 2, pipeline: 'Docs' })]))
  expect(prompts.length).toBe(0)

  const asked = await $.tool.call({ tool: 'mcp__greenlight__watch_builds', pipeline: 'ci' })
  expect(String(asked.result)).toContain('Matching and running now:\n- App / CI on main')

  await say(snapshot('Green', [old, run(), { ...passed, id: 2, pipeline: 'Docs' }]))
  expect(prompts.length).toBe(0)

  await say(snapshot('Red', [old, failed]))
  expect(prompts[0]!.text).toContain('App / CI on main failed')
  expect(prompts[0]!.wait).toBe(false)

  await say(snapshot('Red', [old, failed, run({ id: 3 })]))
  await say(snapshot('Red', [old, failed, { ...passed, id: 3 }]))
  expect(prompts.length).toBe(1)
})

test('it can be told to stop', async ($, on) => {
  const { say, toasts, prompts } = stage(on)
  await $.session.start(START)
  await say(snapshot('Green', [old, run()]))
  await $.tool.call({ tool: 'mcp__greenlight__watch_builds', keep: true })
  await $.tool.call({ tool: 'mcp__greenlight__watch_builds', stop: true })
  await say(snapshot('Green', [old, passed]))
  expect(prompts.length).toBe(0)
})

test('"switched off" is told apart from "not running"', async ($, on) => {
  const { say } = stage(on)
  await $.session.start(START)
  await say('{"t":"bye","reason":"disabled"}')
  const ask = async () => String((await $.tool.call({ tool: 'mcp__greenlight__builds' })).result)
  expect(await ask()).toContain('Local API is switched off.')
})

test('Claude can ask how the builds are', async ($, on) => {
  const { say } = stage(on)
  await $.session.start(START)
  await say(snapshot('Red', [old, failed]))
  const ask = async () => String((await $.tool.call({ tool: 'mcp__greenlight__builds', pipeline: 'ci' })).result)
  const answer = await ask()
  expect(answer).toContain('Greenlight shows Red. Because.')
  expect(answer).toContain('App / CI on main: failed')
  expect(answer.includes('Old')).toBe(false)
})

const HELPER = 'Greenlight.AgentHook.exe'
const waiting = (reason: string) => `{"hook_event_name":"GreenlightWaiting","session_id":"abc","reason":"${reason}"}`
const answered = (reason: string) => `{"hook_event_name":"GreenlightAnswered","session_id":"abc","reason":"${reason}"}`

test('the crosswalk hears that Claude is waiting, and that it was answered, once each', async ($, on) => {
  const { said, write, clock } = stage(on)
  write(HELPER, '')
  await $.session.state({ status: 'busy' })
  await clock.advance(1)
  expect(said).toEqual([answered('busy')]) // in case the plugin was reloaded under a question
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.advance(399)
  expect(said.length).toBe(1)
  await clock.advance(1)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  await clock.advance(400)
  await $.session.state({ status: 'busy' })
  await $.session.state({ status: 'idle' })
  await $.session.state({ status: 'busy' })
  await clock.advance(400)
  expect(said.slice(1)).toEqual([waiting('waiting'), answered('busy')])
})

test('a prompt that a program answers at once never reaches the crosswalk', async ($, on) => {
  const { said, write, clock } = stage(on)
  write(HELPER, '')
  await $.session.state({ status: 'busy' })
  await clock.advance(1)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.advance(100)
  await $.session.state({ status: 'busy' })
  await clock.advance(1_000)
  expect(said.length).toBe(1)
})

test('a menu you opened yourself is not Claude waiting for you', async ($, on) => {
  const { said, write, clock } = stage(on)
  write(HELPER, '')
  await $.session.state({ status: 'waiting', waitingFor: 'dialog open' })
  await clock.advance(1_000)
  expect(said).toEqual([answered('idle')])
})

test('without the crosswalk set up, nothing is run', async ($, on) => {
  const { said, clock } = stage(on)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.advance(1_000)
  expect(said).toEqual([])
})
