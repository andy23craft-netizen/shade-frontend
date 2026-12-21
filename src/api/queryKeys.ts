function nonEmptyFilter(
    value: string | undefined,
): string | undefined {
    if (value === undefined) {
        return undefined
    }

    const trimmed = value.trim()

    return trimmed === ''
        ? undefined
        : trimmed
}

function normalizeCategoryIds(
    categoryIds: readonly string[] | undefined,
): string[] | undefined {
    if (categoryIds === undefined) {
        return undefined
    }

    const normalized = [
        ...new Set(
            categoryIds
                .map((id) => id.trim())
                .filter((id) => id !== ''),
        ),
    ].sort()

    return normalized.length === 0
        ? undefined
        : normalized
}

export const queryKeys = {
    books: {
        all: ['books'] as const,

        infiniteList: (
            options: {
                bookId?: string
                isbn?: string
                author?: string
                title?: string
                categoryIds?: readonly string[]
                shelfName?: string
                shelfId?: string
                placementState?: string
                format?: string
                isRead?: boolean
                profileId?: string
                status?: string
                publicationYearMin?: number
                publicationYearMax?: number
                sortBy?: string
                sortOrder?: string
                take: number
            },
        ) => {
            const isbn = nonEmptyFilter(
                options.isbn,
            )
            const author = nonEmptyFilter(
                options.author,
            )
            const title = nonEmptyFilter(
                options.title,
            )
            const categoryIds =
                normalizeCategoryIds(
                    options.categoryIds,
                )
            const shelfName = nonEmptyFilter(
                options.shelfName,
            )
            const key: {
                bookId?: string
                isbn?: string
                author?: string
                title?: string
                categoryIds?: string[]
                shelfName?: string
                shelfId?: string
                placementState?: string
                format?: string
                isRead?: boolean
                profileId?: string
                status?: string
                publicationYearMin?: number
                publicationYearMax?: number
                sortBy?: string
                sortOrder?: string
                take: number
                infinite: true
            } = {
                take: options.take,
                infinite: true,
            }

            if (options.bookId !== undefined) {
                key.bookId = options.bookId
            }

            if (isbn !== undefined) {
                key.isbn = isbn
            }

            if (author !== undefined) {
                key.author = author
            }

            if (title !== undefined) {
                key.title = title
            }

            if (categoryIds !== undefined) {
                key.categoryIds = categoryIds
            }

            if (shelfName !== undefined) {
                key.shelfName = shelfName
            }
            if (options.shelfId !== undefined) key.shelfId = options.shelfId

            if (options.placementState !== undefined) {
                key.placementState =
                    options.placementState
            }
            if (options.format !== undefined) key.format = options.format

            if (options.isRead !== undefined) {
                key.isRead = options.isRead
            }
            if (options.profileId !== undefined) key.profileId = options.profileId

            if (options.status !== undefined) {
                key.status = options.status
            }

            if (options.publicationYearMin !== undefined) key.publicationYearMin = options.publicationYearMin
            if (options.publicationYearMax !== undefined) key.publicationYearMax = options.publicationYearMax

            if (options.sortBy !== undefined) {
                key.sortBy = options.sortBy
            }

            if (options.sortOrder !== undefined) {
                key.sortOrder = options.sortOrder
            }

            return [
                'books',
                key,
            ] as const
        },

        list: (
            options: {
                bookId?: string
                isbn?: string
                author?: string
                title?: string
                categoryIds?: readonly string[]
                shelfName?: string
                shelfId?: string
                placementState?: string
                format?: string
                isRead?: boolean
                profileId?: string
                status?: string
                publicationYearMin?: number
                publicationYearMax?: number
                skip?: number
                take?: number
                sortBy?: string
                sortOrder?: string
            } = {},
        ) => {
            const isbn = nonEmptyFilter(
                options.isbn,
            )
            const author = nonEmptyFilter(
                options.author,
            )
            const title = nonEmptyFilter(
                options.title,
            )
            const categoryIds =
                normalizeCategoryIds(
                    options.categoryIds,
                )
            const shelfName = nonEmptyFilter(
                options.shelfName,
            )

            const key: {
                bookId?: string
                isbn?: string
                author?: string
                title?: string
                categoryIds?: string[]
                shelfName?: string
                shelfId?: string
                placementState?: string
                format?: string
                isRead?: boolean
                profileId?: string
                status?: string
                publicationYearMin?: number
                publicationYearMax?: number
                skip?: number
                take?: number
                sortBy?: string
                sortOrder?: string
            } = {
            }

            if (options.bookId !== undefined) {
                key.bookId = options.bookId
            }

            if (isbn !== undefined) {
                key.isbn = isbn
            }

            if (author !== undefined) {
                key.author = author
            }

            if (title !== undefined) {
                key.title = title
            }

            if (categoryIds !== undefined) {
                key.categoryIds = categoryIds
            }

            if (shelfName !== undefined) {
                key.shelfName = shelfName
            }
            if (options.shelfId !== undefined) key.shelfId = options.shelfId

            if (options.placementState !== undefined) {
                key.placementState =
                    options.placementState
            }
            if (options.format !== undefined) key.format = options.format

            if (options.isRead !== undefined) {
                key.isRead = options.isRead
            }
            if (options.profileId !== undefined) key.profileId = options.profileId

            if (options.status !== undefined) {
                key.status = options.status
            }

            if (options.publicationYearMin !== undefined) key.publicationYearMin = options.publicationYearMin
            if (options.publicationYearMax !== undefined) key.publicationYearMax = options.publicationYearMax

            if (options.skip !== undefined) {
                key.skip = options.skip
            }

            if (options.take !== undefined) {
                key.take = options.take
            }

            if (options.sortBy !== undefined) {
                key.sortBy = options.sortBy
            }

            if (options.sortOrder !== undefined) {
                key.sortOrder = options.sortOrder
            }

            return [
                'books',
                key,
            ] as const
        },

        detail: (id: string) =>
            ['books', id] as const,

        lookup: (isbn: string) =>
            [
                'books',
                'lookup',
                isbn,
            ] as const,
    },

    bookCovers: {
        all: ['book-covers'] as const,

        detail: (id: string) =>
            [
                'book-covers',
                id,
            ] as const,
    },

    albums: {
        all: ['albums'] as const,
        list: (options: Record<string, unknown> = {}) => ['albums', options] as const,
        detail: (id: string) => ['albums', id] as const,
        lookup: (value: string, kind: 'barcode' | 'discogs') =>
            ['albums', 'lookup', kind, value] as const,
    },
    albumArtwork: {
        all: ['album-artwork'] as const,
        detail: (id: string) => ['album-artwork', id] as const,
    },
    artists: {
        all: ['artists'] as const,
        list: (inUse = false) => ['artists', { list: true, ...(inUse ? { inUse: true } : {}) }] as const,
    },
    genres: {
        all: ['genres'] as const,
        list: (inUse = false) => ['genres', { list: true, ...(inUse ? { inUse: true } : {}) }] as const,
    },

    loans: {
        all: ['loans'] as const,

        list: (
            bookId?: string,
            filters: {
                albumId?: string
                mediaType?: 'book' | 'album'
            } = {},
        ) =>
            bookId !== undefined || filters.albumId !== undefined || filters.mediaType !== undefined
                ? ['loans', {
                    ...(bookId !== undefined ? { bookId } : {}),
                    ...(filters.albumId !== undefined ? { albumId: filters.albumId } : {}),
                    ...(filters.mediaType !== undefined ? { mediaType: filters.mediaType } : {}),
                }] as const
                : ['loans'] as const,

        infiniteList: (
            options: {
                bookId?: string
                albumId?: string
                mediaType?: 'book' | 'album'
                take: number
            },
        ) => {
            const key: {
                bookId?: string
                albumId?: string
                mediaType?: 'book' | 'album'
                take: number
                infinite: true
            } = {
                take: options.take,
                infinite: true,
            }

            if (
                options.bookId !== undefined
            ) {
                key.bookId = options.bookId
            }

            if (options.albumId !== undefined) key.albumId = options.albumId
            if (options.mediaType !== undefined) key.mediaType = options.mediaType

            return [
                'loans',
                key,
            ] as const
        },

        detail: (id: string) =>
            ['loans', id] as const,

        borrowerReviews: (
            itemId: string,
            mediaType: 'book' | 'album' = 'book',
            options: { take: number } = { take: 20 },
        ) => ['loans', 'borrower-reviews', mediaType, itemId, options] as const,
    },

    dashboard: {
        all: ['dashboard'] as const,

        breakdowns: () =>
            [
                'dashboard',
                'breakdowns',
            ] as const,

        incompleteMetadata: () =>
            [
                'dashboard',
                'incomplete-metadata',
            ] as const,

        flaggedBooks: (
            options: { skip?: number; take?: number } = {},
        ) => {
            const key: { skip?: number; take?: number } = {}

            if (
                options.skip !== undefined &&
                options.take !== undefined
            ) {
                key.skip = options.skip
                key.take = options.take
            }

            return ['dashboard', 'flagged-books', key] as const
        },

        incompleteMetadataBooks: (
            options: {
                field?: string
                skip?: number
                take?: number
            } = {},
        ) => {
            const field = nonEmptyFilter(
                options.field,
            )

            const key: {
                field?: string
                skip?: number
                take?: number
            } = {}

            if (field !== undefined) {
                key.field = field
            }

            if (
                options.skip !== undefined &&
                options.take !== undefined
            ) {
                key.skip = options.skip
                key.take = options.take
            }

            return [
                'dashboard',
                'incomplete-metadata',
                'books',
                key,
            ] as const
        },
    },

    version: {
        all: ['version'] as const,
    },

    shelves: {
        all: ['shelves'] as const,
        detail: (id: string) => ['shelves', 'detail', id] as const,

        list: () =>
            [
                'shelves',
                {
                    list: true,
                },
            ] as const,
    },

    library: {
        all: (host: string) => ['library', host] as const,
        setup: (host: string) => ['library', host, 'setup'] as const,
        settings: (host: string) => ['library', host, 'settings'] as const,
        siteReadOnly: (host: string) => ['library', host, 'site-read-only'] as const,
    },

    householdProfiles: {
        all: (host: string) => ['household-profiles', host] as const,
        list: (host: string) => ['household-profiles', host, 'list'] as const,
    },

    quotes: {
        all: ['quotes'] as const,
        list: () => ['quotes', { list: true }] as const,
    },

    categories: {
        all: ['categories'] as const,

        list: (
            options: {
                inUse?: boolean
            } = {},
        ) =>
            [
                'categories',
                {
                    list: true,
                    ...(options.inUse === true
                        ? { inUse: true }
                        : {}),
                },
            ] as const,

        detail: (categoryId: string) =>
            [
                'categories',
                categoryId,
            ] as const,
    },

    authors: {
        all: ['authors'] as const,

        list: (
            options: {
                inUse?: boolean
            } = {},
        ) =>
            [
                'authors',
                {
                    list: true,
                    ...(options.inUse === true
                        ? { inUse: true }
                        : {}),
                },
            ] as const,

        detail: (authorId: string) =>
            [
                'authors',
                authorId,
            ] as const,
    },

    wishlists: {
        all: ['wishlists'] as const,

        list: () =>
            [
                'wishlists',
                {
                    list: true,
                },
            ] as const,

        books: (wishlistId: string) =>
            [
                'wishlists',
                wishlistId,
                'books',
            ] as const,
        items: (wishlistId: string) => ['wishlists', wishlistId, 'items'] as const,
    },

    collections: {
        all: ['collections'] as const,

        list: () =>
            [
                'collections',
                {
                    list: true,
                },
            ] as const,

        books: (collectionId: string) =>
            [
                'collections',
                collectionId,
                'books',
            ] as const,

        albums: (collectionId: string) =>
            ['collections', collectionId, 'albums'] as const,
    },
} as const
