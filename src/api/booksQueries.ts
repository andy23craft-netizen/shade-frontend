import {
    keepPreviousData,
    useInfiniteQuery,
    useMutation,
    useQuery,
    useQueries,
    useQueryClient,
} from '@tanstack/react-query'

import { isBookIdentityError } from './bookIdentity'
import {
    createBooksApi,
} from './booksApi'
import { createLoansApi } from './loansApi'
import {
    queryKeys,
} from './queryKeys'

import {
    useConnection,
} from '../features/connection/useConnection'

import {
    INFINITE_SCROLL_BATCH_SIZE,
} from '../features/shared/infiniteScrollConfig'

import type {
    BookCreate,
    BookCheckoutRequest,
    BookList,
    BookRead,
    BookCatalogFormat,
    RelatedBookEditionList,
    BookSummaryRefreshResponse,
    BookUpdate,
    BulkBookImportRequest,
    BulkBookAvailabilityRequest,
    BulkBookLookupRequest,
    BulkBookStashRequest,
    BulkShelfMoveRequest,
    BulkStashApplyRequest,
    CheckinRequest,
    MarkReadRequest,
    MarkUnreadRequest,
    PlacementState,
    SetBookAvailabilityRequest,
    SetBookFlagRequest,
    Status,
} from './apiTypes'

function getNextListPageParam(
    lastPage: BookList,
    allPages: BookList[],
): number | undefined {
    const loaded = allPages.reduce(
        (count, page) =>
            count + page.items.length,
        0,
    )

    return loaded < lastPage.total
        ? loaded
        : undefined
}

async function invalidateBookCaches(
    queryClient: ReturnType<
        typeof useQueryClient
    >,
    id?: string,
    options: {
        loans?: boolean
    } = {},
): Promise<void> {
    await queryClient.invalidateQueries({
        queryKey: queryKeys.books.all,
    })

    if (id !== undefined) {
        await queryClient.invalidateQueries({
            queryKey: queryKeys.books.detail(id),
        })
    }

    if (options.loans) {
        await queryClient.invalidateQueries({
            queryKey: queryKeys.loans.all,
        })
    }

    await queryClient.invalidateQueries({
        queryKey: queryKeys.dashboard.all,
    })
}

async function invalidateBulkShelfMoveCaches(
    queryClient: ReturnType<
        typeof useQueryClient
    >,
    bookIds: readonly string[],
): Promise<void> {
    await queryClient.invalidateQueries({
        queryKey: queryKeys.books.all,
    })

    for (const bookId of bookIds) {
        await queryClient.invalidateQueries({
            queryKey: queryKeys.books.detail(bookId),
        })
    }

    await queryClient.invalidateQueries({
        queryKey: queryKeys.shelves.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.dashboard.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.collections.all,
    })

    // Shelf automation is configured per library. Re-read settings after any
    // placement change so controls do not rely on a stale TBR/Reserved mapping.
    await queryClient.invalidateQueries({
        queryKey: ['library'],
    })
}

async function invalidateBulkBookImportCaches(
    queryClient: ReturnType<
        typeof useQueryClient
    >,
    bookIds: readonly string[],
): Promise<void> {
    await queryClient.invalidateQueries({
        queryKey: queryKeys.books.all,
    })

    for (const bookId of bookIds) {
        await queryClient.invalidateQueries({
            queryKey: queryKeys.books.detail(bookId),
        })
    }

    await queryClient.invalidateQueries({
        queryKey: queryKeys.shelves.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.dashboard.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.wishlists.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.authors.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.categories.all,
    })

    await queryClient.invalidateQueries({
        queryKey: queryKeys.collections.all,
    })
}

function writeBookDetailCache(
    queryClient: ReturnType<
        typeof useQueryClient
    >,
    book: BookRead,
): void {
    queryClient.setQueryData(
        queryKeys.books.detail(book.book_id),
        book,
    )
}

async function invalidateBookCover(
    queryClient: ReturnType<
        typeof useQueryClient
    >,
    id: string,
): Promise<void> {
    await queryClient.invalidateQueries({
        queryKey:
            queryKeys.bookCovers.detail(id),
    })
}

export function useBooks(
    options: {
        bookId?: string
        isbn?: string
        author?: string
        title?: string
        categoryIds?: readonly string[]
        shelfName?: string
        shelfId?: string
        placementState?: PlacementState
        format?: BookCatalogFormat
        isRead?: boolean
        status?: Status
        publicationYearMin?: number
        publicationYearMax?: number
        skip?: number
        take?: number
        sortBy?: string
        sortOrder?: string
        enabled?: boolean
    } = {},
) {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    const bookId = options.bookId
    const isbn = options.isbn
    const author = options.author
    const title = options.title
    const categoryIds = options.categoryIds
    const shelfName = options.shelfName
    const shelfId = options.shelfId
    const placementState = options.placementState
    const format = options.format
    const isRead = options.isRead
    const status = options.status
    const publicationYearMin = options.publicationYearMin
    const publicationYearMax = options.publicationYearMax
    const skip = options.skip
    const take = options.take
    const sortBy = options.sortBy
    const sortOrder = options.sortOrder
    const enabled = options.enabled ?? true

    return useQuery({
        queryKey: queryKeys.books.list({
            bookId,
            isbn,
            author,
            title,
            categoryIds,
            shelfName,
            shelfId,
            placementState,
            format,
            isRead,
            status,
            publicationYearMin,
            publicationYearMax,
            skip,
            take,
            sortBy,
            sortOrder,
        }),
        queryFn: ({
                      signal,
                  }) =>
            booksApi.list({
                bookId,
                isbn,
                author,
                title,
                categoryIds,
                shelfName,
                shelfId,
                placementState,
                format,
                isRead,
                status,
                publicationYearMin,
                publicationYearMax,
                skip,
                take,
                sortBy,
                sortOrder,
                signal,
            }),
        enabled,
    })
}

export function useInfiniteBooks(
    options: {
        bookId?: string
        isbn?: string
        author?: string
        title?: string
        categoryIds?: readonly string[]
        shelfName?: string
        shelfId?: string
        placementState?: PlacementState
        format?: BookCatalogFormat
        isRead?: boolean
        profileId?: string
        status?: Status
        publicationYearMin?: number
        publicationYearMax?: number
        sortBy?: string
        sortOrder?: string
        enabled?: boolean
    } = {},
) {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    const bookId = options.bookId
    const isbn = options.isbn
    const author = options.author
    const title = options.title
    const categoryIds = options.categoryIds
    const shelfName = options.shelfName
    const shelfId = options.shelfId
    const placementState = options.placementState
    const format = options.format
    const isRead = options.isRead
    const profileId = options.profileId
    const status = options.status
    const publicationYearMin = options.publicationYearMin
    const publicationYearMax = options.publicationYearMax
    const sortBy = options.sortBy
    const sortOrder = options.sortOrder
    const enabled = options.enabled ?? true

    return useInfiniteQuery({
        queryKey: queryKeys.books.infiniteList({
            bookId,
            isbn,
            author,
            title,
            categoryIds,
            shelfName,
            shelfId,
            placementState,
            format,
            isRead,
            profileId,
            status,
            publicationYearMin,
            publicationYearMax,
            sortBy,
            sortOrder,
            take: INFINITE_SCROLL_BATCH_SIZE,
        }),
        initialPageParam: 0,
        queryFn: ({
            pageParam,
            signal,
        }) =>
            booksApi.list({
                bookId,
                isbn,
                author,
                title,
                categoryIds,
                shelfName,
                shelfId,
                placementState,
                format,
                isRead,
                profileId,
                    status,
                    publicationYearMin,
                    publicationYearMax,
                skip: pageParam,
                take: INFINITE_SCROLL_BATCH_SIZE,
                sortBy,
                sortOrder,
                signal,
            }),
        getNextPageParam: getNextListPageParam,
        placeholderData: keepPreviousData,
        enabled,
    })
}

export function useBook(
    id: string,
) {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    return useQuery({
        queryKey: queryKeys.books.detail(id),
        queryFn: ({
                      signal,
                  }) =>
            booksApi.get(id, {
                signal,
            }),
        enabled: Boolean(id),
        retry: (
            failureCount,
            error,
        ) => {
            if (isBookIdentityError(error)) {
                return false
            }

            return failureCount < 3
        },
    })
}

export function useRelatedBookEditions(id: string) {
    const { apiClient } = useConnection()
    const booksApi = createBooksApi(apiClient)
    return useQuery<RelatedBookEditionList>({
        queryKey: ['books', 'related-editions', id],
        queryFn: ({ signal }) => booksApi.relatedEditions(id, { signal }),
        enabled: Boolean(id),
        retry: false,
    })
}

export function useRefreshBookSummary() {
    const { apiClient } = useConnection()
    const queryClient = useQueryClient()
    const booksApi = createBooksApi(apiClient)

    return useMutation({
        mutationFn: (id: string) => booksApi.refreshSummary(id),
        onSuccess: async (response: BookSummaryRefreshResponse, id: string) => {
            if (response.summary !== undefined) {
                queryClient.setQueryData<BookRead>(queryKeys.books.detail(id), (book) => book === undefined ? book : { ...book, summary: response.summary })
            }
            await queryClient.invalidateQueries({ queryKey: queryKeys.books.all })
        },
    })
}

/** Fetches an explicit set of copies without depending on catalog placement or pagination. */
export function useBooksByIds(
    ids: readonly string[],
) {
    const {
        apiClient,
    } = useConnection()

    const booksApi = createBooksApi(apiClient)
    const uniqueIds = [
        ...new Set(
            ids.filter((id) => id.trim() !== ''),
        ),
    ]

    return useQueries({
        queries: uniqueIds.map((id) => ({
            queryKey: queryKeys.books.detail(id),
            queryFn: ({ signal }: { signal: AbortSignal }) =>
                booksApi.get(id, { signal }),
            retry: (
                failureCount: number,
                error: unknown,
            ) => !isBookIdentityError(error) && failureCount < 3,
        })),
    })
}

export function useBookCover(
    id: string,
    options: {
        enabled?: boolean
    } = {},
) {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    return useQuery({
        queryKey:
            queryKeys.bookCovers.detail(id),
        queryFn: ({
                      signal,
                  }) =>
            booksApi.getCover(id, {
                signal,
            }),
        enabled:
            Boolean(id) &&
            (options.enabled ?? true),
        retry: false,
    })
}

export function useRecentBooks(
    options: {
        enabled?: boolean
    } = {},
) {
    return useBooks({
        skip: 0,
        take: 10,
        sortBy: 'creationDate',
        sortOrder: 'desc',
        enabled: options.enabled,
    })
}

export function useNewReleaseBooks(
    options: { enabled?: boolean } = {},
) {
    const currentYear = new Date().getFullYear()
    return useBooks({
        placementState: 'shelved',
        publicationYearMin: currentYear,
        publicationYearMax: currentYear,
        skip: 0,
        take: 5,
        sortBy: 'publicationDate',
        sortOrder: 'desc',
        enabled: options.enabled,
    })
}

export function useCurrentReadingBooks(
    options: { enabled?: boolean } = {},
) {
    return useBooks({
        status: 'reading',
        skip: 0,
        take: 2,
        enabled: options.enabled,
    })
}

export function useBookLookup(
    isbn: string,
) {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    return useQuery({
        queryKey: queryKeys.books.lookup(isbn),
        queryFn: ({
                      signal,
                  }) =>
            booksApi.lookup(isbn, {
                signal,
            }),
        enabled: Boolean(isbn),
    })
}

export function useLookupBook() {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            isbn: string,
        ) =>
            booksApi.lookup(isbn),
    })
}


export function useCreateBook() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            book: BookCreate,
        ) =>
            booksApi.create(book),

        onSuccess: (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )

            void invalidateBookCaches(
                queryClient,
                book.book_id,
            )
        },
    })
}

export function useUpdateBook() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({
            id,
            book,
        }: {
            id: string
            book: BookUpdate
        }) =>
            booksApi.update(
                id,
                book,
            ),

        onSuccess: async (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )
            await invalidateBookCaches(
                queryClient,
                book.book_id,
            )
        },
    })
}

export function useUploadBookCover() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({
                         id,
                         file,
                     }: {
            id: string
            file: File
        }) =>
            booksApi.uploadCover(
                id,
                file,
            ),

        onSuccess: async (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )

            await queryClient.invalidateQueries({
                queryKey: queryKeys.books.all,
            })

            await invalidateBookCover(
                queryClient,
                book.book_id,
            )
        },
    })
}

export function useRemoveBookCover() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            id: string,
        ) =>
            booksApi.removeCover(id),

        onSuccess: async (
            _result,
            id,
        ) => {
            await queryClient.invalidateQueries({
                queryKey: queryKeys.books.all,
            })

            await invalidateBookCover(
                queryClient,
                id,
            )
        },
    })
}

export function useBulkBookLookup() {
    const {
        apiClient,
    } = useConnection()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            request: BulkBookLookupRequest,
        ) =>
            booksApi.bulkLookup(request),
    })
}

export function useBulkBookImport() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            request: BulkBookImportRequest,
        ) =>
            booksApi.bulkImport(request),

        onSuccess: async (response) => {
            const bookIds = response.items
                .map((item) => item.book_id)
                .filter(
                    (bookId): bookId is string =>
                        typeof bookId === 'string',
                )

            await invalidateBulkBookImportCaches(
                queryClient,
                bookIds,
            )
        },
    })
}

export function useBulkMoveBooksToShelf() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            request: BulkShelfMoveRequest,
        ) =>
            booksApi.moveToShelf(request),

        onSuccess: async (response) => {
            await invalidateBulkShelfMoveCaches(
                queryClient,
                response.book_ids,
            )
        },
    })
}

export function useBulkStashBooks() {
    const { apiClient } = useConnection()
    const queryClient = useQueryClient()
    const booksApi = createBooksApi(apiClient)

    return useMutation({
        mutationFn: (request: BulkBookStashRequest) =>
            booksApi.stash(request),
        onSuccess: async (response) => {
            await invalidateBulkShelfMoveCaches(
                queryClient,
                response.book_ids,
            )
        },
        onError: async (_error, request) => {
            await invalidateBulkShelfMoveCaches(
                queryClient,
                request.book_ids,
            )
        },
    })
}

export function useBulkApplyStash() {
    const { apiClient } = useConnection()
    const queryClient = useQueryClient()
    const booksApi = createBooksApi(apiClient)

    return useMutation({
        mutationFn: (request: BulkStashApplyRequest) =>
            booksApi.applyStash(request),
        onSuccess: async (response) => {
            await invalidateBulkShelfMoveCaches(
                queryClient,
                response.book_ids,
            )
        },
        onError: async (_error, request) => {
            await invalidateBulkShelfMoveCaches(
                queryClient,
                request.book_ids,
            )
        },
    })
}

export function useDeleteBook() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: (
            id: string,
        ) =>
            booksApi.remove(id),

        onSuccess: async (
            _result,
            id,
        ) => {
            await invalidateBookCaches(
                queryClient,
                id,
            )

            await queryClient.invalidateQueries({
                queryKey:
                queryKeys.collections.all,
            })
        },
    })
}

export function useSetBookAvailability() {
    const { apiClient } = useConnection()
    const queryClient = useQueryClient()
    const booksApi = createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({ id, request }: {
            id: string
            request: SetBookAvailabilityRequest
        }) => booksApi.setAvailability(id, request),
        onSuccess: async (book) => {
            writeBookDetailCache(queryClient, book)
            await invalidateBookCaches(queryClient, book.book_id)
            await queryClient.invalidateQueries({
                queryKey: queryKeys.shelves.all,
            })
        },
        onError: async (_error, variables) => {
            await queryClient.invalidateQueries({
                queryKey: queryKeys.books.detail(variables.id),
            })
        },
    })
}

export function useSetBookFlag() {
    const { apiClient } = useConnection()
    const queryClient = useQueryClient()
    const booksApi = createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({ id, request }: {
            id: string
            request: SetBookFlagRequest
        }) => booksApi.setFlag(id, request),
        onSuccess: async (book) => {
            writeBookDetailCache(queryClient, book)
            await invalidateBookCaches(queryClient, book.book_id)
        },
        onError: async (_error, variables) => {
            await queryClient.invalidateQueries({
                queryKey: queryKeys.books.detail(variables.id),
            })
            await queryClient.invalidateQueries({
                queryKey: queryKeys.dashboard.flaggedBooks(),
            })
        },
    })
}

export function useSetBulkBookAvailability() {
    const { apiClient } = useConnection()
    const queryClient = useQueryClient()
    const booksApi = createBooksApi(apiClient)

    return useMutation({
        mutationFn: (request: BulkBookAvailabilityRequest) =>
            booksApi.setBulkAvailability(request),
        onSuccess: async (response) => {
            for (const book of response.items) {
                writeBookDetailCache(queryClient, book)
            }
            await invalidateBulkShelfMoveCaches(
                queryClient,
                response.items.map((book) => book.book_id),
            )
        },
        onError: async (_error, request) => {
            await invalidateBulkShelfMoveCaches(
                queryClient,
                request.book_ids,
            )
        },
    })
}
export function useCheckoutBook() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({
            id,
            request,
        }: {
            id: string
            request: BookCheckoutRequest
        }) =>
            booksApi.checkout(
                id,
                request,
            ),

        onSuccess: async (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )
            await invalidateBookCaches(
                queryClient,
                book.book_id,
                {
                    loans: true,
                },
            )
        },
    })
}

export function useCheckinBook() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)
    const loansApi = createLoansApi(apiClient)

    return useMutation({
        mutationFn: async ({
            id,
            request,
            feedback,
        }: {
            id: string
            request: CheckinRequest
            feedback?: {
                loanId: string
                rating: number
                review: string
            }
        }) => {
            const book = await booksApi.checkin(
                id,
                request,
            )

            if (feedback !== undefined) {
                await loansApi.putFeedback(feedback.loanId, {
                    rating: feedback.rating,
                    review: feedback.review,
                })
            }

            return book
        },

        onSuccess: async (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )

            await invalidateBookCaches(
                queryClient,
                book.book_id,
                {
                    loans: true,
                },
            )
        },
    })
}

export function useMarkBookRead() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({
            id,
            request = {},
        }: {
            id: string
            request?: MarkReadRequest
        }) =>
            booksApi.markRead(
                id,
                request,
            ),

        onSuccess: async (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )
            await invalidateBookCaches(
                queryClient,
                book.book_id,
            )
        },
    })
}

export function useMarkBookUnread() {
    const {
        apiClient,
    } = useConnection()

    const queryClient =
        useQueryClient()

    const booksApi =
        createBooksApi(apiClient)

    return useMutation({
        mutationFn: ({
            id,
            request = {},
        }: {
            id: string
            request?: MarkUnreadRequest
        }) =>
            booksApi.markUnread(
                id,
                request,
            ),

        onSuccess: async (book) => {
            writeBookDetailCache(
                queryClient,
                book,
            )
            await invalidateBookCaches(
                queryClient,
                book.book_id,
            )
        },
    })
}
