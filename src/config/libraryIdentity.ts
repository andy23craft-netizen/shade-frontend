import { TENANT_BRANDING, NEUTRAL_LIBRARY_IDENTITY, type LibraryId, type LibraryIdentity } from './tenantBranding'

export type { LibraryId, LibraryIdentity, LibraryPalette, TypographyAccent, IdentityAsset } from './tenantBranding'
export { NEUTRAL_LIBRARY_IDENTITY } from './tenantBranding'

const assets = import.meta.glob('/src/assets/*{header,hero,Header,Hero}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

function resolveAssets(identity: LibraryIdentity): LibraryIdentity {
    return {
        ...identity,
        assets: {
            header: identity.assets.header ? assets[identity.assets.header] ?? null : null,
            hero: identity.assets.hero ? assets[identity.assets.hero] ?? null : null,
        },
    }
}

const identities = Object.fromEntries(
    Object.entries(TENANT_BRANDING).map(([id, identity]) => [id, resolveAssets(identity)]),
) as Record<LibraryId, LibraryIdentity>

export function getKnownLibraryIdentity(id: LibraryId): LibraryIdentity {
    return identities[id]
}

export function getLibraryIdentity(id: LibraryId | null | undefined): LibraryIdentity {
    return id ? identities[id] : NEUTRAL_LIBRARY_IDENTITY
}
