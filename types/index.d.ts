export type Light = 'Unknown' | 'Green' | 'Yellow' | 'Red'

/** One run of a pipeline, as Greenlight's local API sends it. */
export type Build = {
  id: number
  provider: string
  project: string
  pipeline: string
  branch: string
  /** Unknown, NotStarted, InProgress, Cancelling or Completed. */
  status: string
  /** Means something only once the status is Completed. */
  result: string
  queuedAt: string
  finishedAt?: string
  webUrl: string
}

/** What Greenlight last said. `link` is why there is nothing to say, when there isn't. */
export type Now = {
  link: 'looking' | 'live' | 'off' | 'gone'
  light: Light
  isBuilding: boolean
  reason: string
  running: Build[]
  recent: Build[]
}

/** A session's request to be told about builds. */
export type Watch = {
  when: 'started' | 'finished' | 'both'
  pipeline: string
  branch: string
  isOnce: boolean
}

declare module 'claude-code' {
  interface PluginState {
    greenlight: { now: Shaped<Now>; watches: Shaped<Watch[]> }
  }
}
