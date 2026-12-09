import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../desktop/client'
import ProjectPicker from '../desktop/ProjectPicker'
import { GAME_MAX_GENRES, gamePlatforms, gameStatuses, gameStatusLabels, startStatuses, statusReasons, type GameDetails, type GamePlatform, type GameStatus } from '../../desktop/service/game-project-schema.mjs'
import { changedProjects, errorText, projectsHash, type FolderProbe, type ProjectSummary } from './data'

export function Dialog({ label, onClose, busy, children }: { label: string; onClose: () => void; busy?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const node = dialog.current; node?.showModal(); return () => node?.close() }, [])
  return createPortal(<dialog ref={dialog} className="project-dialog" aria-label={label} onCancel={event => { event.preventDefault(); if (!busy) onClose() }} onKeyDown={event => event.stopPropagation()}>
    <div className="project-dialog-heading"><h2>{label}</h2><button type="button" className="project-dialog-close" aria-label={`Close ${label.toLowerCase()}`} disabled={busy} onClick={onClose}>×</button></div>
    {children}
  </dialog>, document.body)
}

function GenreInput({ value, onChange, suggestions }: { value: string[]; onChange: (genres: string[]) => void; suggestions: string[] }) {
  const [draft, setDraft] = useState('')
  const full = value.length >= GAME_MAX_GENRES
  const taken = (genre: string) => value.some(item => item.toLowerCase() === genre.toLowerCase())
  function add(...raws: string[]) {
    const next = [...value]
    for (const raw of raws) {
      const genre = raw.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
      if (!genre || next.length >= GAME_MAX_GENRES || next.some(item => item.toLowerCase() === genre.toLowerCase())) continue
      // Reuse the spelling of a genre used before, so the same tag is not entered twice.
      next.push(suggestions.find(item => item.toLowerCase() === genre.toLowerCase()) || genre)
    }
    if (next.length !== value.length) onChange(next)
    setDraft('')
  }
  const offered = suggestions.filter(item => !taken(item) && item.toLowerCase().includes(draft.trim().toLowerCase())).slice(0, 12)
  return <div className="genre-field">
    <span className="project-field-label">Genre <small>Type a genre and press Enter, or pick one you used before</small></span>
    <div className="genre-box">
      {value.map(genre => <span className="genre-chip" key={genre}>{genre}<button type="button" aria-label={`Remove genre ${genre}`} onClick={() => onChange(value.filter(item => item !== genre))}>×</button></span>)}
      <input aria-label="Add a genre" placeholder={full ? `Up to ${GAME_MAX_GENRES} genres` : value.length ? 'Add another…' : 'Platformer, roguelike…'} maxLength={40} value={draft} disabled={full}
        onChange={event => { const parts = event.target.value.split(','); if (parts.length > 1) { add(...parts.slice(0, -1)); setDraft(parts[parts.length - 1]) } else setDraft(event.target.value) }}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(draft) } else if (event.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)) }}
        onBlur={() => { if (draft.trim()) add(draft) }} />
    </div>
    {offered.length > 0 && !full && <div className="genre-suggestions" aria-label="Genres you used before">{offered.map(genre => <button type="button" key={genre} onClick={() => add(genre)}>+ {genre}</button>)}</div>}
  </div>
}

export function DetailsFields({ value, onChange, genres, disabled }: { value: GameDetails; onChange: (details: GameDetails) => void; genres: string[]; disabled?: boolean }) {
  const toggle = (platform: GamePlatform) => onChange({ ...value, platforms: value.platforms.includes(platform) ? value.platforms.filter(item => item !== platform) : gamePlatforms.map(item => item.id).filter(id => id === platform || value.platforms.includes(id)) })
  return <fieldset className="project-details-fields" disabled={disabled}>
    <legend className="project-sr">Project details</legend>
    <label className="project-field">Title<input required maxLength={120} value={value.title} onChange={event => onChange({ ...value, title: event.target.value.replace(/[\r\n]+/g, ' ') })} /></label>
    <GenreInput value={value.genres} onChange={genres => onChange({ ...value, genres })} suggestions={genres} />
    <fieldset className="platform-field"><legend className="project-field-label">Platforms <small>Pick all that apply</small></legend>
      <div className="platform-options">{gamePlatforms.map(platform => <label key={platform.id} className={value.platforms.includes(platform.id) ? 'selected' : ''}><input type="checkbox" checked={value.platforms.includes(platform.id)} onChange={() => toggle(platform.id)} />{platform.label}</label>)}</div>
    </fieldset>
    <label className="project-field">Description<textarea rows={3} maxLength={4000} placeholder="What is the game, in a few sentences?" value={value.description || ''} onChange={event => onChange({ ...value, description: event.target.value })} /></label>
  </fieldset>
}

const cleanDetails = (details: GameDetails): GameDetails => ({ title: details.title.trim(), genres: details.genres, platforms: details.platforms, description: details.description?.trim() || '' })

function FolderField({ folder, setFolder, label }: { folder: string; setFolder: (value: string) => void; label: string }) {
  return <div className="project-folder-field">
    <ProjectPicker cwd={folder} choose={setFolder} hideWorkspace />
    <label className="project-field">{label}<input required spellCheck={false} placeholder="D:\Games\My Game" value={folder} onChange={event => setFolder(event.target.value)} /></label>
  </div>
}

export function AddProjectDialog({ genres, onClose }: { genres: string[]; onClose: () => void }) {
  const [folder, setFolder] = useState('')
  const [probe, setProbe] = useState<FolderProbe | null>(null), [probeError, setProbeError] = useState('')
  const [details, setDetails] = useState<GameDetails>({ title: '', genres: [], platforms: [], description: '' })
  const [titleTouched, setTitleTouched] = useState(false)
  const [status, setStatus] = useState<GameStatus>('idea')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const changeFolder = (value: string) => { setFolder(value); setProbe(null); setProbeError('') }
  useEffect(() => {
    if (!folder.trim()) return
    let current = true
    const timer = window.setTimeout(() => {
      api<FolderProbe>(`/game-projects/probe?folder=${encodeURIComponent(folder.trim())}`)
        .then(result => { if (!current) return; setProbe(result); if (!titleTouched) setDetails(previous => ({ ...previous, title: result.name })) })
        .catch(failure => { if (current) setProbeError(errorText(failure)) })
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [folder, titleTouched])
  const existing = probe?.game, listed = probe?.listedId
  const ready = !!probe && !listed && !probe.error && (!!existing || !!details.title.trim())
  async function add() {
    if (!ready || busy) return
    setBusy(true); setError('')
    try {
      const project = await api<ProjectSummary>('/game-projects', { folder: probe!.folder, details: cleanDetails(details), status })
      changedProjects(); location.hash = projectsHash(project.id); onClose()
    } catch (failure) { setError(errorText(failure)); setBusy(false) }
  }
  return <Dialog label="Add a project" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void add() }}>
      <FolderField folder={folder} setFolder={changeFolder} label="Game folder" />
      {probeError && <p className="project-error" role="alert">{probeError}</p>}
      {probe?.error && <p className="project-error" role="alert">This folder has a game.json that cannot be read: {probe.error}</p>}
      {listed && <p className="project-note" role="status">This folder is already in your projects. <a href={projectsHash(listed)} onClick={onClose}>Open it</a></p>}
      {existing && !listed && <p className="project-note" role="status">This folder already has a game.json for <strong>{existing.title}</strong>. It will be added as it is.</p>}
      {probe && !existing && !listed && !probe.error && <>
        <p className="project-note">A <code>game.json</code> file with these details will be added to the folder.</p>
        <DetailsFields value={details} onChange={next => { if (next.title !== details.title) setTitleTouched(true); setDetails(next) }} genres={genres} disabled={busy} />
        <label className="project-field">Status<select value={status} disabled={busy} onChange={event => setStatus(event.target.value as GameStatus)}>{startStatuses.map(item => <option key={item} value={item}>{gameStatusLabels[item]}</option>)}</select></label>
      </>}
      {error && <p className="project-error" role="alert">{error}</p>}
      <footer className="project-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="project-primary" disabled={!ready || busy}>{busy ? 'Adding…' : 'Add project'}</button></footer>
    </form>
  </Dialog>
}

export function EditDetailsDialog({ project, genres, onClose, onSaved }: { project: ProjectSummary; genres: string[]; onClose: () => void; onSaved: (project: ProjectSummary) => void }) {
  const game = project.game!
  const [details, setDetails] = useState<GameDetails>({ title: game.title, genres: game.genres, platforms: game.platforms, description: game.description || '' })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function save() {
    if (busy || !details.title.trim()) return
    setBusy(true); setError('')
    try { const saved = await api<ProjectSummary>(`/game-projects/${encodeURIComponent(project.id)}`, { revision: project.revision, details: cleanDetails(details) }, 'PATCH'); changedProjects(); onSaved(saved); onClose() }
    catch (failure) { setError(errorText(failure)); setBusy(false) }
  }
  return <Dialog label="Edit details" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <DetailsFields value={details} onChange={setDetails} genres={genres} disabled={busy} />
      {error && <p className="project-error" role="alert">{error}</p>}
      <footer className="project-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="project-primary" disabled={busy || !details.title.trim()}>{busy ? 'Saving…' : 'Save details'}</button></footer>
    </form>
  </Dialog>
}

export function StatusDialog({ project, onClose, onSaved }: { project: ProjectSummary; onClose: () => void; onSaved: (project: ProjectSummary) => void }) {
  const current = project.game!.status
  const [status, setStatus] = useState<GameStatus>(current)
  const [reason, setReason] = useState(''), [note, setNote] = useState(''), [lesson, setLesson] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const reasons = status === 'pending' || status === 'archived' ? statusReasons[status] : null
  const needsNote = reason === 'other' && !note.trim()
  const ready = (status !== current || !!reasons) && (!reasons || !!reason) && !needsNote
  async function save() {
    if (!ready || busy) return
    setBusy(true); setError('')
    try {
      const saved = await api<ProjectSummary>(`/game-projects/${encodeURIComponent(project.id)}/status`, { revision: project.revision, status, ...(reasons ? { reason } : {}), ...(note.trim() ? { note } : {}), ...(status === 'archived' && lesson.trim() ? { lesson } : {}) })
      changedProjects(); onSaved(saved); onClose()
    } catch (failure) { setError(errorText(failure)); setBusy(false) }
  }
  return <Dialog label="Change status" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <fieldset className="status-options" disabled={busy}><legend className="project-field-label">Status</legend>
        {gameStatuses.map(item => <label key={item} className={`status-option status-${item}${status === item ? ' selected' : ''}`}><input type="radio" name="status" checked={status === item} onChange={() => { setStatus(item); setReason('') }} />{gameStatusLabels[item]}{item === current && <small>current</small>}</label>)}
      </fieldset>
      {reasons && <fieldset className="reason-options" disabled={busy}><legend className="project-field-label">Why is it {gameStatusLabels[status].toLowerCase()}?</legend>
        {reasons.map(item => <label key={item.id} className={reason === item.id ? 'selected' : ''}><input type="radio" name="reason" checked={reason === item.id} onChange={() => setReason(item.id)} />{item.label}</label>)}
      </fieldset>}
      <label className="project-field"><span>Note <small>{reason === 'other' ? 'Required: describe the reason' : 'Optional'}</small></span><textarea rows={3} maxLength={4000} disabled={busy} value={note} onChange={event => setNote(event.target.value)} placeholder={status === 'pending' ? 'What is it waiting for, or where is it stuck?' : 'Anything to remember about this change'} /></label>
      {status === 'archived' && <label className="project-field"><span>What did you learn? <small>Optional</small></span><textarea rows={3} maxLength={4000} disabled={busy} value={lesson} onChange={event => setLesson(event.target.value)} placeholder="What would you do differently next time?" /></label>}
      {status === 'archived' && <p className="project-note">Archiving keeps the folder and all its files. You can restore the project later.</p>}
      {error && <p className="project-error" role="alert">{error}</p>}
      <footer className="project-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="project-primary" disabled={!ready || busy}>{busy ? 'Saving…' : status === 'archived' && current !== 'archived' ? 'Archive project' : 'Change status'}</button></footer>
    </form>
  </Dialog>
}

export function LocateDialog({ project, onClose }: { project: ProjectSummary; onClose: () => void }) {
  const [folder, setFolder] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function locate() {
    if (busy || !folder.trim()) return
    setBusy(true); setError('')
    try { await api(`/game-projects/${encodeURIComponent(project.id)}/locate`, { folder: folder.trim() }); changedProjects(); onClose() }
    catch (failure) { setError(errorText(failure)); setBusy(false) }
  }
  return <Dialog label="Locate folder" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void locate() }}>
      <p className="project-note"><strong>{project.game?.title || project.name}</strong> was in <code>{project.folder}</code>. Choose the folder it moved to. It must contain its <code>game.json</code>.</p>
      <FolderField folder={folder} setFolder={setFolder} label="New folder" />
      {error && <p className="project-error" role="alert">{error}</p>}
      <footer className="project-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="project-primary" disabled={busy || !folder.trim()}>{busy ? 'Locating…' : 'Use this folder'}</button></footer>
    </form>
  </Dialog>
}

export function RemoveButton({ project, onRemoved }: { project: ProjectSummary; onRemoved?: () => void }) {
  const [confirming, setConfirming] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function remove() {
    setBusy(true); setError('')
    try { await api(`/game-projects/${encodeURIComponent(project.id)}`, undefined, 'DELETE'); changedProjects(); onRemoved?.() }
    catch (failure) { setError(errorText(failure)); setBusy(false) }
  }
  if (!confirming) return <button type="button" className="project-quiet" onClick={() => setConfirming(true)}>Remove from list</button>
  return <span className="project-remove-confirm" role="group" aria-label="Confirm removal">
    <span>Remove it from your projects? The folder and its files stay.</span>
    <button type="button" className="project-danger" disabled={busy} onClick={() => void remove()}>Remove</button>
    <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
    {error && <span className="project-error" role="alert">{error}</span>}
  </span>
}
