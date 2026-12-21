import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useBulkAlbumImport, useBulkAlbumLookup } from '../../../api/albumsQueries'
import { useArtists, useCreateArtist } from '../../../api/artistsQueries'
import { useGenres, useCreateGenre } from '../../../api/genresQueries'
import { useShelves } from '../../../api/shelvesQueries'
import { Alert, AppLink, Button, Field, LoadingState, QueryErrorState } from '../../../components'
import { resolveLibraryContext } from '../../../config/libraryContext'
import { formatShelfCommonNameForDisplay } from '../../shelves/shelfDisplay'
import { GuidedSetupActions } from '../../library/components/GuidedSetupActions'
import { AlbumVocabularyPicker } from '../components/AlbumForm'
import type { BulkAlbumImportRequest } from '../../../api/apiTypes'
import { DraftGate } from '../../mutationRecovery/DraftGate'
import { useBlockedSubmissionIds, useDurableSubmission, useSubmissionEvidence } from '../../mutationRecovery/useDurableSubmission'
import { albumBulkStorageKey, albumCatalogStateLabel, albumLookupStatusLabel, canImportAlbum, discardLegacyUnscopedAlbumBulkSession, draftFromAlbumLookup, emptyAlbumDraft, loadAlbumBulkSession, type AlbumBulkQueueItem, type AlbumCaptureKind } from '../albumBulkAddModel'

const AlbumBarcodeCameraScanner = lazy(() => import('../../scanning/IsbnCameraScanner').then(module => ({ default: module.AlbumBarcodeCameraScanner })))

const MAX_ITEMS = 50
const FORMATS = ['vinyl', 'cd', 'cassette', 'other', 'unknown'] as const
const normalizeName = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
const displayArtist = (artist: { first_name?: string | null; surname: string }) => [artist.first_name, artist.surname].filter(Boolean).join(' ')
const parseManualArtists = (value: string) => value.split(/\s*(?:;|&)\s*/).map(name => name.trim()).filter(Boolean).map(name => { const bits = name.split(/\s+/); const surname = bits.pop() ?? name; return { first_name: bits.join(' ') || null, surname } })
const statusDetail = (item: AlbumBulkQueueItem) => item.saveDetail ?? (item.result?.catalog_state ? albumCatalogStateLabel(item.result.catalog_state) : albumLookupStatusLabel(item.status))

export function AlbumBulkAddPage() {
    const [params] = useSearchParams()
    return <DraftGate key={params.get('shelf_id') ?? ''} storageKey={albumBulkStorageKey(window.location.hostname)} requestedId={params.get('shelf_id')}>
        {(destination, revision) => <AlbumBulkIntake key={revision} requestedId={destination} />}
    </DraftGate>
}

function AlbumBulkIntake({ requestedId }: { requestedId: string | null }) {
    const navigate = useNavigate()
    const [searchParams] = useSearchParams()
    const setupShelfName = searchParams.get('setup') === '1'
        ? searchParams.get('shelf_name')?.trim() ?? ''
        : ''
    const storageKey = albumBulkStorageKey(window.location.hostname)
    const [discardedLegacySession] = useState(() => discardLegacyUnscopedAlbumBulkSession(window.localStorage))
    const [initialSession] = useState(() => loadAlbumBulkSession(window.localStorage, storageKey))
    const [scope, setScope] = useState(() => initialSession?.scope ?? crypto.randomUUID())
    const [shelfId, setShelfId] = useState(() => requestedId ?? initialSession?.shelfId ?? '')
    const submit = useDurableSubmission()
    const { ids: blocked, available: evidenceAvailable } = useBlockedSubmissionIds(scope, 'albums')
    const { records } = useSubmissionEvidence()
    const successful = new Set(records.filter(record => record.scope === scope && record.shelfId === shelfId && record.payload.kind === 'albums')
        .flatMap(record => record.outcomes.filter(item => item.state === 'success').map(item => item.id)))
    const [shelfName, setShelfName] = useState(setupShelfName || initialSession?.shelfName || '')
    const [started, setStarted] = useState(Boolean(requestedId || setupShelfName) || initialSession?.started || false)
    const [queue, setQueue] = useState<AlbumBulkQueueItem[]>(initialSession?.queue ?? [])
    const sequence = useRef(initialSession?.nextSequence ?? 1)
    const [kind, setKind] = useState<AlbumCaptureKind>('barcode')
    const [capture, setCapture] = useState('')
    const [scannerOpen, setScannerOpen] = useState(false)
    const [manualTitle, setManualTitle] = useState('')
    const [manualArtists, setManualArtists] = useState('')
    const [message, setMessage] = useState<string | null>(initialSession
        ? 'Restored your saved album intake session.'
        : discardedLegacySession
            ? 'A saved intake draft from an older version could not be restored safely and was discarded.'
            : null)
    const [error, setError] = useState<string | null>(null)
    const lookup = useBulkAlbumLookup()
    const importer = useBulkAlbumImport()
    const shelves = useShelves()
    const artists = useArtists()
    const genres = useGenres()
    const createArtist = useCreateArtist()
    const createGenre = useCreateGenre()
    const library = resolveLibraryContext(window.location.hostname)

    const assignableShelves = (shelves.data ?? []).filter(shelf => shelf.common_name !== 'removed')
    const pendingLookup = queue.filter(item => item.status === 'queued').slice(0, MAX_ITEMS)
    const importable = useMemo(() => queue.filter(item => !blocked.has(item.clientItemId) && canImportAlbum(item)), [queue, blocked])
    const hasUnresolved = queue.some(item => !successful.has(item.clientItemId) && item.saveStatus !== 'created' && item.saveStatus !== 'wishlist_acquired')

    useEffect(() => {
        const timer = window.setTimeout(() => {
            if (!shelfId && shelfName && !requestedId) {
                const match = shelves.data?.find(shelf => shelf.common_name === shelfName)
                if (match) setShelfId(match.shelf_id)
            }
            const selected = shelves.data?.find(shelf => shelf.shelf_id === shelfId)
            if (selected && selected.common_name !== shelfName) setShelfName(selected.common_name)
        }, 0)
        return () => window.clearTimeout(timer)
    }, [shelfId, shelfName, requestedId, shelves.data])

    useEffect(() => {
        try {
            window.localStorage.setItem(storageKey, JSON.stringify({ scope, shelfId, shelfName, started, queue, nextSequence: sequence.current }))
        } catch { /* Pre-dispatch persistence reports storage failures. */ }
    }, [queue, shelfName, shelfId, scope, started, storageKey])

    useEffect(() => {
        const protect = (event: BeforeUnloadEvent) => { if (started && hasUnresolved) event.preventDefault() }
        window.addEventListener('beforeunload', protect)
        return () => window.removeEventListener('beforeunload', protect)
    }, [hasUnresolved, started])

    useEffect(() => {
        if (!started || lookup.isPending || pendingLookup.length === 0) return
        const ids = new Set(pendingLookup.map(item => item.clientItemId))
        const timer = window.setTimeout(() => {
        setQueue(current => current.map(item => ids.has(item.clientItemId) ? { ...item, status: 'looking_up' } : item))
        void lookup.mutateAsync({ items: pendingLookup.map(item => item.kind === 'manual'
            ? { client_item_id: item.clientItemId, manual: { title: item.draft.title, artists: parseManualArtists(item.draft.artistNames.join('; ')), genres: [], media_format: 'unknown', tracks: [] } }
            : item.kind === 'barcode' ? { client_item_id: item.clientItemId, barcode: item.value } : { client_item_id: item.clientItemId, discogs_release_id: item.value }) })
            .then(response => setQueue(current => current.map(item => {
                const result = response.items.find(candidate => candidate.client_item_id === item.clientItemId)
                if (!result || !ids.has(item.clientItemId)) return item
                const hydrated = draftFromAlbumLookup(result)
                return { ...item, result, status: result.status, draft: { ...hydrated,
                    artistIds: hydrated.artistNames.map(name => artists.data?.items.find(a => normalizeName(displayArtist(a)) === normalizeName(name))?.person_id).filter((id): id is string => Boolean(id)),
                    genreIds: hydrated.genreNames.map(name => genres.data?.find(g => normalizeName(g.name) === normalizeName(name))?.genre_id).filter((id): id is string => Boolean(id)),
                } }
            }))).catch(cause => { setError(cause instanceof Error ? cause.message : 'Album lookup failed.'); setQueue(current => current.map(item => ids.has(item.clientItemId) ? { ...item, status: 'lookup_failed' } : item)) })
        }, 0)
        return () => window.clearTimeout(timer)
    // Catalog query results are deliberately read at lookup completion to resolve canonical references.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [started, queue.map(item => item.status).join('|')])

    if (shelves.isPending || artists.isPending || genres.isPending) return <LoadingState label="Loading album intake…" />
    if (shelves.isError || artists.isError || genres.isError) return <QueryErrorState title="Unable to load album intake" error={shelves.error ?? artists.error ?? genres.error} />

    const addCapture = (event: FormEvent) => {
        event.preventDefault(); setError(null)
        const entries = kind === 'manual' ? [manualTitle.trim()] : capture.split(/[\n,]+/).map(value => value.trim()).filter(Boolean)
        if (!entries[0] || (kind === 'manual' && parseManualArtists(manualArtists).length === 0)) { setError(kind === 'manual' ? 'Manual rows require a title and at least one artist.' : 'Enter at least one identifier.'); return }
        if (queue.length + entries.length > MAX_ITEMS) { setError(`A session can contain at most ${MAX_ITEMS} albums.`); return }
        const additions = entries.map(value => { const clientItemId = `album-${Date.now()}-${sequence.current++}`; return { clientItemId, kind, value, status: 'queued' as const, draft: kind === 'manual' ? { ...emptyAlbumDraft(), title: value, artistNames: parseManualArtists(manualArtists).map(displayArtist) } : emptyAlbumDraft() } })
        setQueue(current => [...current, ...additions]); setCapture(''); setManualTitle(''); setManualArtists(''); setMessage(`${additions.length} album${additions.length === 1 ? '' : 's'} added to the queue.`)
    }

    const addScannedBarcode = (value: string) => {
        setScannerOpen(false); setKind('barcode'); setError(null)
        if (queue.length >= MAX_ITEMS) { setError(`A session can contain at most ${MAX_ITEMS} albums.`); return }
        const clientItemId = `album-${Date.now()}-${sequence.current++}`
        setQueue(current => [...current, { clientItemId, kind: 'barcode', value, status: 'queued', draft: emptyAlbumDraft() }])
        setMessage('1 album added to the queue.')
    }

    const updateDraft = (id: string, patch: Partial<AlbumBulkQueueItem['draft']>) => setQueue(current => current.map(item => item.clientItemId === id ? { ...item, draft: { ...item.draft, ...patch }, saveDetail: undefined } : item))
    const removeFromQueue = (id: string) => setQueue(current => current.filter(item => item.clientItemId !== id))
    const retry = (id: string) => setQueue(current => current.map(item => item.clientItemId === id ? { ...item, status: 'queued', saveDetail: undefined } : item))
    const addCanonicalArtist = async (id: string) => { const raw = window.prompt('Artist name')?.trim(); if (!raw) return; const parsed = parseManualArtists(raw)[0]; const created = await createArtist.mutateAsync(parsed); updateDraft(id, { artistIds: [...(queue.find(x => x.clientItemId === id)?.draft.artistIds ?? []), created.person_id] }) }
    const addCanonicalGenre = async (id: string) => { const name = window.prompt('Genre name')?.trim(); if (!name) return; const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); const created = await createGenre.mutateAsync({ name, slug }); updateDraft(id, { genreIds: [...(queue.find(x => x.clientItemId === id)?.draft.genreIds ?? []), created.genre_id] }) }
    const save = async () => {
        setError(null)
        try {
            if (!evidenceAvailable || !shelfId) throw new Error('Select a valid destination and verify saved evidence.')
            const request: BulkAlbumImportRequest = { shelf_id: shelfId, items: importable.map(item => ({ client_item_id: item.clientItemId, action: item.result?.catalog_state === 'wishlist' ? 'acquire_wishlist' : 'create', existing_album_id: item.result?.catalog_state === 'wishlist' ? item.result.catalog_album_ids?.[0] ?? null : null, allow_duplicate: item.draft.allowDuplicate, album: { title: item.draft.title.trim(), person_ids: item.draft.artistIds, genre_ids: item.draft.genreIds, media_format: item.draft.mediaFormat, barcode: item.draft.barcode || null, discogs_release_id: item.draft.discogsReleaseId || null, musicbrainz_release_id: item.draft.musicbrainzReleaseId || null, label: item.draft.label || null, release_date: item.draft.releaseDate || null } })) }
            window.localStorage.setItem(storageKey, JSON.stringify({ scope, shelfId, shelfName, started, queue, nextSequence: sequence.current }))
            const { submission } = await submit(scope, shelfId, { kind: 'albums', request }, () => importer.mutateAsync(request))
            setQueue(current => current.map(item => {
                const result = submission.outcomes.find(outcome => outcome.id === item.clientItemId)
                if (!result) return item
                return { ...item, saveStatus: result.state === 'success' ? 'created' : result.state,
                    saveDetail: result.detail ?? (result.state === 'unknown' ? 'Outcome unknown. Review submission evidence.' : undefined) }
            }))
            const count = submission.outcomes.filter(item => item.state === 'success').length
            setMessage(`${count} albums confirmed saved. Review any remaining submission evidence.`)
        } catch (cause) { setError(cause instanceof Error ? cause.message : 'The crate could not be saved.') }
    }
    const discard = () => { if (hasUnresolved && !window.confirm('Discard the unresolved album intake queue?')) return; window.localStorage.removeItem(storageKey); setQueue([]); setStarted(false); setShelfName(''); setShelfId(''); setScope(crypto.randomUUID()); setMessage(null) }
    const nextCrate = () => { if (hasUnresolved && !window.confirm('Discard unresolved albums and start the next crate?')) return; setQueue([]); setStarted(false); setShelfName(''); setShelfId(''); setScope(crypto.randomUUID()); setMessage(null) }
    const finish = () => { if (hasUnresolved && !window.confirm('Discard unresolved albums and finish bulk add?')) return; window.localStorage.removeItem(storageKey); navigate('/albums') }

    return <section className="route-page bulk-add-page album-bulk-add-page" aria-labelledby="album-bulk-title">
        <header className="bulk-add-page__heading"><div><p className="bulk-add-page__eyebrow">Album intake · {library?.name ?? 'Library'}</p><h1 id="album-bulk-title">Build a Crate</h1></div><p>Capture up to 50 releases, review their metadata, then save every valid row independently.</p></header>
        {!started ? <form className="bulk-add-setup" onSubmit={event => { event.preventDefault(); if (shelfId) setStarted(true) }}><h2>Choose a destination crate</h2><Field label="Destination crate"><select value={shelfId} onChange={event => {
            const selected = assignableShelves.find(shelf => shelf.shelf_id === event.target.value)
            setShelfId(event.target.value); setShelfName(selected?.common_name ?? '')
        }} required><option value="">Select a crate</option>{assignableShelves.map(shelf => <option key={shelf.shelf_id} value={shelf.shelf_id}>{formatShelfCommonNameForDisplay(shelf.common_name)}</option>)}</select></Field><div className="form-actions"><Button type="submit" disabled={!shelfId}>Start capture</Button><AppLink className="button button--secondary" to="/shelves">Manage crates</AppLink></div></form> : <>
            <div className="bulk-add-session-bar"><strong>Crate: {formatShelfCommonNameForDisplay(shelfName)}</strong><Button type="button" variant="secondary" onClick={discard}>Cancel session</Button></div>
            <form className="bulk-add-capture" onSubmit={addCapture}><div><h2>Capture releases</h2><p>Barcode and Discogs inputs accept comma- or line-separated batches.</p></div><div className="bulk-add-capture__form"><Field label="Capture type"><select value={kind} onChange={event => { const next = event.target.value as AlbumCaptureKind; setKind(next); if (next !== 'barcode') setScannerOpen(false) }}><option value="barcode">Barcode</option><option value="discogs">Discogs release ID</option><option value="manual">Manual artist/title</option></select></Field>{kind === 'manual' ? <><Field label="Title"><input value={manualTitle} onChange={event => setManualTitle(event.target.value)} /></Field><Field label="Artists" helpText="Separate artists with semicolons"><input value={manualArtists} onChange={event => setManualArtists(event.target.value)} /></Field></> : <Field label={kind === 'barcode' ? 'Barcodes' : 'Discogs release IDs'}><textarea rows={3} value={capture} onChange={event => setCapture(event.target.value)} /></Field>}{kind === 'barcode' ? <Button type="button" variant="secondary" disabled={queue.length >= MAX_ITEMS} onClick={() => setScannerOpen(true)}>Scan barcode</Button> : null}<AppLink to="/catalog/image-search" variant="secondary">Search by image</AppLink><Button type="submit" mutating disabled={queue.length >= MAX_ITEMS}>Add to queue</Button></div></form>
            {scannerOpen ? <Suspense fallback={<LoadingState label="Loading camera scanner…" />}><AlbumBarcodeCameraScanner onDetected={addScannedBarcode} onCancel={() => setScannerOpen(false)} /></Suspense> : null}
            {message ? <Alert variant="info">{message}</Alert> : null}{error ? <Alert variant="error">{error}</Alert> : null}
            <section className="bulk-add-queue"><div className="bulk-add-queue__heading"><div><h2>Review queue</h2><p>{queue.length} of {MAX_ITEMS} rows</p></div></div>{queue.length === 0 ? <p className="bulk-add-queue__empty">Capture a release to begin.</p> : <ol className="bulk-add-queue__list">{queue.map(item => <li className="bulk-add-queue-item" key={item.clientItemId}><div className="bulk-add-queue-item__main"><div><strong className="bulk-add-queue-item__title">{item.draft.title || item.value || 'Manual album'}</strong><span className="bulk-add-queue-item__isbn">{item.kind === 'manual' ? 'Manual entry' : `${item.kind === 'barcode' ? 'Barcode' : 'Discogs'}: ${item.value}`}</span></div></div><div className="bulk-add-queue-item__actions"><div className="bulk-add-queue-item__status"><span>{successful.has(item.clientItemId) ? 'Saved' : blocked.has(item.clientItemId) ? 'Outcome unknown' : item.saveStatus ? item.saveStatus.replaceAll('_', ' ') : statusDetail(item)}</span></div>{item.saveStatus !== 'created' && item.saveStatus !== 'wishlist_acquired' ? <button type="button" className="bulk-add-queue-item__remove" aria-label={`Remove ${item.draft.title || item.value || 'album'} from queue`} onClick={() => removeFromQueue(item.clientItemId)}>×</button> : null}</div>
                {(item.status === 'looking_up' || item.status === 'queued') ? <p className="bulk-add-queue-item__detail" aria-live="polite">{albumLookupStatusLabel(item.status)}…</p> : <div className="bulk-add-review"><Field label="Title"><input value={item.draft.title} aria-invalid={!item.draft.title.trim()} onChange={event => updateDraft(item.clientItemId, { title: event.target.value })} /></Field><Field label="Format"><select value={item.draft.mediaFormat} onChange={event => updateDraft(item.clientItemId, { mediaFormat: event.target.value as typeof item.draft.mediaFormat })}>{FORMATS.map(format => <option key={format}>{format}</option>)}</select></Field><AlbumVocabularyPicker label="Artists" options={artists.data.items.map(artist => ({ id: artist.person_id, name: displayArtist(artist) }))} selectedIds={item.draft.artistIds} onChange={artistIds => updateDraft(item.clientItemId, { artistIds })} onAdd={() => void addCanonicalArtist(item.clientItemId)} /><AlbumVocabularyPicker label="Genres" options={genres.data.map(genre => ({ id: genre.genre_id, name: genre.name }))} selectedIds={item.draft.genreIds} onChange={genreIds => updateDraft(item.clientItemId, { genreIds })} onAdd={() => void addCanonicalGenre(item.clientItemId)} /><Field label="Label"><input value={item.draft.label} onChange={event => updateDraft(item.clientItemId, { label: event.target.value })} /></Field><Field label="Release date"><input value={item.draft.releaseDate} onChange={event => updateDraft(item.clientItemId, { releaseDate: event.target.value })} /></Field>
                    {item.draft.artistNames.some(name => !artists.data.items.some(a => normalizeName(displayArtist(a)) === normalizeName(name))) ? <Alert variant="warning">Resolve lookup artists to canonical artist records before import: {item.draft.artistNames.join(', ')}.</Alert> : null}
                    {item.result?.catalog_state === 'wishlist' ? <label className="bulk-add-review__wishlist"><input type="checkbox" checked={item.draft.acquireWishlist} onChange={event => updateDraft(item.clientItemId, { acquireWishlist: event.target.checked })} /> Acquire the existing wishlist copy</label> : null}
                    {item.result?.catalog_state === 'owned' ? <label className="bulk-add-review__wishlist"><input type="checkbox" checked={item.draft.allowDuplicate} onChange={event => updateDraft(item.clientItemId, { allowDuplicate: event.target.checked })} /> This is a separate physical copy</label> : null}
                    {item.result?.catalog_state === 'ambiguous' ? <Alert variant="warning">This catalog match must be resolved outside Bulk Add before it can be saved.</Alert> : null}
                    {item.result?.catalog_state === 'unshelved' ? <Alert variant="warning">This album already exists without a crate or wishlist membership. {item.result.catalog_album_ids?.length === 1 ? <AppLink className="bulk-add-review__resolution-link" to={`/albums/${item.result.catalog_album_ids[0]}`}>Open the album to add it to a wishlist.</AppLink> : 'Resolve the matching catalog record outside Bulk Add.'}</Alert> : null}
                    {item.saveDetail ? <Alert variant="error">{item.saveDetail}</Alert> : null}<Button type="button" variant="secondary" onClick={() => retry(item.clientItemId)}>Retry lookup</Button></div>}</li>)}</ol>}</section>
            <div className="bulk-add-save"><Button type="button" mutating disabled={!importable.length || importer.isPending || !evidenceAvailable || !assignableShelves.some(shelf => shelf.shelf_id === shelfId)} onClick={() => void save()}>{importer.isPending ? 'Saving…' : `Save Crate (${importable.length})`}</Button></div>
            {queue.some(item => item.saveStatus === 'created' || item.saveStatus === 'wishlist_acquired') ? <div className="bulk-add-complete-actions"><Button type="button" variant="secondary" onClick={nextCrate}>Start Next Crate</Button><Button type="button" onClick={finish}>Finish Bulk Add</Button></div> : null}
            <GuidedSetupActions media="album" hasUnresolved={hasUnresolved} />
        </>}
    </section>
}
