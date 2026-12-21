import { useParams, useSearchParams } from 'react-router-dom'

import { useShelfContext } from '../../../api/shelvesQueries'
import { isApiError } from '../../../api/apiErrors'
import { AppLink, Button, EmptyState, LoadingState } from '../../../components'
import { AuthControl } from '../../auth/AuthControl'
import { useAuth } from '../../auth/useAuth'
import { BooksPage } from '../../books/routes/BooksPage'
import { AlbumsPage } from '../../albums/routes/AlbumsPage'
import { isShelfId, shelfIdBrowsePath } from '../../books/bookBrowseUrl'
import { formatShelfCommonNameForDisplay } from '../shelfDisplay'

export function ShelfBrowsePage() {
    const { shelfId = '' } = useParams()
    const [params] = useSearchParams()
    const { isAdmin } = useAuth()
    const validId = isShelfId(shelfId)
    const query = useShelfContext(shelfId, validId)
    const shelf = query.data
    const matches = shelf && isShelfId(shelf.shelf_id) &&
        shelf.shelf_id.toLowerCase() === shelfId.toLowerCase() &&
        typeof shelf.common_name === 'string' && typeof shelf.is_system === 'boolean' &&
        typeof shelf.is_physical_location === 'boolean'

    if (validId && query.isPending) {
        return <section className="route-page"><h1 tabIndex={-1}>Shelf</h1><LoadingState label="Resolving shelf link…" /></section>
    }

    if (!validId || query.isError || !matches) {
        const status = isApiError(query.error) ? query.error.status : undefined
        const denied = status === 401 || status === 403
        const retry = validId && query.isError && status !== 404 && status !== 400
        return <section className="route-page">
            <h1 tabIndex={-1}>Shelf unavailable</h1>
            <EmptyState title="This shelf link is unavailable.">
                <p>Check the link or browse the catalog in your current library.</p>
                {denied && !isAdmin ? <AuthControl /> : null}
                {retry ? <Button type="button" variant="secondary" onClick={() => void query.refetch()}>Retry</Button> : null}
                <AppLink to="/books" variant="secondary">Browse books</AppLink>
            </EmptyState>
        </section>
    }

    const albums = params.get('media') === 'albums'
    function mediaPath(media: 'books' | 'albums') {
        const next = new URLSearchParams(params)
        if (media === 'albums') next.set('media', 'albums')
        else next.delete('media')
        return `${shelfIdBrowsePath(shelfId)}${next.size ? `?${next}` : ''}`
    }

    return <>
        <section className="route-page">
            <h1 tabIndex={-1}>Shelf {formatShelfCommonNameForDisplay(shelf.common_name)}</h1>
            {shelf.is_system ? <p>System shelf</p> : null}
            {shelf.is_physical_location ? <p>Declared physical location. Catalog placement does not verify physical presence.</p> : null}
            <nav className="form-actions" aria-label="Shelf contents">
                <AppLink to={mediaPath('books')} aria-current={!albums ? 'page' : undefined}>Books</AppLink>
                <AppLink to={mediaPath('albums')} aria-current={albums ? 'page' : undefined}>Albums</AppLink>
            </nav>
            {isAdmin && shelf.common_name !== 'removed' ? <div className="form-actions">
                <AppLink to={`/books/bulk-add?shelf_id=${encodeURIComponent(shelf.shelf_id)}`} mutating>Intake books here</AppLink>
                <AppLink to={`/albums/bulk-add?shelf_id=${encodeURIComponent(shelf.shelf_id)}`} mutating>Intake albums here</AppLink>
            </div> : null}
        </section>
        {albums ? <AlbumsPage shelfContext={shelf} /> : <BooksPage shelfContext={shelf} />}
    </>
}
