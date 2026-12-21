import {
    useId,
    useMemo,
    useState,
    useRef,
} from 'react'

import {
    Alert,
    Button,
    ConfirmationDialog,
} from '../../../components'
import type {
    BulkShelfMoveResponse,
} from '../../../api/apiTypes'
import {
    useBulkMoveBooksToShelf,
} from '../../../api/booksQueries'
import {
    useShelves,
} from '../../../api/shelvesQueries'
import {
    filterAssignableShelves,
    formatShelfCommonNameForDisplay,
    shelfCommonNameById,
} from '../../shelves/shelfDisplay'
import { useBlockedSubmissionIds, useDurableSubmission } from '../../mutationRecovery/useDurableSubmission'
import { AppLink } from '../../../components'

export interface BulkMoveToShelfControlProps {
    selectedBookIds: readonly string[]
    onSuccess: (response: BulkShelfMoveResponse) => void
    destinationShelfId?: string
}

function errorMessage(error: unknown): string {
    if (error instanceof Error) {
        return error.message
    }

    return 'The selected books could not be moved.'
}

export function BulkMoveToShelfControl({
                                           selectedBookIds,
                                           onSuccess,
                                           destinationShelfId,
                                       }: BulkMoveToShelfControlProps) {
    const shelfSelectId = useId()

    const [
        selectedShelfId,
        setSelectedShelfId,
    ] = useState(destinationShelfId ?? '')
    const inFlight = useRef(false)
    const submit = useDurableSubmission()
    const { ids: blocked, available } = useBlockedSubmissionIds('book-move', 'move')

    const [
        confirmationOpen,
        setConfirmationOpen,
    ] = useState(false)

    const [
        error,
        setError,
    ] = useState<string | null>(null)

    const [
        successMessage,
        setSuccessMessage,
    ] = useState<string | null>(null)

    const shelvesQuery = useShelves({
        enabled: selectedBookIds.length > 0,
    })

    const moveMutation =
        useBulkMoveBooksToShelf()

    const assignableShelves = useMemo(
        () =>
            filterAssignableShelves(
                shelvesQuery.data ?? [],
            ),
        [shelvesQuery.data],
    )

    const selectedShelfName =
        shelfCommonNameById(
            assignableShelves,
            selectedShelfId,
        )

    const selectedShelfDisplayName =
        selectedShelfName === undefined
            ? undefined
            : formatShelfCommonNameForDisplay(
                selectedShelfName,
            )

    const selectedCount =
        selectedBookIds.length

    const canPrepareMove =
        selectedCount > 0 &&
        selectedShelfName !== undefined &&
        available && !selectedBookIds.some(id => blocked.has(id)) &&
        !moveMutation.isPending

    function handleOpenConfirmation() {
        if (!canPrepareMove) {
            return
        }

        setError(null)
        setSuccessMessage(null)
        setConfirmationOpen(true)
    }

    function handleCancelConfirmation() {
        if (moveMutation.isPending) {
            return
        }

        setConfirmationOpen(false)
        setError(null)
    }

    async function handleConfirmMove() {
        if (
            selectedShelfName === undefined ||
            selectedBookIds.length === 0 ||
            !canPrepareMove || inFlight.current
        ) {
            return
        }

        setError(null)

        inFlight.current = true
        try {
            const request = { book_ids: [...new Set(selectedBookIds)], shelf_id: selectedShelfId }
            const { response, submission } = await submit('book-move', selectedShelfId,
                { kind: 'move', request }, () => moveMutation.mutateAsync(request))
            if (!submission.outcomes.every(item => item.state === 'success')) {
                setError('Some move outcomes are unknown. Review submission evidence before continuing.')
                return
            }
                    const destination =
                        formatShelfCommonNameForDisplay(
                            response.shelf_name,
                        )

                    setConfirmationOpen(false)
                    setSelectedShelfId('')
                    setError(null)

                    setSuccessMessage(
                        `${response.moved_count} ${
                            response.moved_count === 1
                                ? 'book'
                                : 'books'
                        } moved to ${destination}.`,
                    )

                    onSuccess(response)
        } catch (cause) {
            setError(errorMessage(cause))
        } finally {
            inFlight.current = false
        }
    }

    if (selectedCount === 0) {
        return (
            <div className="books-bulk-move">
                {successMessage ? (
                    <Alert
                        variant="success"
                        title="Books moved"
                    >
                        {successMessage}
                    </Alert>
                ) : null}

                <Button
                    type="button"
                    variant="secondary"
                    disabled
                >
                    Move to Shelf
                </Button>
            </div>
        )
    }

    if (shelvesQuery.isPending) {
        return (
            <div
                className="books-bulk-move"
                role="status"
            >
                Loading shelves…
            </div>
        )
    }

    if (shelvesQuery.isError) {
        return (
            <div className="books-bulk-move">
                <Alert
                    variant="error"
                    title="Unable to load shelves"
                >
                    {errorMessage(
                        shelvesQuery.error,
                    )}
                </Alert>

                <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                        void shelvesQuery.refetch()
                    }}
                >
                    Retry shelves
                </Button>
            </div>
        )
    }

    return (
        <div className="books-bulk-move">
            {successMessage ? (
                <Alert
                    variant="success"
                    title="Books moved"
                >
                    {successMessage}
                </Alert>
            ) : null}

            <div className="books-bulk-move__field">
                <label htmlFor={shelfSelectId}>
                    Destination shelf
                </label>

                <select
                    id={shelfSelectId}
                    value={selectedShelfId}
                    disabled={moveMutation.isPending}
                    onChange={(event) => {
                        setSelectedShelfId(
                            event.target.value,
                        )
                        setError(null)
                        setSuccessMessage(null)
                    }}
                >
                    <option value="">
                        Select a shelf
                    </option>

                    {assignableShelves.map(
                        (shelf) => (
                            <option
                                key={shelf.shelf_id}
                                value={shelf.shelf_id}
                            >
                                {formatShelfCommonNameForDisplay(
                                    shelf.common_name,
                                )}
                            </option>
                        ),
                    )}
                </select>
            </div>

            <Button
                type="button"
                variant="primary"
                mutating
                disabled={!canPrepareMove}
                onClick={
                    handleOpenConfirmation
                }
            >
                Move to Shelf
            </Button>

            <ConfirmationDialog
                open={confirmationOpen}
                title="Confirm shelf move"
                confirmLabel={
                    moveMutation.isPending
                        ? 'Moving…'
                        : 'Move books'
                }
                confirmVariant="primary"
                mutating
                confirmDisabled={
                    moveMutation.isPending
                }
                cancelDisabled={
                    moveMutation.isPending
                }
                onConfirm={() => void handleConfirmMove()}
                onCancel={
                    handleCancelConfirmation
                }
            >
                <p>
                    Move {selectedCount}{' '}
                    {selectedCount === 1
                        ? 'book'
                        : 'books'}{' '}
                    to{' '}
                    <strong>
                        {selectedShelfDisplayName ??
                            'the selected shelf'}
                    </strong>
                    ?
                </p>

                {error ? (
                    <Alert
                        variant="error"
                        title="Unable to move books"
                    >
                        {error}
                    </Alert>
                ) : null}
                {selectedBookIds.some(id => blocked.has(id)) ? <p>
                    A previous move has an unknown outcome. <AppLink to="/mutation-recovery">Review submission evidence</AppLink>
                </p> : null}
            </ConfirmationDialog>
        </div>
    )
}
