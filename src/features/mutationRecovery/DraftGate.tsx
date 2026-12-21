import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Button } from '../../components'
import { isShelfId } from '../books/bookBrowseUrl'

interface DraftInfo { scope?: string; shelfId?: string; shelfName?: string; sessionStarted?: boolean; started?: boolean }

/** Keep displaced drafts available even when a different shelf link is opened. */
export function DraftGate({ storageKey, requestedId, children }: {
    storageKey: string
    requestedId: string | null
    children: (destination: string | null, revision: number) => ReactNode
}) {
    const [params, setParams] = useSearchParams()
    const [revision, setRevision] = useState(0)
    const [choice, setChoice] = useState<'resume' | 'start' | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [archives, setArchives] = useState<Array<{ key: string; info: DraftInfo }>>(() => {
        try {
            return Object.keys(window.localStorage).filter(key => key.startsWith(storageKey + ':archive:'))
                .flatMap(key => {
                    const info = JSON.parse(window.localStorage.getItem(key) ?? 'null') as DraftInfo | null
                    return info ? [{ key, info }] : []
                })
        } catch { return [] }
    })
    let saved: DraftInfo | null = null
    try {
        saved = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null') as DraftInfo | null
        if (saved && (typeof saved !== 'object' || !Array.isArray((saved as DraftInfo & { queue?: unknown }).queue))) throw new Error()
    }
    catch { return <Alert variant="error">Saved intake could not be read. Writes are blocked.</Alert> }
    const conflict = Boolean(requestedId && saved && (saved.started || saved.sessionStarted || saved.scope) &&
        saved.shelfId !== requestedId)

    function archiveCurrent() {
        const raw = window.localStorage.getItem(storageKey)
        if (!raw) return
        const key = storageKey + ':archive:' + (saved?.scope ?? crypto.randomUUID())
        window.localStorage.setItem(key, raw)
        setArchives(current => [...current.filter(entry => entry.key !== key), { key, info: saved ?? {} }])
    }
    function start() {
        try {
            archiveCurrent()
            window.localStorage.removeItem(storageKey)
            setChoice('start')
            setRevision(value => value + 1)
            setError(null)
        } catch { setError('The existing draft could not be preserved. No draft was replaced.') }
    }
    function restore(key: string) {
        try {
            const raw = window.localStorage.getItem(key)
            if (!raw) throw new Error()
            archiveCurrent()
            window.localStorage.setItem(storageKey, raw)
            setChoice('resume')
            setRevision(value => value + 1)
            clearRequestedDestination()
            setError(null)
        } catch { setError('The saved draft could not be restored safely.') }
    }
    function clearRequestedDestination() {
        const next = new URLSearchParams(params)
        next.delete('shelf_id')
        next.delete('shelf_name')
        setParams(next, { replace: true })
    }
    if (requestedId !== null && !isShelfId(requestedId)) {
        return <Alert variant="error">The linked shelf ID is invalid. Open intake from a valid shelf.</Alert>
    }
    if (conflict && choice === null) {
        return <section className="route-page">
            <h1>Choose an intake draft</h1>
            <p>A saved draft for {saved?.shelfName || 'another shelf'} exists. The linked destination differs.</p>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="form-actions">
                <Button type="button" onClick={() => { setChoice('resume'); clearRequestedDestination() }}>Resume saved draft</Button>
                <Button type="button" variant="secondary" onClick={start}>Start linked shelf draft</Button>
            </div>
        </section>
    }
    return <>
        {archives.length ? <details className="bulk-add-complete-actions">
            <summary>Saved intake drafts</summary>
            {archives.map(({ key, info }) => <Button key={key} type="button" variant="secondary" onClick={() => restore(key)}>
                Resume {info.shelfName || info.shelfId || 'saved draft'}
            </Button>)}
        </details> : null}
        {error ? <Alert variant="error">{error}</Alert> : null}
        {children(choice === 'resume' ? null : requestedId, revision)}
    </>
}
