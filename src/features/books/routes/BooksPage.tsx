import {
    useLocation,
    useNavigate,
    useSearchParams,
} from 'react-router-dom'
import {
    useEffect,
    useRef,
    useState,
} from 'react'

import { BookCover } from '../components/BookCover'
import { Alert } from '../../../components/Alert'
import { AppLink } from '../../../components/AppLink'
import { Button } from '../../../components/Button'
import { BackToTop } from '../../../components/BackToTop'
import { EmptyState } from '../../../components/EmptyState'
import { formatBookAuthors } from '../authorDisplay'
import { LoadingState } from '../../../components/LoadingState'
import { QueryErrorState } from '../../../components/QueryErrorState'
import { useInfiniteBooks } from '../../../api/booksQueries'
import {
    useInfiniteIncompleteMetadataBooks,
} from '../../../api/dashboardQueries'
import { useCategories } from '../../../api/categoriesQueries'
import { useShelves } from '../../../api/shelvesQueries'
import { useHouseholdProfiles } from '../../../api/householdProfilesQueries'
import { enumDisplayValue } from '../../../api/enumDisplay'
import type {
    BookCatalogFormat,
    Status,
} from '../../../api/apiTypes'
import { useInfiniteScrollTrigger } from '../../../hooks/useInfiniteScrollTrigger'
import { formatShelfCommonNameForDisplay } from '../../shelves/shelfDisplay'
import { BooksListControls } from '../components/BooksListControls'
import {
    formatBookCategories,
} from '../categoryDisplay'
import { BooksBulkActions } from '../components/BooksBulkActions'
import { useBulkSelection } from '../useBulkSelection'
import {
    flattenInfiniteBookPages,
    parseCategoryIdParams,
    parseIsbnParam,
    parseReadStatusParam,
    parseSortByParam,
    parseSortOrderParam,
    parseTextFilterParam,
    parseCleanupFieldParam,
    parsePlacementStateParam,
    type BookCleanupField,
    type BookSortBy,
    type BookSortOrder,
} from '../booksListModel'
import { isValidIsbn } from '../utils/isbn'
import { useCollectionIsbnJump } from '../../scanning/useCollectionIsbnJump'
import { BookSelectionControl } from '../components/BookSelectionControl'
import { isBookBulkSelectable } from '../utils/bulkSelectionModel'
import {
    categoryBrowsePath,
    resolveCategoryBrowseToken,
    resolveShelfBrowseToken,
    shelfBrowsePath,
    shelfIdBrowsePath,
} from '../bookBrowseUrl'
import type { ShelfContextRead } from '../../../api/apiTypes'
import { useAuth } from '../../auth/useAuth'
import { bookCompletionState } from '../readerCompletionState'

const STATUS_VALUES: readonly Status[] = [
    'unknown',
    'available',
    'on_loan',
    'missing',
    'display_only',
    'reserved',
    'reading',
]

function displayEnum(
    value: string,
    knownValues: readonly string[],
): string {
    const result = enumDisplayValue(
        value,
        knownValues,
    )

    if (result.known) {
        return result.value
            .replaceAll('_', ' ')
            .replace(/\b\w/g, (character) =>
                character.toUpperCase(),
            )
    }

    return `${result.value} (unknown)`
}

function displayReadState(
    isRead: boolean,
): string {
    return isRead ? 'Read' : 'Unread'
}

function cleanupFieldLabel(
    field: BookCleanupField,
): string {
    switch (field) {
        case 'category':
            return 'category'
        case 'shelf':
            return 'shelf'
        case 'pages':
            return 'page count'
        case 'publisher':
            return 'publisher'
        case 'year':
            return 'publication year'
        case 'isbn':
            return 'ISBN'
    }
}

function updateListParams(
    searchParams: URLSearchParams,
    updates: {
        categoryIds?: string[] | undefined
        author?: string | undefined
        title?: string | undefined
        isbn?: string | undefined
        shelfName?: string | undefined
        isRead?: boolean | undefined
        profileId?: string | undefined
        cleanupField?: BookCleanupField | undefined
        placementState?: import('../../../api/apiTypes').PlacementState
        format?: BookCatalogFormat
        sortBy?: BookSortBy
        sortOrder?: BookSortOrder
    },
): URLSearchParams {
    const next = new URLSearchParams(searchParams)

    if ('categoryIds' in updates) {
        next.delete('category_id')

        for (const categoryId of updates.categoryIds ?? []) {
            next.append(
                'category_id',
                categoryId,
            )
        }
    }

    if ('author' in updates) {
        const author = updates.author?.trim()

        if (author) {
            next.set('author', author)
        } else {
            next.delete('author')
        }
    }

    if ('title' in updates) {
        const title = updates.title?.trim()

        if (title) {
            next.set('title', title)
        } else {
            next.delete('title')
        }
    }

    if ('isbn' in updates) {
        if (updates.isbn === undefined) {
            next.delete('isbn')
        } else {
            next.set('isbn', updates.isbn)
        }
    }

    if ('shelfName' in updates) {
        const shelfName = updates.shelfName?.trim()

        if (shelfName) {
            next.set('shelf_name', shelfName)
        } else {
            next.delete('shelf_name')
        }
    }

    if ('cleanupField' in updates) {
        if (updates.cleanupField === undefined) {
            next.delete('cleanup_field')
        } else {
            next.set(
                'cleanup_field',
                updates.cleanupField,
            )
        }
    }

    if ('placementState' in updates) {
        if (updates.placementState === undefined) {
            next.delete('placement_state')
        } else {
            next.set('placement_state', updates.placementState)
        }
    }

    if ('format' in updates) {
        if (updates.format === undefined || updates.format === 'all') next.delete('format')
        else next.set('format', updates.format)
    }

    if ('isRead' in updates) {
        if (updates.isRead === undefined) {
            next.delete('is_read')
        } else {
            next.set(
                'is_read',
                String(updates.isRead),
            )
        }
    }
    if ('profileId' in updates) { if (updates.profileId) next.set('profile_id', updates.profileId); else next.delete('profile_id') }

    if (updates.sortBy !== undefined) {
        if (updates.sortBy === 'author') {
            next.delete('sortBy')
        } else {
            next.set(
                'sortBy',
                updates.sortBy,
            )
        }
    }

    if (updates.sortOrder !== undefined) {
        if (updates.sortOrder === 'asc') {
            next.delete('sortOrder')
        } else {
            next.set(
                'sortOrder',
                updates.sortOrder,
            )
        }
    }

    next.delete('page')

    return next
}

function vanityPathToken(
    pathname: string,
    prefix: string,
): string | null | undefined {
    if (!pathname.startsWith(prefix)) {
        return undefined
    }

    const encodedToken = pathname.slice(prefix.length)

    if (!encodedToken || encodedToken.includes('/')) {
        return null
    }

    try {
        return decodeURIComponent(encodedToken)
    } catch {
        return null
    }
}

export function BooksPage({ shelfContext }: { shelfContext?: ShelfContextRead } = {}) {
    const { isAdmin } = useAuth()
    useCollectionIsbnJump(!shelfContext)

    const location = useLocation()
    const navigate = useNavigate()
    const categorySlug = vanityPathToken(
        location.pathname,
        '/books/category/',
    )
    const shelfToken = vanityPathToken(
        location.pathname,
        '/books/shelf/',
    )
    const uniqueOpenedIsbnRef =
        useRef<string | null>(null)

    const [
        searchParams,
        setSearchParams,
    ] = useSearchParams()

    const categoriesQuery = useCategories({
        inUse: true,
    })

    const shelvesQuery = useShelves()

    const categoryPathMatch = categorySlug && categoriesQuery.data
        ? resolveCategoryBrowseToken(categorySlug, categoriesQuery.data)
        : undefined
    const shelfPathMatch = shelfToken && shelvesQuery.data
        ? resolveShelfBrowseToken(shelfToken, shelvesQuery.data)
        : undefined
    const hasUnresolvedVanityPath =
        (categorySlug !== undefined && categoriesQuery.isSuccess && !categoryPathMatch) ||
        (shelfToken !== undefined && shelvesQuery.isSuccess && !shelfPathMatch)

    useEffect(() => {
        if (categoryPathMatch && categorySlug !== categoryPathMatch.slug) {
            navigate(`${categoryBrowsePath(categoryPathMatch.slug)}${location.search}`, { replace: true })
        }
        if (shelfPathMatch && shelfToken !== shelfPathMatch.common_name) {
            navigate(`${shelfBrowsePath(shelfPathMatch.common_name)}${location.search}`, { replace: true })
        }
    }, [categoryPathMatch, categorySlug, location.search, navigate, shelfPathMatch, shelfToken])

    const sortBy = parseSortByParam(
        searchParams.get('sortBy'),
    )
    const sortOrder = parseSortOrderParam(
        searchParams.get('sortOrder'),
    )
    const categoryIds = categoryPathMatch
        ? [categoryPathMatch.category_id]
        : parseCategoryIdParams(searchParams.getAll('category_id'))
    const author = parseTextFilterParam(
        searchParams.get('author'),
    )
    const title = parseTextFilterParam(
        searchParams.get('title'),
    )
    const shelfName = shelfContext?.common_name ?? (shelfPathMatch
        ? shelfPathMatch.common_name
        : parseTextFilterParam(searchParams.get('shelf_name')))
    const shelfNameFilter = shelfContext
        ? parseTextFilterParam(searchParams.get('shelf_name'))
        : shelfName
    const placementState = parsePlacementStateParam(
        searchParams.get('placement_state'),
    )
    const formatParam = searchParams.get('format')
    const format: BookCatalogFormat = formatParam === 'physical' || formatParam === 'epub' ? formatParam : 'all'
    const isRead = parseReadStatusParam(
        searchParams.get('is_read'),
    )
    const profileId = parseTextFilterParam(searchParams.get('profile_id'))
    const householdProfiles = useHouseholdProfiles()

    const cleanupField = shelfContext ? undefined : parseCleanupFieldParam(
        searchParams.get('cleanup_field'),
    )

    const isbn = parseIsbnParam(
        searchParams.get('isbn'),
    )

    const isBulkRebalance = !shelfContext &&
        searchParams.get('bulk_rebalance') === '1'
    const isBulkReview = !shelfContext &&
        searchParams.get('bulk_review') === '1'

    const isUnifiedSearch =
        author !== undefined &&
        title === undefined

    /*
     * Unified catalog search tries the entered value
     * against authors first.
     *
     * Explicit title URLs and legacy author+title URLs
     * continue to use their filters literally.
     */
    const authorBooksQuery = useInfiniteBooks({
        categoryIds:
            categoryIds.length === 0
                ? undefined
                : categoryIds,
        author,
        title,
        isbn,
        shelfName: shelfNameFilter,
        shelfId: shelfContext?.shelf_id,
        placementState,
        format,
        isRead,
        profileId,
        sortBy,
        sortOrder,
        enabled: cleanupField === undefined && !hasUnresolvedVanityPath,
    })

    const authorSearchTotal =
        authorBooksQuery.data?.pages[0]?.total

    const shouldTryTitleSearch =
        cleanupField === undefined &&
        isUnifiedSearch &&
        authorBooksQuery.isSuccess &&
        authorSearchTotal === 0

    /*
     * Only make the fallback request after the author
     * search has completed successfully with zero matches.
     *
     * All other active catalog filters remain applied.
     */
    const titleFallbackBooksQuery =
        useInfiniteBooks({
            categoryIds:
                categoryIds.length === 0
                    ? undefined
                    : categoryIds,
            author: undefined,
            title: author,
            isbn,
            shelfName: shelfNameFilter,
            shelfId: shelfContext?.shelf_id,
            placementState,
            format,
            isRead,
            profileId,
            sortBy,
            sortOrder,
            enabled: shouldTryTitleSearch && !hasUnresolvedVanityPath,
        })

    const catalogBooksQuery =
        shouldTryTitleSearch
            ? titleFallbackBooksQuery
            : authorBooksQuery

    const cleanupBooksQuery =
        useInfiniteIncompleteMetadataBooks({
            field: cleanupField,
            enabled: cleanupField !== undefined,
        })

    const booksQuery =
        cleanupField === undefined
            ? catalogBooksQuery
            : cleanupBooksQuery

    const fetchNextBooksPage =
        booksQuery.fetchNextPage

    const books = flattenInfiniteBookPages(
        booksQuery.data?.pages,
    )
    const total =
        booksQuery.data?.pages[0]?.total ?? 0
    const hasActiveFilters =
        categoryIds.length > 0 ||
        author !== undefined ||
        title !== undefined ||
        isbn !== undefined ||
        shelfName !== undefined ||
        placementState !== undefined ||
        format !== 'all' ||
        isRead !== undefined ||
        cleanupField !== undefined

    const bulkSelectionResultIdentity =
        JSON.stringify({
            categoryIds,
            author: author ?? null,
            title: title ?? null,
            isbn: isbn ?? null,
            shelfName: shelfName ?? null,
            shelfId: shelfContext?.shelf_id ?? null,
            placementState: placementState ?? null,
            format,
            isRead: isRead ?? null,
            cleanupField: cleanupField ?? null,
        })

    const [
        isBulkSelectionMode,
        setIsBulkSelectionMode,
    ] = useState(isBulkRebalance || isBulkReview)

    const bulkSelection = useBulkSelection({
        books,
        resultIdentity:
        bulkSelectionResultIdentity,
    })

    useEffect(() => {
        if (
            shelfContext !== undefined ||
            cleanupField !== undefined ||
            isbn === undefined ||
            !isValidIsbn(isbn) ||
            !booksQuery.isSuccess ||
            total !== 1 ||
            books.length !== 1 ||
            uniqueOpenedIsbnRef.current === isbn
        ) {
            return
        }

        uniqueOpenedIsbnRef.current = isbn

        navigate(
            `/books/${books[0].book_id}`,
            {
                replace: true,
            },
        )
    }, [
        cleanupField,
        shelfContext,
        books,
        booksQuery.isSuccess,
        isbn,
        navigate,
        total,
    ])

    const {
        getRowRef,
    } = useInfiniteScrollTrigger({
        enabled: booksQuery.isSuccess,
        hasNextPage: booksQuery.hasNextPage,
        isFetchingNextPage:
            booksQuery.isFetchingNextPage,
        fetchNextPage: () => {
            void fetchNextBooksPage()
        },
        itemCount: books.length,
    })

    if ((categorySlug !== undefined && categoriesQuery.isPending) || (shelfToken !== undefined && shelvesQuery.isPending)) {
        return <section className="route-page"><h1 tabIndex={-1}>Books</h1><LoadingState label="Resolving catalog link…" /></section>
    }

    if (hasUnresolvedVanityPath) {
        return <section className="route-page"><h1 tabIndex={-1}>Books</h1><EmptyState title="Catalog link not found."><p>This category or shelf is not available in this library.</p><AppLink to="/books" variant="secondary">Browse books</AppLink></EmptyState></section>
    }

    if (booksQuery.isPending) {
        return (
            <section className="route-page">
                <h1 tabIndex={-1}>Books</h1>
                <LoadingState label="Loading books…" />
            </section>
        )
    }

    if (booksQuery.isLoadingError) {
        return (
            <section className="route-page">
                <h1 tabIndex={-1}>Books</h1>
                <QueryErrorState
                    title="Unable to load books"
                    error={booksQuery.error}
                    onRetry={() => {
                        void booksQuery.refetch()
                    }}
                />
            </section>
        )
    }

    if (total === 0 && !hasActiveFilters) {
        return (
            <section className="route-page">
                <h1 tabIndex={-1}>Books</h1>

                <EmptyState title="Your library is empty.">
                    <p>
                        Add your first book to get
                        started.
                    </p>

                    {isAdmin ? <AppLink
                        to="/books/new"
                        variant="primary"
                        mutating
                    >
                        Add Book
                    </AppLink> : null}
                </EmptyState>
            </section>
        )
    }

    return (
        <section className="route-page books-page">
            <div className="books-page__heading">
                <h1 tabIndex={-1}>Books</h1>
                <p>
                    {total} books in the library.
                </p>
            </div>

            <div className="books-page__control-rail">

            {isAdmin && isBulkSelectionMode ? (
                <BooksBulkActions
                    destinationShelfId={shelfContext?.shelf_id}
                    selectedBookIds={
                        bulkSelection.selectedBooks.map(
                            (book) => book.book_id,
                        )
                    }
                    selectedCount={
                        bulkSelection.selectedCount
                    }
                    onSelectVisible={
                        bulkSelection.selectVisible
                    }
                    onClear={bulkSelection.clear}
                    onGenerateLabels={() => {
                        const query = bulkSelection.selectedBooks
                            .map((book) => `book_id=${encodeURIComponent(book.book_id)}`)
                            .join('&')
                        navigate(`/books/labels?${query}`)
                    }}
                    onExit={() => {
                        bulkSelection.clear()
                        setIsBulkSelectionMode(false)
                        if (isBulkReview) {
                            const next = new URLSearchParams(searchParams)
                            next.delete('bulk_review')
                            setSearchParams(next, { replace: true })
                        }
                    }}
                    reviewMode={isBulkReview}
                    onMoveSuccess={(response) => {
                        if (!isBulkRebalance) {
                            return
                        }

                        window.opener?.postMessage(
                            {
                                type: 'shade-bulk-add-rebalance-complete',
                                shelfName: response.shelf_name,
                                movedCount: response.moved_count,
                            },
                            window.location.origin,
                        )
                        window.opener?.focus()
                        window.close()
                    }}
                />
            ) : null}

            {cleanupField === undefined && householdProfiles.data?.household_mode_enabled ? <label className="books-toolbar__shelf"><span>Reader</span><select aria-label="Reader" value={profileId ?? ''} onChange={(event) => setSearchParams(updateListParams(searchParams, { profileId: event.target.value || undefined }), { replace: true })}><option value="">All household readers</option>{householdProfiles.data.items.map((profile) => <option key={profile.profile_id} value={profile.profile_id}>{profile.display_name}</option>)}</select></label> : null}
            {cleanupField === undefined ? (
            <BooksListControls
                key={`${categoryIds.join(',')}:${shelfName ?? ''}:${author ?? ''}:${title ?? ''}:${isRead === undefined ? '' : String(isRead)}`}
                categories={
                    categoriesQuery.data ?? []
                }
                categoryIds={categoryIds}
                shelves={shelvesQuery.data ?? []}
                shelfName={shelfName}
                format={format}
                author={author ?? ''}
                title={title ?? ''}
                isRead={isRead}
                sortBy={sortBy}
                sortOrder={sortOrder}
                selectionMode={
                    isBulkSelectionMode
                }
                onEnterSelectionMode={() => {
                    if (!isAdmin) return
                    setIsBulkSelectionMode(true)
                }}

                onSearch={(search) => {
                    setSearchParams(
                        updateListParams(
                            searchParams,
                            {
                                /*
                                    * A unified search is represented
                                    * by author alone. BooksPage tries
                                    * author first and falls back to
                                    * title when author has no matches.
                                 */
                                author: search,
                                title: undefined,
                            },
                        ),
                        {
                            replace: true,
                        },
                    )
                }}

                onCategoryIdsChange={(
                    nextCategoryIds,
                ) => {
                    const category =
                        nextCategoryIds.length === 1
                            ? categoriesQuery.data?.find(
                                (entry) => entry.category_id === nextCategoryIds[0],
                            )
                            : undefined

                    if (category && !shelfContext) {
                        const next = updateListParams(searchParams, { categoryIds: [] })
                        navigate(`${categoryBrowsePath(category.slug)}${next.size ? `?${next.toString()}` : ''}`, { replace: true })
                        return
                    }

                    setSearchParams(
                        updateListParams(
                            searchParams,
                            {
                                categoryIds:
                                    nextCategoryIds,
                            },
                        ),
                        {
                            replace: true,
                        },
                    )
                }}

                onReadStatusChange={(nextIsRead) => {
                    setSearchParams(
                        updateListParams(
                            searchParams,
                            {
                                isRead: nextIsRead,
                            },
                        ),
                        {
                            replace: true,
                        },
                    )
                }}

                onShelfNameChange={(nextShelfName) => {
                    const shelf = nextShelfName
                        ? shelvesQuery.data?.find((entry) => entry.common_name === nextShelfName)
                        : undefined

                    if (shelf) {
                        const next = updateListParams(searchParams, { shelfName: undefined })
                        navigate(`${shelfIdBrowsePath(shelf.shelf_id)}${next.size ? `?${next.toString()}` : ''}`, { replace: true })
                        return
                    }

                    if (shelfContext && !nextShelfName) {
                        const next = updateListParams(searchParams, { shelfName: undefined })
                        next.delete('media')
                        navigate(`/books${next.size ? `?${next}` : ''}`, { replace: true })
                        return
                    }

                    setSearchParams(
                        updateListParams(
                            searchParams,
                            {
                                shelfName:
                                    nextShelfName,
                            },
                        ),
                        {
                            replace: true,
                        },
                    )
                }}

                onFormatChange={(nextFormat) => {
                    setSearchParams(updateListParams(searchParams, { format: nextFormat }), { replace: true })
                }}

                onSortChange={(
                    nextSortBy,
                    nextSortOrder,
                ) => {
                    setSearchParams(
                        updateListParams(
                            searchParams,
                            {
                                sortBy: nextSortBy,
                                sortOrder:
                                nextSortOrder,
                            },
                        ),
                        {
                            replace: true,
                        },
                    )
                }}

                onClear={() => {
                    if (categorySlug !== undefined || shelfToken !== undefined || shelfContext) {
                        navigate('/books', { replace: true })
                        return
                    }

                    setSearchParams(
                        updateListParams(
                            searchParams,
                            {
                                categoryIds: [],
                                author: undefined,
                                title: undefined,
                                isbn: undefined,
                                shelfName: undefined,
                                isRead: undefined,
                                cleanupField: undefined,
                                placementState: undefined,
                                format: undefined,
                            },
                        ),
                        {
                            replace: true,
                        },
                    )
                }}
            /> ) : null}

            {cleanupField !== undefined ? (
                <div
                    className="books-page__isbn-filter"
                    role="status"
                    aria-live="polite"
                >
                    <p>
                        Showing books missing{' '}
                        <strong>
                            {cleanupFieldLabel(cleanupField)}
                        </strong>
                        .
                    </p>

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                            setSearchParams(
                                updateListParams(
                                    searchParams,
                                    {
                                        cleanupField: undefined,
                                    },
                                ),
                                {
                                    replace: true,
                                },
                            )
                        }}
                    >
                        Clear cleanup filter
                    </Button>

                    {isAdmin && !isBulkSelectionMode ? (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                                setIsBulkSelectionMode(true)
                            }}
                        >
                            Select
                        </Button>
                    ) : null}
                </div>
            ) : null}
            </div>

            {cleanupField === undefined &&
            isbn !== undefined ? (
                <div
                    className="books-page__isbn-filter"
                    role="status"
                    aria-live="polite"
                >
                    <p>
                        Showing books matching ISBN{' '}
                        <strong>{isbn}</strong>.
                    </p>

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                            setSearchParams(
                                updateListParams(
                                    searchParams,
                                    {
                                        isbn: undefined,
                                    },
                                ),
                                {
                                    replace: true,
                                },
                            )
                        }}
                    >
                        Clear ISBN
                    </Button>
                </div>
            ) : null}

            {cleanupField === undefined &&
            shelfName !== undefined ? (
                <div
                    className="books-page__isbn-filter"
                    role="status"
                    aria-live="polite"
                >
                    <p>
                        Showing books on shelf{' '}
                        <strong>
                            {formatShelfCommonNameForDisplay(
                                shelfName,
                            )}
                        </strong>.
                    </p>

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                            if (shelfContext) {
                                const next = updateListParams(searchParams, { shelfName: undefined })
                                next.delete('media')
                                navigate(`/books${next.size ? `?${next}` : ''}`, { replace: true })
                                return
                            }
                            setSearchParams(
                                updateListParams(
                                    searchParams,
                                    {
                                        shelfName: undefined,
                                    },
                                ),
                                {
                                    replace: true,
                                },
                            )
                        }}
                    >
                        Clear shelf
                    </Button>
                </div>
            ) : null}

            {total === 0 ? (
                <EmptyState title="No books match these filters.">
                    <p>
                        Try changing or clearing the current
                        filters.
                    </p>

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                            setSearchParams(
                                updateListParams(
                                    searchParams,
                                    {
                                        categoryIds: [],
                                        author: undefined,
                                        title: undefined,
                                        isbn: undefined,
                                        shelfName: undefined,
                                        isRead: undefined,
                                        format: undefined,
                                    },
                                ),
                                {
                                    replace: true,
                                },
                            )
                        }}
                    >
                        Clear filters
                    </Button>
                </EmptyState>
            ) : null}

            {total > 0 ? (
                <ul
                    className="books-list"
                    aria-label="Library books"
                >
                    {books.map((book, index) => {
                        const completion = bookCompletionState(book, profileId)
                        const status = displayEnum(
                            book.status,
                            STATUS_VALUES,
                        )

                        const category =
                            formatBookCategories(
                                book.categories,
                            )

                        const shelf = book.shelf_name
                            ? formatShelfCommonNameForDisplay(
                                book.shelf_name,
                            )
                            : book.placement_state === 'stashed'
                                ? 'Stash'
                                : book.available_formats?.includes('epub') && !book.available_formats.includes('physical')
                                    ? 'Digital collection'
                                    : 'Unshelved'

                        const isSelectable =
                            isBookBulkSelectable(book)

                        const isSelected =
                            bulkSelection.isSelected(
                                book.book_id,
                            )

                        return (
                            <li
                                key={book.book_id}
                                ref={getRowRef(index)}
                                className="books-list__item"
                            >
                                <article
                                    className={
                                        isSelected
                                            ? 'book-card book-card--selected'
                                            : 'book-card'
                                    }
                                >
                                    {isAdmin && isBulkSelectionMode &&
                                    isSelectable ? (
                                        <div className="book-card__selection">
                                            <BookSelectionControl
                                                bookTitle={book.title}
                                                checked={isSelected}
                                                onChange={() => {
                                                    bulkSelection.toggle(
                                                        book.book_id,
                                                    )
                                                }}
                                            />
                                        </div>
                                    ) : null}

                                    <div className="book-card__cover">
                                        <BookCover
                                            bookId={book.book_id}
                                            title={book.title}
                                            status={book.status}
                                            decorative
                                        />
                                    </div>

                                    <div className="book-card__content">
                                        <div className="book-card__heading">
                                            <h2 className="book-card__title">
                                                <AppLink
                                                    to={`/books/${book.book_id}`}
                                                    target={
                                                        cleanupField !== undefined
                                                            ? '_blank'
                                                            : undefined
                                                    }
                                                    rel={
                                                        cleanupField !== undefined
                                                            ? 'noopener noreferrer'
                                                            : undefined
                                                    }
                                                    state={{
                                                        booksReturnTo:
                                                            `${location.pathname}${location.search}`,
                                                    }}
                                                >
                                                    {book.title}
                                                </AppLink>
                                            </h2>

                                            <p className="book-card__author">
                                                {formatBookAuthors(
                                                    book.authors,
                                                )}
                                            </p>
                                            {book.available_formats?.includes('epub') ? <p className="book-card__format">{book.available_formats.includes('physical') ? 'Physical + EPUB' : 'EPUB edition'}</p> : null}
                                        </div>

                                        <dl className="book-card__metadata">
                                        <div className="book-card__field">
                                            <dt>Status</dt>
                                            <dd>{status}</dd>
                                        </div>

                                        <div className="book-card__field">
                                            <dt>Reading</dt>
                                            <dd>
                                                {displayReadState(
                                                    completion.isComplete,
                                                )}
                                            </dd>
                                        </div>

                                        <div className="book-card__field">
                                            <dt>Rating</dt>
                                            <dd>
                                                {completion.rating === null || completion.rating === undefined
                                                    ? '—'
                                                    : `${completion.rating} / 5`}
                                            </dd>
                                        </div>

                                        <div className="book-card__field">
                                            <dt>Category</dt>
                                            <dd>{category}</dd>
                                        </div>

                                        <div className="book-card__field">
                                            <dt>Shelf</dt>
                                            <dd>{shelf}</dd>
                                        </div>
                                        </dl>
                                    </div>
                                </article>
                            </li>
                        )
                    })}
                </ul>
            ) : null}

            {booksQuery.isFetchingNextPage ? (
                <div className="infinite-scroll__footer">
                    <LoadingState label="Loading more books…" />
                </div>
            ) : null}

            {booksQuery.isFetchNextPageError ? (
                <div className="infinite-scroll__footer">
                    <Alert variant="error">
                        Unable to load more books.
                    </Alert>

                    <Button
                        variant="secondary"
                        onClick={() => {
                            void fetchNextBooksPage()
                        }}
                    >
                        Retry
                    </Button>
                </div>
            ) : null}

            <BackToTop enabled={books.length > 30} />
        </section>
    )
}
