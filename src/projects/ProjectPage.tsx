import { useEffect, useState } from 'react'
import { api } from '../desktop/client'
import type { Preview } from '../desktop/types'
import { MarkdownView } from '../components/MarkdownDocument'
import { gameStatusLabels, platformLabel, reasonLabel } from '../../desktop/service/game-project-schema.mjs'
import { Dialog, EditDetailsDialog, LocateDialog, RemoveButton, StatusDialog } from './ProjectForms'
import { StatusBadge } from './ProjectsPage'
import { changedProjects, errorText, fullDate, projectsHash, relativeTime, useProjectData, type ProjectDetail, type ProjectList, type ProjectSummary } from './data'
import './projects.css'

function ImportDialog({ project, replacing, revision, onClose, onImported }: { project: ProjectDetail; replacing: boolean; revision?: string; onClose: () => void; onImported: (project: ProjectDetail) => void }) {
  const [text, setText] = useState(''), [source, setSource] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function choose(file: File) {
    if (file.size > 2 * 1024 * 1024) { setError('Choose a file of up to 2 MB.'); return }
    try { setText(await file.text()); setSource(file.name); setError('') } catch (failure) { setError(errorText(failure)) }
  }
  async function save() {
    if (busy || !text.trim()) return
    setBusy(true); setError('')
    try { const result = await api<ProjectDetail>(`/game-projects/${encodeURIComponent(project.id)}/gdd`, { mode: 'import', text, ...(replacing ? { revision } : {}) }); changedProjects(); onImported(result); onClose() }
    catch (failure) { setError(errorText(failure)); setBusy(false) }
  }
  return <Dialog label="Import a GDD" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <p className="project-note">Paste a GDD written elsewhere, for example in ChatGPT, or choose a Markdown or text file. It is saved as <code>GDD.md</code> in the project folder.</p>
      <label className="project-field">GDD text<textarea rows={12} disabled={busy} spellCheck={false} value={text} onChange={event => { setText(event.target.value); setSource('') }} placeholder="# My game…" /></label>
      <label className="project-file-choice">Or choose a file<input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" disabled={busy} onChange={event => { const file = event.target.files?.[0]; if (file) void choose(file); event.target.value = '' }} />{source && <small>Loaded {source}</small>}</label>
      {replacing && <p className="project-note project-warning">This replaces the current GDD. A copy of the current version is kept in <code>.mrmak/markdown-backups</code> in the Workspace.</p>}
      {error && <p className="project-error" role="alert">{error}</p>}
      <footer className="project-dialog-actions"><button type="button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="project-primary" disabled={busy || !text.trim()}>{busy ? 'Saving…' : replacing ? 'Replace GDD' : 'Import GDD'}</button></footer>
    </form>
  </Dialog>
}

// The GDD is an ordinary Markdown file that agents edit too. A draft is never
// replaced by a newer file on disk, and never saved over one.
function GddSection({ project, onProject }: { project: ProjectDetail; onProject: (project: ProjectDetail) => void }) {
  const file = project.gddDocument
  const fileText = file?.kind === 'text' ? { text: file.text || '', revision: file.revision || '' } : null
  const [base, setBase] = useState(fileText)
  const [draft, setDraft] = useState(fileText?.text ?? '')
  // The revision last read from disk. A save moves base ahead of it until the
  // next read catches up, which is not a change on disk.
  const [seen, setSeen] = useState(fileText?.revision ?? null)
  const [conflict, setConflict] = useState(false)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const dirty = !!base && draft !== base.text
  const adopt = (next: { text: string; revision: string } | null) => { setBase(next); setDraft(next?.text ?? ''); setConflict(false) }
  // Without a draft, follow the file on disk, including edits agents make.
  // With one, keep the draft and say that the file changed.
  if ((fileText?.revision ?? null) !== seen) {
    setSeen(fileText?.revision ?? null)
    if (fileText?.revision !== base?.revision) { if (dirty) setConflict(true); else adopt(fileText) }
  }
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const changedOnDisk = dirty && conflict
  async function start() {
    setBusy(true); setError('')
    try { const result = await api<ProjectDetail>(`/game-projects/${encodeURIComponent(project.id)}/gdd`, { mode: 'template' }); changedProjects(); onProject(result); setEditing(true); setMessage('GDD started from the template') }
    catch (failure) { setError(errorText(failure)) }
    finally { setBusy(false) }
  }
  async function save() {
    if (!dirty || busy || changedOnDisk || !file || !base) return
    setBusy(true); setError(''); setMessage('Saving…')
    try {
      const saved = await api<Preview>('/files/markdown', { path: file.path, text: draft, revision: base.revision })
      adopt({ text: saved.text || '', revision: saved.revision || '' }); setMessage('Saved'); changedProjects()
    } catch (failure) { setMessage(''); setError(errorText(failure)) }
    finally { setBusy(false) }
  }
  const imported = (result: ProjectDetail) => { onProject(result); setMessage('GDD imported') }
  return <section className="project-section project-gdd" aria-labelledby="gdd-heading">
    <div className="project-section-head">
      <h2 id="gdd-heading">GDD</h2>
      {project.gdd && <span className="project-section-meta" title={fullDate(project.gdd.updatedAt)}>GDD.md · updated {relativeTime(project.gdd.updatedAt)}</span>}
      {file && <div className="project-gdd-tools">
        <div className="project-modes" aria-label="GDD mode"><button type="button" aria-pressed={!editing} onClick={() => setEditing(false)}>Preview</button><button type="button" aria-pressed={editing} disabled={file.kind !== 'text'} onClick={() => setEditing(true)}>Edit</button></div>
        <button type="button" disabled={busy || dirty} title={dirty ? 'Save or discard your draft first' : undefined} onClick={() => setImporting(true)}>Import</button>
        {dirty && <button type="button" disabled={busy} onClick={() => { adopt(fileText); setMessage('Draft discarded'); setError('') }}>Discard</button>}
        <button type="button" className="project-primary" disabled={!dirty || busy || changedOnDisk} onClick={() => void save()}>Save</button>
      </div>}
    </div>
    <p className="project-gdd-status" role="status">{dirty ? 'Unsaved changes' : message}</p>
    {error && <p className="project-error" role="alert">{error}</p>}
    {changedOnDisk && <div className="project-conflict" role="alert"><strong>The GDD changed on disk while you were editing.</strong> Your draft is kept and was not saved. <button type="button" onClick={() => { adopt(fileText); setMessage('Loaded the latest GDD') }}>Discard my draft and load the latest</button></div>}
    {!file && <div className="project-gdd-empty">
      <p>This project has no GDD yet. Start one from the template, with sections for the pitch, core loop, controls, art direction, scope of the first playable, platforms, open questions and a change log. Or import one you already wrote.</p>
      <div><button type="button" className="project-primary" disabled={busy} onClick={() => void start()}>Start from the template</button><button type="button" disabled={busy} onClick={() => setImporting(true)}>Import a GDD</button></div>
    </div>}
    {file && file.kind !== 'text' && <p className="project-note">{file.reason || 'This GDD cannot be shown here.'} Open <code>{file.path}</code> in an editor.</p>}
    {file?.kind === 'text' && (editing
      ? <textarea className="project-gdd-editor" aria-label="Edit the GDD" spellCheck={false} value={draft} disabled={busy} onChange={event => { setDraft(event.target.value); setMessage(''); setError('') }} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save() } }} />
      : <div className="project-gdd-reader">{draft.trim() ? <MarkdownView text={draft} baseUrl={file.url} /> : <p className="project-note">The GDD is empty. Choose Edit to write it.</p>}</div>)}
    {importing && <ImportDialog project={project} replacing={!!file} revision={base?.revision} onClose={() => setImporting(false)} onImported={imported} />}
  </section>
}

function History({ project }: { project: ProjectSummary }) {
  const entries = [...project.game!.history].reverse()
  return <section className="project-section" aria-labelledby="history-heading">
    <div className="project-section-head"><h2 id="history-heading">History</h2></div>
    <ol className="project-history">{entries.map((entry, index) => <li key={`${entry.at}-${index}`}>
      <time dateTime={entry.at} title={fullDate(entry.at)}>{new Date(entry.at).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>
      <div>
        <p><span className={`project-status status-${entry.status}`}>{gameStatusLabels[entry.status]}</span>{entry.reason && <span className="project-reason">{reasonLabel(entry.status, entry.reason)}</span>}{index === entries.length - 1 && <small>Added</small>}</p>
        {entry.note && <p className="project-history-note">{entry.note}</p>}
        {entry.lesson && <p className="project-history-lesson"><strong>Learned:</strong> {entry.lesson}</p>}
      </div>
    </li>)}</ol>
  </section>
}

export default function ProjectPage({ id }: { id: string }) {
  const { value, error, reload } = useProjectData<ProjectDetail>(`/game-projects/${encodeURIComponent(id)}`)
  const { value: list } = useProjectData<ProjectList>('/game-projects')
  const [current, setCurrent] = useState<ProjectDetail | null>(value)
  const [read, setRead] = useState(value)
  const [dialog, setDialog] = useState<'status' | 'details' | 'locate' | null>(null)
  // A save returns the newest state at once; the next read replaces it.
  if (value !== read) { setRead(value); setCurrent(value) }
  const project = current
  const merge = (next: ProjectSummary) => { setCurrent(previous => previous ? { ...previous, ...next } : previous); void reload() }
  useEffect(() => { document.title = project?.game ? `Mr. Mak — ${project.game.title}` : 'Mr. Mak — Projects' }, [project?.game])
  const back = <a className="project-back" href={projectsHash()}>← Projects</a>
  if (error?.missing) return <section className="project-page">{back}<div className="projects-empty"><h2>Not in your projects</h2><p>This project was removed from your list. Its folder and files were not changed.</p></div></section>
  if (!project) return <section className="project-page">{back}{error ? <p className="project-error" role="alert">{error.message}</p> : <p className="projects-empty" role="status">Opening project…</p>}</section>
  if (project.state !== 'ok') return <section className="project-page">{back}
    <header className="project-head"><h1>{project.name}</h1><p className="project-folder-line"><code>{project.folder}</code></p></header>
    <div className="project-conflict" role="alert"><strong>{project.state === 'missing' ? 'The project folder was not found.' : 'The project details cannot be read.'}</strong> {project.state === 'missing' ? 'It was moved, renamed or deleted.' : project.error}
      <div className="project-tile-actions">{project.state === 'missing' && <button type="button" onClick={() => setDialog('locate')}>Locate folder</button>}<RemoveButton project={project} onRemoved={() => { location.hash = projectsHash() }} /></div>
    </div>
    {dialog === 'locate' && <LocateDialog project={project} onClose={() => { setDialog(null); void reload() }} />}
  </section>
  const game = project.game!
  return <section className="project-page" aria-label={game.title}>
    {back}
    <header className="project-head">
      <div className="project-title-row"><h1>{game.title}</h1><StatusBadge project={project} /></div>
      <div className="project-meta">
        {game.genres.length > 0 && <div className="project-genres">{game.genres.map(genre => <span key={genre}>{genre}</span>)}</div>}
        {game.platforms.length > 0 && <span className="project-platforms">{game.platforms.map(platformLabel).join(' · ')}</span>}
      </div>
      {game.description ? <p className="project-description">{game.description}</p> : <p className="project-description project-muted">No description yet.</p>}
      <p className="project-folder-line"><code title={project.folder}>{project.folder}</code><button type="button" className="project-quiet" onClick={() => void api('/reveal', { path: project.folder }).catch(() => {})}>Open folder</button></p>
      <div className="project-actions"><button type="button" className="project-primary" onClick={() => setDialog('status')}>Change status</button><button type="button" onClick={() => setDialog('details')}>Edit details</button></div>
    </header>
    <GddSection key={project.id} project={project} onProject={next => setCurrent(next)} />
    <History project={project} />
    <footer className="project-page-footer"><RemoveButton project={project} onRemoved={() => { location.hash = projectsHash() }} /></footer>
    {dialog === 'status' && <StatusDialog project={project} onClose={() => setDialog(null)} onSaved={merge} />}
    {dialog === 'details' && <EditDetailsDialog project={project} genres={list?.genres || []} onClose={() => setDialog(null)} onSaved={merge} />}
  </section>
}
