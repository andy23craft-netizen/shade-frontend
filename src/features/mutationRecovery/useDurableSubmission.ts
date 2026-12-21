import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useConnection } from '../connection/useConnection'
import { useAuth } from '../auth/useAuth'
import { useSiteReadOnly } from '../siteReadOnly/useSiteReadOnly'
import { createShelvesApi } from '../../api/shelvesApi'
import { isShelfId } from '../books/bookBrowseUrl'
import {
    blockedIds, dispatchSubmission, evidenceKey, readSubmissions, subscribeEvidence,
    type SubmissionPayload,
} from './submissions'

function snapshot() {
    try { return window.localStorage.getItem(evidenceKey(window.location.hostname)) ?? '[]' }
    catch { return '' }
}

export function useSubmissionEvidence() {
    const raw = useSyncExternalStore(subscribeEvidence, snapshot, () => '[]')
    return useMemo(() => {
        try {
            const key = evidenceKey(window.location.hostname)
            const records = readSubmissions({ getItem: () => raw }, key)
            return { records, available: true }
        } catch { return { records: [], available: false } }
    }, [raw])
}

export function useBlockedSubmissionIds(scope: string, kind: SubmissionPayload['kind']) {
    const { records, available } = useSubmissionEvidence()
    return { ids: blockedIds(records, scope, kind), available }
}

export function useDurableSubmission() {
    const { apiClient } = useConnection()
    const { isAdmin } = useAuth()
    const { writesDisabled } = useSiteReadOnly()
    const access = useRef({ isAdmin, writesDisabled, mounted: true })
    useLayoutEffect(() => {
        access.current.isAdmin = isAdmin
        access.current.writesDisabled = writesDisabled
    }, [isAdmin, writesDisabled])
    useEffect(() => {
        const current = access.current
        current.mounted = true
        return () => { current.mounted = false }
    }, [])
    return async function submit<T>(
        scope: string, shelfId: string, payload: SubmissionPayload, send: () => Promise<T>, parentId?: string,
        destinationChange = false,
    ) {
        if (!isAdmin || writesDisabled) throw new Error('Administrator access and a writable library are required.')
        if (!isShelfId(shelfId)) throw new Error('Select a valid shelf destination.')
        const shelf = await createShelvesApi(apiClient).get(shelfId)
        if (!access.current.mounted || !access.current.isAdmin || access.current.writesDisabled) {
            throw new Error('Access changed before submission. Review the draft after signing in.')
        }
        if (shelf.shelf_id !== shelfId || shelf.common_name === 'removed') {
            throw new Error('The destination is unavailable.')
        }
        return dispatchSubmission(window.localStorage, window.location.hostname, scope, shelfId, payload, send, parentId, destinationChange)
    }
}
