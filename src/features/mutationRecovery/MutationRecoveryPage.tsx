import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Alert, AppLink, Button } from '../../components'
import { useConnection } from '../connection/useConnection'
import { createBooksApi } from '../../api/booksApi'
import { createAlbumsApi } from '../../api/albumsApi'
import { useShelves } from '../../api/shelvesQueries'
import { isShelfId } from '../books/bookBrowseUrl'
import { useSiteReadOnly } from '../siteReadOnly/useSiteReadOnly'
import { inspectSubmission, unknownPayload } from './reconcile'
import { useDurableSubmission, useSubmissionEvidence } from './useDurableSubmission'
import { unresolvedIds, type Submission } from './submissions'

export function MutationRecoveryPage() {
    const { records, available } = useSubmissionEvidence()
    const { apiClient } = useConnection()
    const { writesDisabled } = useSiteReadOnly()
    const submit = useDurableSubmission()
    const shelves = useShelves()
    const queryClient = useQueryClient()
    const [states, setStates] = useState<Record<string, Record<string, string>>>({})
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState('')
    const [destinations, setDestinations] = useState<Record<string, string>>({})
    const pending = records.filter(record => record.outcomes.some(item => item.state === 'unknown')).reverse()

    async function check(record: Submission) {
        setBusy(true); setError('')
        try {
            const current = await inspectSubmission(apiClient, record)
            setStates(previous => ({ ...previous, [record.id]: current }))
        } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to check current state.') }
        finally { setBusy(false) }
    }

    async function newSubmission(record: Submission) {
        setBusy(true); setError(''); setMessage('')
        try {
            const allowed = unresolvedIds(record, records)
            if (!allowed.size) throw new Error('These items already have a newer submission.')
            await inspectSubmission(apiClient, {
                ...record, outcomes: record.outcomes.filter(item => allowed.has(item.id)),
            }, true)
            const payload = unknownPayload(record, allowed)
            const destination = destinations[record.id] ?? record.shelfId
            if (!isShelfId(destination)) throw new Error('Select a valid destination.')
            payload.request.shelf_id = destination
            if (!window.confirm(`The original request may have committed. A new submission can create duplicates or repeat effects. Submit these items again to shelf ${destination}?`)) return
            await submit(record.scope, destination, payload, () => {
                if (payload.kind === 'books') return createBooksApi(apiClient).bulkImport(payload.request) as Promise<unknown>
                if (payload.kind === 'albums') return createAlbumsApi(apiClient).bulkImport(payload.request) as Promise<unknown>
                return createBooksApi(apiClient).moveToShelf(payload.request) as Promise<unknown>
            }, record.id, destination !== record.shelfId)
            setMessage('New submission recorded. The original evidence remains available.')
            await queryClient.invalidateQueries()
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'The new submission could not be completed. Review evidence.')
        } finally { setBusy(false) }
    }

    return <section className="route-page">
        <h1 tabIndex={-1}>Mutation recovery</h1>
        <p>Current catalog state cannot establish whether an interrupted submission committed. Requests are never replayed automatically.</p>
        {!available ? <Alert variant="error">Saved evidence is unavailable. Writes are blocked.</Alert> : null}
        {error ? <Alert variant="error">{error}</Alert> : null}
        {message ? <Alert variant="info">{message}</Alert> : null}
        {pending.length === 0 ? <p>No unknown submissions recorded.</p> : null}
        {pending.map(record => {
            const canSubmit = unresolvedIds(record, records).size > 0
            return <article key={record.id} className="bulk-add-complete-actions">
                <h2>{record.payload.kind === 'move' ? 'Book move' : record.payload.kind === 'books' ? 'Book intake' : 'Album intake'}</h2>
                <p>{record.createdAt} · Shelf {record.shelfId} · Submission {record.id}</p>
                <ul>{record.outcomes.map(item => <li key={item.id}>
                    {item.id} · {item.state}{item.catalogId ? ` · Catalog ID ${item.catalogId}` : ''}
                    {item.detail ? ` · ${item.detail}` : ''}
                    {states[record.id]?.[item.id] ? ` · ${states[record.id][item.id]}` : ''}
                </li>)}</ul>
                {canSubmit ? <label>Destination for new submission{' '}
                    <select value={destinations[record.id] ?? record.shelfId} disabled={busy || shelves.isPending || shelves.isError}
                        onChange={event => setDestinations(current => ({ ...current, [record.id]: event.target.value }))}>
                        <option value={record.shelfId}>Original shelf ({record.shelfId})</option>
                        {(shelves.data ?? []).filter(shelf => shelf.shelf_id !== record.shelfId && shelf.common_name !== 'removed')
                            .map(shelf => <option key={shelf.shelf_id} value={shelf.shelf_id}>{shelf.common_name}</option>)}
                    </select>
                </label> : null}
                <div className="form-actions">
                    <Button type="button" variant="secondary" disabled={busy} onClick={() => void check(record)}>Check current state</Button>
                    <Button type="button" mutating disabled={busy || writesDisabled || !canSubmit}
                        onClick={() => void newSubmission(record)}>Review and submit again</Button>
                </div>
            </article>
        })}
        <AppLink to="/books">Browse books</AppLink>
    </section>
}
