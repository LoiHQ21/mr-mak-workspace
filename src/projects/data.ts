import { useCallback, useEffect, useRef, useState } from 'react'
import { api, onServiceEvent } from '../desktop/client'
import type { Preview } from '../desktop/types'
import type { GameProject } from '../../desktop/service/game-project-schema.mjs'

export interface ProjectSummary {
  id: string; folder: string; name: string; addedAt: string | null
  state: 'ok' | 'missing' | 'invalid'; error?: string
  game?: GameProject; revision?: string; gdd?: { updatedAt: string } | null; updatedAt?: string
}
export interface ProjectDetail extends ProjectSummary { gddDocument: Preview | null }
export interface ProjectList { projects: ProjectSummary[]; genres: string[] }
export interface FolderProbe { folder: string; name: string; listedId: string | null; game: GameProject | null; gdd?: boolean; error?: string }

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)
export const projectsHash = (id?: string) => id ? `#/projects/${encodeURIComponent(id)}` : '#/projects'
export const changedProjects = () => window.dispatchEvent(new Event('mrmak-projects-changed'))

/** Reads a projects endpoint and follows changes: service events, focus, and a
 *  slow poll for edits that agents make to game.json or GDD.md on disk. */
export function useProjectData<T>(route: string) {
  const [value, setValue] = useState<T | null>(null)
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null)
  const generation = useRef(0)
  const load = useCallback(async () => {
    const current = ++generation.current
    try {
      const next = await api<T>(route)
      if (current === generation.current) { setValue(next); setError(null) }
    } catch (failure) {
      if (current === generation.current) setError({ message: errorText(failure), missing: /no longer in your list/.test(errorText(failure)) })
    }
  }, [route])
  useEffect(() => {
    // Every setState in load happens after an await, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
    const refresh = () => { if (document.visibilityState !== 'hidden') void load() }
    const timer = window.setInterval(refresh, 5000)
    const off = onServiceEvent(event => { if (event.type === 'projects-changed') void load() })
    window.addEventListener('focus', refresh); window.addEventListener('mrmak-projects-changed', refresh); document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(timer); off(); window.removeEventListener('focus', refresh); window.removeEventListener('mrmak-projects-changed', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [load])
  return { value, error, reload: load }
}

export function relativeTime(iso: string | undefined | null, now = Date.now()) {
  if (!iso) return ''
  const seconds = Math.round((now - Date.parse(iso)) / 1000)
  if (seconds < 60) return 'just now'
  const steps: [number, string][] = [[60, 'minute'], [60, 'hour'], [24, 'day'], [30, 'month'], [12, 'year']]
  let value = seconds / 60
  for (let index = 0; index < steps.length; index++) {
    const [, unit] = steps[index], next = steps[index + 1]
    if (!next || value < next[0]) {
      const rounded = Math.max(1, Math.floor(value))
      if (unit === 'day' && rounded === 1) return 'yesterday'
      return `${rounded} ${unit}${rounded === 1 ? '' : 's'} ago`
    }
    value /= next[0]
  }
  return ''
}
export const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
