import type { Light } from '../types'

/** Top to bottom, as they stand. */
export const LAMPS = [
  { light: 'Red', y: 17, lit: '#ff5f56', unlit: '#4a2523' },
  { light: 'Yellow', y: 43, lit: '#ffc83d', unlit: '#4a3d1c' },
  { light: 'Green', y: 69, lit: '#4fd06a', unlit: '#1f4028' },
] as const

/** Greenlight's stoplight. The lit lamp breathes while something is building. */
export const stoplight = (light: Light, isBuilding: boolean): string => {
  const lamps = LAMPS.map(lamp => {
    if (lamp.light !== light) return `<circle cx="18" cy="${lamp.y}" r="10" fill="${lamp.unlit}"/>`

    const breathe = isBuilding
      ? '<animate attributeName="opacity" values="1;0.3;1" dur="1.8s" repeatCount="indefinite"/>'
      : ''
    return `<circle cx="18" cy="${lamp.y}" r="10" fill="${lamp.unlit}"/><g>${breathe}<circle cx="18" cy="${lamp.y}" r="13" fill="${lamp.lit}" opacity="0.25"/><circle cx="18" cy="${lamp.y}" r="10" fill="${lamp.lit}"/><circle cx="15" cy="${lamp.y - 3}" r="3" fill="#fff" opacity="0.45"/></g>`
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 86" width="36" height="86"><rect x="1" y="1" width="34" height="84" rx="9" fill="#17191c" stroke="#3a3e44" stroke-width="1.5"/>${lamps.join('')}</svg>`
}

/** The same for a surface that draws no pictures. */
export const COLOR: Record<Light, string> = {
  Red: '#ff5f56',
  Yellow: '#e0a800',
  Green: '#3fb959',
  Unknown: '#8a8a8a',
}
