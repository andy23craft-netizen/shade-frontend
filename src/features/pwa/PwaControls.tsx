import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

function isReaderPath(path: string): boolean {
    return path.startsWith('/epub-reader') || path.includes('/read-epub') || path.startsWith('/pdf-library')
}

export function PwaControls() {
    const location = useLocation()
    const [waiting, setWaiting] = useState<ServiceWorker | null>(null)
    const [reloadAvailable, setReloadAvailable] = useState(false)
    const [deferred, setDeferred] = useState(false)
    const [blocked, setBlocked] = useState(false)
    const dirty = useRef(false)
    const requested = useRef(false)
    const unsafeToReload = () => dirty.current || window.location.pathname !== '/' || isReaderPath(window.location.pathname) ||
        Boolean(document.querySelector('main form, audio'))

    useEffect(() => {
        dirty.current = false
    }, [location.key])

    useEffect(() => {
        const markDirty = () => { dirty.current = true }
        document.addEventListener('input', markDirty, true)
        document.addEventListener('change', markDirty, true)
        return () => {
            document.removeEventListener('input', markDirty, true)
            document.removeEventListener('change', markDirty, true)
        }
    }, [])

    useEffect(() => {
        if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
        let disposed = false
        let controlled = Boolean(navigator.serviceWorker.controller)
        let registration: ServiceWorkerRegistration | undefined
        const controllerChanged = () => {
            if (requested.current && !unsafeToReload()) {
                window.location.reload()
                return
            }
            if (controlled) {
                setWaiting(null)
                setReloadAvailable(true)
                setDeferred(false)
            }
            controlled = true
        }
        const check = () => {
            if (document.visibilityState === 'visible') void registration?.update().catch(() => {})
        }
        const observe = (worker: ServiceWorker) => {
            const changed = () => {
                if (!disposed && worker.state === 'installed' && navigator.serviceWorker.controller) {
                    setWaiting(worker)
                    setDeferred(false)
                }
            }
            worker.addEventListener('statechange', changed)
            changed()
        }
        const updateFound = () => {
            if (registration?.installing) observe(registration.installing)
        }
        navigator.serviceWorker.addEventListener('controllerchange', controllerChanged)
        void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(reg => {
            if (disposed) return
            registration = reg
            if (reg.waiting) setWaiting(reg.waiting)
            reg.addEventListener('updatefound', updateFound)
            document.addEventListener('visibilitychange', check)
            updateFound()
        }).catch(() => {
            // The ordinary browser experience remains available without a worker.
        })
        return () => {
            disposed = true
            registration?.removeEventListener('updatefound', updateFound)
            document.removeEventListener('visibilitychange', check)
            navigator.serviceWorker.removeEventListener('controllerchange', controllerChanged)
        }
    }, [])

    const update = () => {
        if (unsafeToReload()) {
            setBlocked(true)
            return
        }
        setBlocked(false)
        if (waiting) {
            requested.current = true
            waiting.postMessage({ type: 'SHADE_ACTIVATE' })
        } else if (reloadAvailable) window.location.reload()
    }

    return <>
        {(waiting || reloadAvailable) && <aside className="pwa-update" aria-label="Application update">
            {deferred ? <button type="button" onClick={() => setDeferred(false)}>Show update options</button> : <>
                <p role="status">A Shade update is available.</p>
                {blocked && <p>Finish your current work and return Home before updating.</p>}
                <button type="button" onClick={update}>Update</button>{' '}
                <button type="button" onClick={() => { setDeferred(true); setBlocked(false) }}>Defer</button>
            </>}
        </aside>}
        <details className="pwa-guidance">
            <summary>Install Shade</summary>
            <p>Use your browser's install or add to Home Screen option if available. On Safari, use Share or Add to Dock.
                If your browser offers no installation option, Shade works in the browser.</p>
        </details>
    </>
}
