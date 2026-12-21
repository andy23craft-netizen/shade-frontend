/* apiClient.ts */

import {
    ApiError,
    mapValidationFieldErrors,
} from './apiErrors'

export interface ApiClientOptions {
    apiBaseUrl: string
    getToken?: () => string | null
    /** Receives the Bearer token that the rejected request actually used. */
    onUnauthorized?: (rejectedToken: string | null) => void
    onSiteReadOnly?: () => void
    onRequestFailure?: (
        error: ApiError,
    ) => void
    timeoutMs?: number
}

export interface ApiJsonRequestOptions
    extends Omit<ApiRequestOptions, 'body'> {
    body?: unknown
}

export interface ApiRequestOptions
    extends RequestInit {
    authenticated?: boolean
    /** Keep the current session when an optional capability probe is denied. */
    preserveAuthOnUnauthorized?: boolean
}

async function parseErrorResponse(
    response: Response,
): Promise<{
    detail?: string
    fieldErrors?: readonly {
        field: string
        message: string
    }[]
}> {
    const contentType =
        response.headers.get('Content-Type') ?? ''

    if (!contentType.includes('application/json')) {
        return {}
    }

    try {
        const payload: unknown = await response.json()

        if (
            typeof payload !== 'object' ||
            payload === null
        ) {
            return {}
        }

        const detail = (
            payload as {
                detail?: unknown
            }
        ).detail

        if (typeof detail === 'string') {
            return {
                detail,
            }
        }

        return {
            fieldErrors: mapValidationFieldErrors(
                detail,
            ),
        }
    } catch {
        return {}
    }
}

export function createApiClient({
                                    apiBaseUrl,
                                    getToken,
                                    onUnauthorized,
                                    onSiteReadOnly,
                                    onRequestFailure,
                                    timeoutMs = 10000,
                                }: ApiClientOptions) {
    function throwRequestFailure(
        error: ApiError,
    ): never {
        if (error.kind !== 'cancelled') {
            try {
                onRequestFailure?.(error)
            } catch {
                // Failure reporting must never replace or mask
                // the original API error.
            }
        }

        throw error
    }
    async function request(
        path: string,
        options: ApiRequestOptions = {},
    ): Promise<Response> {
        const {
            authenticated: authenticatedOption,
            preserveAuthOnUnauthorized,
            headers: requestHeaders,
            signal: callerSignal,
            credentials: requestedCredentials,
            ...fetchOptions
        } = options

        // In viewer mode there is intentionally no credential. Treat those
        // requests as public so a denied admin-only request cannot trigger the
        // global sign-out/cache purge that would erase successful catalog data.
        const authenticated = authenticatedOption ??
            (getToken?.() ?? null) !== null

        const headers = new Headers(requestHeaders)

        const requestToken = authenticated
            ? getToken?.() ?? null
            : null

        if (requestToken) {
            headers.set(
                'Authorization',
                `Bearer ${requestToken}`,
            )
        }

        let response: Response

        const timeoutController =
            new AbortController()

        const timeoutId = setTimeout(() => {
            timeoutController.abort()
        }, timeoutMs)

        const combinedSignal =
            AbortSignal.any([
                timeoutController.signal,
                callerSignal,
            ].filter(
                (
                    signal,
                ): signal is AbortSignal =>
                    signal !== undefined,
            ))

        try {
            response = await fetch(
                `${apiBaseUrl}${path}`,
                {
                    ...fetchOptions,
                    // The API uses Bearer authentication and explicitly does
                    // not allow credentialed CORS requests. Authorization is
                    // sent above; browser cookies must not accompany it.
                    credentials: requestedCredentials ?? 'omit',
                    headers,
                    signal: combinedSignal,
                },
            )
        } catch (error) {
            if (
                error instanceof DOMException &&
                error.name === 'AbortError'
            ) {
                if (callerSignal?.aborted) {
                    throwRequestFailure(
                        new ApiError({
                            kind: 'cancelled',
                            message:
                                'Shade API request was cancelled.',
                        }),
                    )
                }

                throwRequestFailure(
                    new ApiError({
                        kind: 'timeout',
                        message:
                            'Shade API request timed out.',
                    }),
                )
            }

            throwRequestFailure(
                new ApiError({
                    kind: 'unreachable',
                    message:
                        'Unable to reach the Shade API.',
                }),
            )
        } finally {
            clearTimeout(timeoutId)
        }

        if (
            (response.status === 401 || response.status === 403) &&
            authenticated &&
            !preserveAuthOnUnauthorized
        ) {
            const errorResponse = await parseErrorResponse(response)
            onUnauthorized?.(requestToken)

            throwRequestFailure(
                new ApiError({
                    kind: 'unauthorized',
                    status: response.status,
                    message:
                        'API access was rejected.',
                    detail: errorResponse.detail,
                }),
            )
        }

            if (!response.ok) {
                const errorResponse =
                    await parseErrorResponse(response)

                if (response.status === 530) {
                    try {
                        onSiteReadOnly?.()
                    } catch {
                        // Read-only re-skin must never mask the original error.
                    }

                    throwRequestFailure(
                        new ApiError({
                            kind: 'site_read_only',
                            status: 530,
                            message:
                                errorResponse.detail ??
                                'Site is in read-only mode.',
                            detail:
                                errorResponse.detail,
                        }),
                    )
                }

                const kind =
                    response.status === 422
                        ? 'validation'
                        : response.status >= 500
                            ? 'server'
                            : 'http'

                throwRequestFailure(
                    new ApiError({
                        kind,
                        status: response.status,
                        message:
                            errorResponse.detail ??
                            `Shade API request failed with status ${response.status}.`,
                        detail:
                        errorResponse.detail,
                        fieldErrors:
                        errorResponse.fieldErrors,
                    }),
                )
            }

        return response
    }

    async function requestJson<T>(
        path: string,
        options: ApiJsonRequestOptions = {},
    ): Promise<T> {
        const {
            body,
            headers: requestHeaders,
            ...requestOptions
        } = options

        const headers = new Headers(requestHeaders)

        if (body !== undefined) {
            headers.set(
                'Content-Type',
                'application/json',
            )
        }

        const response = await request(path, {
            ...requestOptions,
            headers,
            body: body === undefined
                ? undefined
                : JSON.stringify(body),
        })

        if (response.status === 204) {
            return undefined as T
        }

        let data: unknown

        try {
            data = await response.json()
        } catch {
            throwRequestFailure(
                new ApiError({
                    kind: 'invalid_response',
                    status: response.status,
                    message:
                        'Shade API returned an invalid JSON response.',
                }),
            )
        }

        return data as T
    }

    async function get(
        path: string,
        options: Omit<
            ApiRequestOptions,
            'method'
        > = {},
    ): Promise<Response> {
        return request(path, {
            ...options,
            method: 'GET',
        })
    }

    async function getJson<T>(
        path: string,
        options: Omit<
            ApiRequestOptions,
            'method'
        > = {},
    ): Promise<T> {
        return requestJson<T>(path, {
            ...options,
            method: 'GET',
        })
    }

    return {
        request,
        requestJson,
        get,
        getJson,
    }
}
