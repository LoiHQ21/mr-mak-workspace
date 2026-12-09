// Hash routing: #/<entityId>/<stepIndex>. Step -1 uses the card's default.
// Plain <a href> hash links do the navigation; App listens to hashchange.

export interface Route {
  id: string | null
  step: number
}

export function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '')
  if (!raw) return { id: null, step: -1 }
  const [id, stepRaw] = raw.split('/')
  const step = Number(stepRaw)
  return {
    id: decodeURIComponent(id),
    step: Number.isInteger(step) && step >= 0 ? step : -1,
  }
}

export function entityHash(id: string, step = -1): string {
  const base = `#/${encodeURIComponent(id)}`
  return step >= 0 ? `${base}/${step}` : base
}

export function resolveStep(count: number, requested: number, preferred?: number): number {
  const valid = (value: number | undefined): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < count
  return valid(requested) ? requested : valid(preferred) ? preferred : count - 1
}

// #/projects is the list of game projects; #/projects/<id> is one project.
// No Workspace card uses the id "projects", so the two never collide.
export type ProjectsRoute = { page: 'list' } | { page: 'project'; id: string }

export function parseProjectsHash(): ProjectsRoute | null {
  const [section, id] = window.location.hash.replace(/^#\/?/, '').split('/')
  if (section !== 'projects') return null
  return id ? { page: 'project', id: decodeURIComponent(id) } : { page: 'list' }
}
