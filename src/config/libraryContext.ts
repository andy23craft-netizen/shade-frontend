import { TENANT_BRANDING } from './tenantBranding'
export const DEFAULT_LOCAL_LIBRARY_HOST = 'andy.localhost'

import {
    getLibraryIdentity,
    type LibraryId,
} from './libraryIdentity'

export type { LibraryId } from './libraryIdentity'

export interface LibraryContext {
    id: LibraryId
    name: string
    wordmark: string
}

const LIBRARIES = Object.fromEntries(
    Object.entries(TENANT_BRANDING).map(([id, identity]) => [
        id, { id: id as LibraryId, name: identity.libraryName, wordmark: identity.wordmark },
    ]),
) as Record<LibraryId, LibraryContext>

export function resolveLibraryContext(
    hostname: string,
): LibraryContext | null {
    const normalizedHostname = hostname
        .trim()
        .toLowerCase()
        .replace(/\.$/u, '')

    for (const [id, identity] of Object.entries(TENANT_BRANDING)) {
        if (identity.aliases.includes(normalizedHostname) ||
            identity.hosts.includes(normalizedHostname) ||
            identity.hosts.includes(normalizedHostname.split('.')[0] ?? '')) {
            return LIBRARIES[id as LibraryId]
        }
    }
    return null
}

export function applyLibraryTheme(
    context: LibraryContext | null,
    root: HTMLElement = document.documentElement,
): void {
    const identity = getLibraryIdentity(context?.id)
    root.dataset.library = identity.palette
    root.dataset.typographyAccent = identity.typographyAccent
}

export function formatLibraryDocumentTitle(
    pageTitle: string,
    context: LibraryContext | null,
): string {
    const libraryName = getLibraryIdentity(context?.id).libraryName

    return `${pageTitle} — ${libraryName} — Shade`
}

export function applyLibraryDocumentMetadata(
    context: LibraryContext | null,
    pageTitle: string,
    target: Document = document,
): void {
    const libraryName = getLibraryIdentity(context?.id).libraryName

    target.title = formatLibraryDocumentTitle(pageTitle, context)

    for (const [attribute, name] of [
        ['property', 'og:title'],
        ['name', 'twitter:title'],
    ] as const) {
        let element = target.head.querySelector<HTMLMetaElement>(
            `meta[${attribute}="${name}"]`,
        )

        if (!element) {
            element = target.createElement('meta')
            element.setAttribute(attribute, name)
            target.head.append(element)
        }

        element.content = libraryName
    }
}

/** Applies a tenant's matching mark without replacing the unknown-host fallback. */
export function applyLibraryFavicon(
    hostname: string,
    target: Document = document,
): void {
    const context = resolveLibraryContext(hostname)
    if (!context) return

    const icon = target.head.querySelector<HTMLLinkElement>('link[rel~="icon"]')
    if (icon) icon.href = TENANT_BRANDING[context.id].favicon
}

export function getLibraryDisplayName(
    context: LibraryContext | null,
): string {
    return getLibraryIdentity(context?.id).wordmark
}

export function getLibraryCoverMark(
    context: LibraryContext | null,
): string {
    return context ? TENANT_BRANDING[context.id].coverMark : 'SL'
}
