import type {
    BulkAlbumImportRequest, BulkBookImportRequest, BulkShelfMoveRequest,
} from '../../api/apiTypes'
import { isApiError } from '../../api/apiErrors'
import { requireLibraryClientNamespace } from '../../config/libraryNamespace'

export type SubmissionPayload =
    | { kind: 'books'; request: BulkBookImportRequest }
    | { kind: 'albums'; request: BulkAlbumImportRequest }
    | { kind: 'move'; request: BulkShelfMoveRequest }

export interface ItemOutcome {
    id: string
    state: 'unknown' | 'success' | 'failure'
    catalogId?: string
    detail?: string
}

export interface Submission {
    id: string
    tenant: string
    shelfId: string
    scope: string
    createdAt: string
    payload: SubmissionPayload
    outcomes: ItemOutcome[]
    parentId?: string
}

const CHANGE_EVENT = 'shade-mutation-evidence'
export function evidenceKey(hostname: string) {
    return requireLibraryClientNamespace(hostname).key + ':mutation-evidence:v1'
}

export function payloadIds(payload: SubmissionPayload): string[] {
    return payload.kind === 'move'
        ? payload.request.book_ids
        : payload.request.items.map(item => item.client_item_id)
}

export function readSubmissions(storage: Pick<Storage, 'getItem'>, key: string): Submission[] {
    const raw = storage.getItem(key)
    if (raw === null) return []
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data) || !data.every(isSubmission)) {
        throw new Error('Saved submission evidence is unreadable. Writes are blocked.')
    }
    return data
}

function isSubmission(value: unknown): value is Submission {
    if (!value || typeof value !== 'object') return false
    const s = value as Submission
    if (typeof s.id !== 'string' || typeof s.tenant !== 'string' || typeof s.shelfId !== 'string' ||
        typeof s.scope !== 'string' || typeof s.createdAt !== 'string' || !s.payload ||
        !['books', 'albums', 'move'].includes(s.payload.kind) || !s.payload.request ||
        !Array.isArray(s.outcomes)) return false
    try {
        const ids = payloadIds(s.payload)
        return s.payload.request.shelf_id === s.shelfId && !Object.hasOwn(s.payload.request, 'shelf_name') &&
            ids.length > 0 && ids.every(id => typeof id === 'string' && id.length > 0) &&
            new Set(ids).size === ids.length && s.outcomes.length === ids.length &&
            s.outcomes.every((item, i) => item && item.id === ids[i] && ['unknown', 'success', 'failure'].includes(item.state))
    } catch { return false }
}

/** A child is a new request. The original unknown record remains unchanged. */
export function unresolvedIds(submission: Submission, records: readonly Submission[]): Set<string> {
    const replaced = new Set(records.filter(child => child.parentId === submission.id)
        .flatMap(child => child.outcomes.filter(item => item.state !== 'failure').map(item => item.id)))
    return new Set(submission.outcomes.filter(item => item.state === 'unknown' && !replaced.has(item.id)).map(item => item.id))
}

function selectPayload(payload: SubmissionPayload, ids: ReadonlySet<string>): SubmissionPayload {
    if (payload.kind === 'move') return { ...payload, request: { ...payload.request, book_ids: payload.request.book_ids.filter(id => ids.has(id)) } }
    if (payload.kind === 'books') return { ...payload, request: { ...payload.request, items: payload.request.items.filter(item => ids.has(item.client_item_id)) } }
    return { ...payload, request: { ...payload.request, items: payload.request.items.filter(item => ids.has(item.client_item_id)) } }
}

function writeSubmissions(storage: Pick<Storage, 'setItem'>, key: string, records: Submission[]) {
    storage.setItem(key, JSON.stringify(records))
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function subscribeEvidence(listener: () => void) {
    window.addEventListener(CHANGE_EVENT, listener)
    window.addEventListener('storage', listener)
    return () => {
        window.removeEventListener(CHANGE_EVENT, listener)
        window.removeEventListener('storage', listener)
    }
}

const SUCCESS = new Set(['created', 'wishlist_acquired'])
const FAILURE = new Set(['already_exists', 'validation_failed', 'stale_reference', 'persistence_failed'])
const record = (value: unknown): Record<string, unknown> | null =>
    value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/** Only correlated, contract-shaped results establish outcomes. Missing items remain unknown. */
export function responseOutcomes(submission: Submission, response: unknown): ItemOutcome[] {
    const unknowns = payloadIds(submission.payload).map(id => ({ id, state: 'unknown' as const }))
    const body = record(response)
    if (!body || body.shelf_id !== submission.shelfId) return unknowns
    if (submission.payload.kind === 'move') {
        if (!Array.isArray(body.book_ids) || !Number.isInteger(body.moved_count) ||
            body.moved_count !== body.book_ids.length || typeof body.shelf_name !== 'string' ||
            !body.book_ids.every(id => typeof id === 'string') || new Set(body.book_ids).size !== body.book_ids.length ||
            !body.book_ids.every(id => unknowns.some(item => item.id === id))) return unknowns
        return unknowns.map(item => body.book_ids instanceof Array && body.book_ids.includes(item.id)
            ? { id: item.id, state: 'success', catalogId: item.id } : item)
    }
    const counts = ['submitted_count', 'succeeded_count', 'failed_count', 'created_count', 'wishlist_acquired_count']
    if (!counts.every(key => Number.isInteger(body[key]) && (body[key] as number) >= 0) ||
        body.submitted_count !== unknowns.length ||
        (body.succeeded_count as number) + (body.failed_count as number) !== unknowns.length ||
        (body.created_count as number) + (body.wishlist_acquired_count as number) !== body.succeeded_count ||
        !Array.isArray(body.items)) return unknowns
    const items = body.items.map(record)
    const unique = items.filter(entry => entry && unknowns.some(item => item.id === entry.client_item_id) &&
        items.filter(other => other?.client_item_id === entry.client_item_id).length === 1)
    if (unique.filter(item => item?.status === 'created').length > (body.created_count as number) ||
        unique.filter(item => item?.status === 'wishlist_acquired').length > (body.wishlist_acquired_count as number) ||
        unique.filter(item => typeof item?.status === 'string' && FAILURE.has(item.status)).length > (body.failed_count as number)) {
        return unknowns
    }
    return unknowns.map(item => {
        const matches = items.filter(entry => entry?.client_item_id === item.id)
        if (matches.length !== 1) return item
        const result = matches[0]!
        const status = result.status
        const catalogId = result[submission.payload.kind === 'books' ? 'book_id' : 'album_id']
        const payload = submission.payload
        const expectedId = payload.kind === 'books'
            ? payload.request.items.find(entry => entry.client_item_id === item.id)?.existing_book_id
            : payload.kind === 'albums'
                ? payload.request.items.find(entry => entry.client_item_id === item.id)?.existing_album_id
                : undefined
        const action = payload.kind === 'move' ? undefined
            : payload.request.items.find(entry => entry.client_item_id === item.id)?.action
        if (typeof status === 'string' && SUCCESS.has(status) && typeof catalogId === 'string' && catalogId.length &&
            ((status === 'created' && action === 'create') ||
                (status === 'wishlist_acquired' && action === 'acquire_wishlist' && catalogId === expectedId))) {
            return { id: item.id, state: 'success', catalogId }
        }
        if (typeof status === 'string' && FAILURE.has(status) && (catalogId === null || catalogId === undefined)) {
            return { id: item.id, state: 'failure', detail: typeof result.detail === 'string' ? result.detail : status }
        }
        return item
    })
}

export function isConfirmedRejection(error: unknown): boolean {
    if (!isApiError(error)) return false
    if (error.kind === 'validation' && error.status === 422) return error.fieldErrors.length > 0
    if (error.kind === 'site_read_only' && error.status === 530) return error.detail === 'Site is in read-only mode'
    if (!['http', 'unauthorized'].includes(error.kind)) return false
    const documented: Record<number, string[]> = {
        400: ['Invalid shelf_id', 'Invalid book id', 'Cannot assign system shelf: removed'],
        401: ['Invalid administrator credentials'],
        403: ['Administrator access is required'],
        404: ['Shelf not found', 'Book not found'],
        409: ['Book is stashed; use the stash apply operation'],
        412: [
            'The book must be removed from the wishlist before it can be placed on a shelf',
            'A book cannot be placed on an album shelf',
            'An album cannot be placed on a book shelf',
        ],
    }
    return Boolean(error.detail && documented[error.status ?? 0]?.includes(error.detail))
}

export function blockedIds(records: readonly Submission[], scope: string, kind: SubmissionPayload['kind']): Set<string> {
    if (kind === 'move') {
        const blocked = new Set<string>()
        for (const submission of records.filter(s => s.scope === scope && s.payload.kind === kind)) {
            for (const item of submission.outcomes) {
                if (item.state === 'unknown') blocked.add(item.id)
                if (item.state === 'success' && submission.parentId) blocked.delete(item.id)
            }
        }
        return blocked
    }
    return new Set(records.filter(s => s.scope === scope && s.payload.kind === kind)
        .flatMap(s => s.outcomes.filter(o => o.state !== 'failure').map(o => o.id)))
}

/**
 * Persist synchronously before dispatch. If a later write fails, the original unknown
 * record remains the authority. No retry is performed here.
 */
export async function dispatchSubmission<T>(
    storage: Pick<Storage, 'getItem' | 'setItem'>, hostname: string, scope: string,
    shelfId: string, payload: SubmissionPayload, send: () => Promise<T>, parentId?: string,
    destinationChange = false,
): Promise<{ response: T; submission: Submission }> {
    const key = evidenceKey(hostname)
    const tenant = requireLibraryClientNamespace(hostname).libraryId
    const records = readSubmissions(storage, key)
    if (records.some(record => record.tenant !== tenant)) throw new Error('Saved evidence belongs to another library.')
    const ids = payloadIds(payload)
    if (!shelfId || !ids.length || new Set(ids).size !== ids.length ||
        payload.request.shelf_id !== shelfId || Object.hasOwn(payload.request, 'shelf_name')) {
        throw new Error('A single shelf ID and unique item IDs are required.')
    }
    const blocked = blockedIds(records, scope, payload.kind)
    if (parentId) {
        const parent = records.find(s => s.id === parentId && s.scope === scope && s.payload.kind === payload.kind &&
            (s.shelfId === shelfId || destinationChange))
        const children = records.filter(s => s.parentId === parentId)
        const expected = parent ? selectPayload(parent.payload, new Set(ids)) : null
        if (expected && destinationChange) expected.request.shelf_id = shelfId
        if (!parent || JSON.stringify(expected) !== JSON.stringify(payload) ||
            ids.some(id => !parent.outcomes.some(o => o.id === id && o.state === 'unknown') ||
            children.some(s => s.outcomes.some(o => o.id === id && o.state !== 'failure')))) {
            throw new Error('This new submission is no longer eligible.')
        }
    }
    if (!parentId && ids.some(id => blocked.has(id))) {
        throw new Error('These items have prior submission evidence. Review it before submitting again.')
    }
    const submission: Submission = {
        id: crypto.randomUUID(), tenant, shelfId, scope, createdAt: new Date().toISOString(),
        payload: structuredClone(payload), outcomes: ids.map(id => ({ id, state: 'unknown' })),
        ...(parentId ? { parentId } : {}),
    }
    writeSubmissions(storage, key, [...records, submission])
    function finish(outcomes: ItemOutcome[]) {
        const latest = readSubmissions(storage, key)
        const updated = { ...submission, outcomes }
        writeSubmissions(storage, key, latest.map(s => s.id === submission.id ? updated : s))
        return updated
    }
    let response: T
    try {
        response = await send()
    } catch (error) {
        if (isConfirmedRejection(error)) {
            finish(ids.map(id => ({ id, state: 'failure', detail: 'The server rejected this submission.' })))
        }
        throw error
    }
    return { response, submission: finish(responseOutcomes(submission, response)) }
}
