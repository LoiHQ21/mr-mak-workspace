import { useState } from 'react'
import { currentStatusEntry, gameStatuses, gameStatusLabels, platformLabel, reasonLabel, type GameStatus } from '../../desktop/service/game-project-schema.mjs'
import { AddProjectDialog, LocateDialog, RemoveButton } from './ProjectForms'
import { fullDate, projectsHash, relativeTime, useProjectData, type ProjectList, type ProjectSummary } from './data'
import './projects.css'

type Filter = 'all' | GameStatus
const FILTER_KEY = 'mrmak.projects-filter'
const savedFilter = (): Filter => { try { const value = sessionStorage.getItem(FILTER_KEY); return value === 'all' || gameStatuses.includes(value as GameStatus) ? value as Filter : 'all' } catch { return 'all' } }

export function StatusBadge({ project }: { project: ProjectSummary }) {
  const game = project.game!
  const entry = currentStatusEntry(game)
  const reason = reasonLabel(game.status, entry?.reason)
  return <span className="project-status-group"><span className={`project-status status-${game.status}`}>{gameStatusLabels[game.status]}</span>{reason && <span className="project-reason">{reason}</span>}</span>
}

function Tile({ project }: { project: ProjectSummary }) {
  const [locating, setLocating] = useState(false)
  if (project.state !== 'ok') return <div className="project-tile project-tile-problem" data-project-id={project.id}>
    <div className="project-tile-top"><span className="project-status status-problem">{project.state === 'missing' ? 'Folder not found' : 'Cannot read'}</span></div>
    <h2>{project.name}</h2>
    <p className="project-tile-path" title={project.folder}>{project.folder}</p>
    <p className="project-tile-description">{project.state === 'missing' ? 'The folder was moved, renamed or deleted.' : project.error}</p>
    <div className="project-tile-actions">{project.state === 'missing' && <button type="button" onClick={() => setLocating(true)}>Locate folder</button>}<RemoveButton project={project} /></div>
    {locating && <LocateDialog project={project} onClose={() => setLocating(false)} />}
  </div>
  const game = project.game!
  return <a className={`project-tile status-${game.status}`} href={projectsHash(project.id)} data-project-id={project.id}>
    <div className="project-tile-top"><StatusBadge project={project} /></div>
    <h2>{game.title}</h2>
    {game.genres.length > 0 && <div className="project-genres">{game.genres.map(genre => <span key={genre}>{genre}</span>)}</div>}
    {game.platforms.length > 0 && <p className="project-platforms">{game.platforms.map(platformLabel).join(' · ')}</p>}
    {game.description && <p className="project-tile-description">{game.description}</p>}
    <footer className="project-tile-footer">
      <span title={project.gdd ? fullDate(project.gdd.updatedAt) : undefined}>{project.gdd ? `GDD updated ${relativeTime(project.gdd.updatedAt)}` : 'No GDD yet'}</span>
      <span className="project-tile-folder" title={project.folder}>{project.name}</span>
    </footer>
  </a>
}

export default function ProjectsPage() {
  const { value, error } = useProjectData<ProjectList>('/game-projects')
  const [filter, setFilterState] = useState<Filter>(savedFilter)
  const [adding, setAdding] = useState(false)
  const setFilter = (next: Filter) => { setFilterState(next); try { sessionStorage.setItem(FILTER_KEY, next) } catch { /* The filter simply resets. */ } }
  const projects = value?.projects || []
  const status = (project: ProjectSummary) => project.game?.status
  const count = (item: Filter) => projects.filter(project => item === 'all' ? status(project) !== 'archived' : status(project) === item).length
  const shown = projects
    .filter(project => filter === 'all' ? status(project) !== 'archived' : status(project) === filter)
    .sort((a, b) => Number(b.state !== 'ok') - Number(a.state !== 'ok') || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || (a.game?.title || a.name).localeCompare(b.game?.title || b.name))
  return <section className="projects-page" aria-label="Projects">
    <header className="projects-head">
      <div><span className="projects-kicker">Projects</span><h1>Your games</h1>{value && <p>{projects.length === 1 ? '1 project' : `${projects.length} projects`}{count('archived') > 0 && ` · ${count('archived')} archived`}</p>}</div>
      <button type="button" className="project-primary" onClick={() => setAdding(true)}>+ Add project</button>
    </header>
    {projects.length > 0 && <nav className="projects-filters" aria-label="Filter by status">
      {(['all', ...gameStatuses] as Filter[]).map(item => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'all' ? 'All' : gameStatusLabels[item]}<span>{count(item)}</span></button>)}
    </nav>}
    {error && <p className="project-error" role="alert">{error.message}</p>}
    {!value && !error && <p className="projects-empty" role="status">Loading projects…</p>}
    {value && !projects.length && <div className="projects-empty">
      <h2>No projects yet</h2>
      <p>Add the folder of a game you are working on. Its details are saved in a small <code>game.json</code> file in that folder, and its design document in <code>GDD.md</code>.</p>
      <button type="button" className="project-primary" onClick={() => setAdding(true)}>Add your first project</button>
    </div>}
    {value && projects.length > 0 && !shown.length && <p className="projects-empty">{filter === 'all' ? 'Every project is archived. Choose Archived to see them.' : `No ${gameStatusLabels[filter as GameStatus].toLowerCase()} projects.`}</p>}
    <div className="projects-grid">{shown.map(project => <Tile key={project.id} project={project} />)}</div>
    {adding && <AddProjectDialog genres={value?.genres || []} onClose={() => setAdding(false)} />}
  </section>
}
