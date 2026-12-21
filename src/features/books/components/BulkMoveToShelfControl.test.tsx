import {
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react'
import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest'

import type {
    BulkShelfMoveResponse,
    ShelfRead,
} from '../../../api/apiTypes'
import {
    useBulkMoveBooksToShelf,
} from '../../../api/booksQueries'
import {
    useShelves,
} from '../../../api/shelvesQueries'
import {
    BulkMoveToShelfControl,
} from './BulkMoveToShelfControl'

vi.mock('../../mutationRecovery/useDurableSubmission', () => ({
    useBlockedSubmissionIds: () => ({ ids: new Set(), available: true }),
    useDurableSubmission: () => async (_scope: string, _id: string, _payload: unknown, send: () => Promise<BulkShelfMoveResponse>) => {
        const response = await send()
        return { response, submission: { outcomes: response.book_ids.map(id => ({ id, state: 'success' })) } }
    },
}))

vi.mock('../../../api/booksQueries', () => ({
    useBulkMoveBooksToShelf: vi.fn(),
}))

vi.mock('../../../api/shelvesQueries', () => ({
    useShelves: vi.fn(),
}))

const mockUseBulkMoveBooksToShelf =
    vi.mocked(useBulkMoveBooksToShelf)

const mockUseShelves =
    vi.mocked(useShelves)

const shelves: ShelfRead[] = [
    {
        is_system: false,
        is_physical_location: false,
        shelf_id: 'shelf-a1',
        common_name: 'a1',
        location: null,
        description: null,
        created_date: '2026-08-01T00:00:00Z',
        updated_date: '2026-08-01T00:00:00Z',
    },
    {
        is_system: false,
        is_physical_location: false,
        shelf_id: 'shelf-unknown',
        common_name: 'unknown',
        location: null,
        description: null,
        created_date: '2026-08-01T00:00:00Z',
        updated_date: '2026-08-01T00:00:00Z',
    },
    {
        is_system: false,
        is_physical_location: false,
        shelf_id: 'shelf-removed',
        common_name: 'removed',
        location: null,
        description: null,
        created_date: '2026-08-01T00:00:00Z',
        updated_date: '2026-08-01T00:00:00Z',
    },
]

function mockShelvesSuccess() {
    mockUseShelves.mockReturnValue({
        data: shelves,
        isPending: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
    } as unknown as ReturnType<typeof useShelves>)
}

function mockMoveMutation({
                              mutate = vi.fn(),
                              isPending = false,
                          }: {
    mutate?: ReturnType<typeof vi.fn>
    isPending?: boolean
} = {}) {
    mockUseBulkMoveBooksToShelf.mockReturnValue({
        mutateAsync: mutate,
        isPending,
    } as unknown as ReturnType<
        typeof useBulkMoveBooksToShelf
    >)

    return mutate
}

function renderControl({
                           selectedBookIds = [
                               'book-1',
                               'book-2',
                           ],
                           onSuccess = vi.fn(),
                       }: {
    selectedBookIds?: readonly string[]
    onSuccess?: (response: BulkShelfMoveResponse) => void
} = {}) {
    render(
        <BulkMoveToShelfControl
            selectedBookIds={selectedBookIds}
            onSuccess={onSuccess}
        />,
    )

    return {
        onSuccess,
    }
}

function chooseA1() {
    fireEvent.change(
        screen.getByLabelText(
            'Destination shelf',
        ),
        {
            target: {
                value: 'shelf-a1',
            },
        },
    )
}

function openConfirmation() {
    fireEvent.click(
        screen.getByRole('button', {
            name: 'Move to Shelf',
        }),
    )
}

function confirmMove() {
    fireEvent.click(
        screen.getByRole('button', {
            name: 'Move books',
        }),
    )
}

describe('BulkMoveToShelfControl', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockShelvesSuccess()
        mockMoveMutation()
    })

    it('disables moving when no books are selected', () => {
        renderControl({
            selectedBookIds: [],
        })

        expect(
            screen.getByRole('button', {
                name: 'Move to Shelf',
            }),
        ).toBeDisabled()

        expect(mockUseShelves).toHaveBeenCalledWith({
            enabled: false,
        })
    })

    it('loads assignable destinations from the shelf catalog', () => {
        renderControl()

        const select =
            screen.getByLabelText(
                'Destination shelf',
            )

        expect(
            screen.getByRole('option', {
                name: 'A1',
            }),
        ).toBeInTheDocument()

        expect(
            screen.getByRole('option', {
                name: 'Unknown',
            }),
        ).toBeInTheDocument()

        expect(
            screen.queryByRole('option', {
                name: 'Removed',
            }),
        ).not.toBeInTheDocument()

        expect(select).toHaveValue('')
    })

    it('requires an explicit destination before moving', () => {
        renderControl()

        expect(
            screen.getByRole('button', {
                name: 'Move to Shelf',
            }),
        ).toBeDisabled()

        chooseA1()

        expect(
            screen.getByRole('button', {
                name: 'Move to Shelf',
            }),
        ).toBeEnabled()
    })

    it('confirms the selected count and destination', () => {
        renderControl({
            selectedBookIds: [
                'book-1',
                'book-2',
                'book-3',
            ],
        })

        chooseA1()
        openConfirmation()

        const dialog =
            screen.getByRole('dialog', {
                name: 'Confirm shelf move',
            })

        expect(dialog).toHaveTextContent(
            'Move 3 books to A1?',
        )
    })

    it('submits every selected book in one bulk mutation', async () => {
        const mutate = vi.fn().mockResolvedValue({ shelf_id: 'shelf-a1', shelf_name: 'a1',
            moved_count: 3, book_ids: ['book-1', 'book-2', 'book-3'] })
        mockMoveMutation({ mutate })
        renderControl({ selectedBookIds: ['book-1', 'book-2', 'book-3'] })
        chooseA1()
        openConfirmation()
        confirmMove()
        await waitFor(() => expect(mutate).toHaveBeenCalledWith({
            book_ids: ['book-1', 'book-2', 'book-3'], shelf_id: 'shelf-a1',
        }))
    })

    it('disables dialog actions while the mutation is pending', () => {
        mockMoveMutation({
            isPending: false,
        })

        const { rerender } = render(
            <BulkMoveToShelfControl
                selectedBookIds={[
                    'book-1',
                    'book-2',
                ]}
                onSuccess={() => {}}
            />,
        )

        chooseA1()
        openConfirmation()

        mockMoveMutation({
            isPending: true,
        })

        rerender(
            <BulkMoveToShelfControl
                selectedBookIds={[
                    'book-1',
                    'book-2',
                ]}
                onSuccess={() => {}}
            />,
        )

        expect(
            screen.getByRole('button', {
                name: 'Moving…',
            }),
        ).toBeDisabled()

        expect(
            screen.getByRole('button', {
                name: 'Cancel',
            }),
        ).toBeDisabled()
    })

    it('reports success and clears completed selection through onSuccess', async () => {
        const response: BulkShelfMoveResponse = {
            shelf_id: 'shelf-a1', book_ids: ['book-1', 'book-2'], moved_count: 2, shelf_name: 'a1',
        }
        mockMoveMutation({ mutate: vi.fn().mockResolvedValue(response) })
        const onSuccess = vi.fn()
        renderControl({ onSuccess })
        chooseA1()
        openConfirmation()
        confirmMove()
        await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(response))
        expect(screen.getByRole('status')).toHaveTextContent('2 books moved to A1.')
    })

    it('keeps the destination and selection recoverable after an atomic failure', async () => {
        const mutate = vi.fn().mockRejectedValue(new Error('Book not found'))

        mockMoveMutation({
            mutate,
        })

        const onSuccess = vi.fn()

        renderControl({
            selectedBookIds: [
                'book-1',
                'book-2',
            ],
            onSuccess,
        })

        chooseA1()
        openConfirmation()
        confirmMove()

        expect(onSuccess).not.toHaveBeenCalled()

        expect(
            await screen.findByRole('alert'),
        ).toHaveTextContent(
            'Book not found',
        )

        expect(
            screen.getByLabelText(
                'Destination shelf',
            ),
        ).toHaveValue('shelf-a1')

        expect(
            screen.getByRole('dialog', {
                name: 'Confirm shelf move',
            }),
        ).toBeInTheDocument()
    })
})
