import type { Build, Light, Now, Watch } from '../types'

export type BuildEvent = { kind: 'started' | 'finished'; build: Build }

/** The first Greenlight that writes down how the builds are, which is all a plugin can read. */
export const NEEDS = '1.0.52'

export const NOTHING: Now = {
  link: 'looking',
  light: 'Unknown',
  isBuilding: false,
  reason: '',
  running: [],
  recent: [],
}

/**
 * Pipeline and branch names are written by whoever pushed the branch, and they end up in front of
 * Claude. One line, and short, so a name can only ever look like a name.
 */
export const clean = (text: unknown, longest = 60): string => {
  const line = String(text ?? '').replace(/[\s\p{C}]+/gu, ' ').trim()
  return line.length > longest ? `${line.slice(0, longest - 1)}…` : line
}

const keyOf = (b: Build) => `${b.provider}/${b.project}/${b.id}`

export const isRunning = (b: Build) => b.status === 'InProgress' || b.status === 'Cancelling'
export const isDone = (b: Build) => b.status === 'Completed'
export const isBad = (b: Build) => isDone(b) && (b.result === 'Failed' || b.result === 'PartiallySucceeded')

const timeOf = (b: Build) => Date.parse(b.finishedAt ?? b.queuedAt) || 0

const LIGHTS: readonly string[] = ['Unknown', 'Green', 'Yellow', 'Red']

/** Reads one snapshot. A field a later Greenlight adds, drops or renames costs that field alone. */
export const parse = (data: Record<string, unknown>): { now: Now; builds: Build[] } => {
  const rows = Array.isArray(data.builds) ? (data.builds as Record<string, unknown>[]) : []
  const builds = rows.map(b => ({
    id: Number(b.id) || 0,
    provider: clean(b.provider),
    project: clean(b.project),
    pipeline: clean(b.pipeline),
    branch: clean(String(b.branch ?? '').replace(/^refs\/heads\//, '')),
    status: clean(b.status),
    result: clean(b.result),
    queuedAt: clean(b.queuedAt),
    ...(b.finishedAt ? { finishedAt: clean(b.finishedAt) } : {}),
    webUrl: /^https?:\/\/[^\s"'<>]+$/.test(String(b.webUrl)) ? String(b.webUrl).slice(0, 500) : '',
  }))

  return {
    builds,
    now: {
      link: 'live',
      light: (LIGHTS.includes(String(data.status)) ? data.status : 'Unknown') as Light,
      isBuilding: data.isBuilding === true,
      reason: clean(data.reason, 160),
      running: builds.filter(isRunning).slice(0, 20),
      recent: builds
        .filter(isDone)
        .sort((a, b) => timeOf(b) - timeOf(a))
        .slice(0, 20),
    },
  }
}

/**
 * Greenlight sends how things stand, not what happened, so this remembers how they stood.
 *
 * Nothing is an event until there is something to compare with. After that, a run never seen
 * before counts only if it finished since: a connection added in Greenlight brings a week of old
 * runs with it, and Greenlight restarting brings back the ones already known.
 */
export class Memory {
  private known = new Map<string, Build>()
  private since = 0

  next(builds: readonly Build[], at: number): BuildEvent[] {
    const isFirst = this.since === 0
    const events: BuildEvent[] = []

    for (const build of builds) {
      const before = this.known.get(keyOf(build))
      this.known.delete(keyOf(build))
      this.known.set(keyOf(build), build)
      if (isFirst) continue

      if (isRunning(build) && !(before && isRunning(before))) {
        events.push({ kind: 'started', build })
      } else if (isDone(build) && (before ? !isDone(before) : timeOf(build) > this.since)) {
        events.push({ kind: 'finished', build })
      }
    }

    if (isFirst && builds.length > 0) this.since = at
    for (const key of this.known.keys()) {
      if (this.known.size <= 1000) break
      this.known.delete(key)
    }
    return events
  }

  /** Whether any build seen so far has this in its project or pipeline name. */
  knows(part: string): boolean {
    return [...this.known.values()].some(build => concerns(build, part, ''))
  }
}

const RESULT: Record<string, string> = {
  Succeeded: 'passed',
  Failed: 'failed',
  PartiallySucceeded: 'partly succeeded',
  Cancelled: 'was cancelled',
}

export const nameOf = (b: Build) =>
  `${b.project && !b.pipeline.includes(b.project) ? `${b.project} / ` : ''}${b.pipeline}${b.branch ? ` on ${b.branch}` : ''}`

export const resultOf = (b: Build) => RESULT[b.result] ?? 'finished'

export const tell = ({ kind, build }: BuildEvent) =>
  `${nameOf(build)} ${kind === 'started' ? 'started building' : resultOf(build)}`

const has = (text: string, part: string) => text.toLowerCase().includes(part.toLowerCase())

export const concerns = (build: Build, pipeline: string, branch: string) =>
  has(`${build.project} / ${build.pipeline}`, pipeline) && has(build.branch, branch)

export const matches = (watch: Watch, { kind, build }: BuildEvent) =>
  (watch.when === 'both' || watch.when === kind) && concerns(build, watch.pipeline, watch.branch)

/**
 * Whose builds a person wants news of: parts of project or pipeline names. None means no news at all,
 * and undefined is everybody's.
 */
export type Only = readonly string[] | undefined

export const isNews = (only: Only, build: Build) => only === undefined || only.some(part => concerns(build, part, ''))

/** Reads what was typed after /greenlight. Null is for words that mean nothing here. */
export const choose = (words: string): { only: Only } | null => {
  if (/^(on|all)$/i.test(words)) return { only: undefined }
  if (/^(off|none)$/i.test(words)) return { only: [] }

  const names = /^only\s+(.+)$/is.exec(words)?.[1]?.split(',').map(name => clean(name)).filter(Boolean) ?? []
  return names.length > 0 ? { only: names } : null
}

export const describe = (only: Only): string => {
  if (only === undefined) return 'Build news is on, for every project.'
  if (only.length === 0) return 'Build news is off.'
  return `Build news is only about ${only.map(name => `“${name}”`).join(' and ')}.`
}

/** The words beside the light. */
export const headline = (now: Now): string => {
  if (now.link === 'looking') return 'Looking for Greenlight'
  if (now.link === 'off') return 'Local API is switched off'
  if (now.link === 'gone') return 'Greenlight isn’t running'
  if (now.isBuilding) return now.running.length > 1 ? `${now.running.length} builds running` : 'Building'
  return { Green: 'All passing', Yellow: 'Waiting', Red: 'Build failed', Unknown: 'No builds yet' }[now.light]
}

/** The answer to "how are the builds?", for Claude. */
export const report = (now: Now, pipeline: string, branch: string): string => {
  if (now.link !== 'live') {
    return `${headline(now)}. There is no build status until Greenlight ${NEEDS} or newer is running on this PC with its local API switched on (Settings, Local API).`
  }

  const line = (b: Build) =>
    `- ${nameOf(b)}: ${isRunning(b) ? `running, queued ${b.queuedAt}` : `${resultOf(b)} ${b.finishedAt ?? ''}`.trim()}${b.webUrl ? ` ${b.webUrl}` : ''}`
  const running = now.running.filter(b => concerns(b, pipeline, branch))
  const recent = now.recent.filter(b => concerns(b, pipeline, branch))

  return [
    `Greenlight shows ${now.light}${now.isBuilding ? ', building' : ''}. ${now.reason}`,
    running.length ? `Running now:\n${running.map(line).join('\n')}` : 'Nothing matching is running now.',
    recent.length ? `Finished, newest first:\n${recent.map(line).join('\n')}` : 'Nothing matching among the latest results.',
  ].join('\n\n')
}
