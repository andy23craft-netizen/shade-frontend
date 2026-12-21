export type LibraryPalette =
    | 'shade'
    | 'dalmo'
    | 'jamie'
    | 'neutral'

export type TypographyAccent =
    | 'literary'
    | 'clean'
    | 'warm'
    | 'neutral'

export type IdentityAsset = string

export interface LibraryIdentity {
    id: string
    coverMark: string
    shortName: string
    themeColor: string
    backgroundColor: string
    favicon: string
    hosts: readonly string[]
    aliases: readonly string[]
    libraryName: string
    wordmark: string
    tagline: string | null
    palette: LibraryPalette
    typographyAccent: TypographyAccent
    assets: Readonly<{
        header: IdentityAsset | null
        hero: IdentityAsset | null
    }>
    motifs: readonly string[]
    personalityCopy: Readonly<{
        homeQuote: boolean
        emptyCatalog: string | null
    }>
    seasonalVariants: readonly never[]
}

// Identity values are code-owned primitives and imported assets. They are never
// interpreted as HTML, CSS, or paths supplied by a host or API response.
const branding = {
    andy: {
        id: 'andy',
        coverMark: 'SL',
        shortName: 'Shade',
        themeColor: '#0f2a26',
        backgroundColor: '#0f2a26',
        favicon: '/favicon-shade.png',
        hosts: ['andy'],
        aliases: ['localhost', '127.0.0.1', 'shade.library.spir.es'],
        libraryName: "Andy's Library",
        wordmark: 'Shade Library',
        tagline: 'My home library, made easier to explore.',
        palette: 'shade',
        typographyAccent: 'literary',
        assets: { header: '/src/assets/Shade_Library_Header.webp', hero: '/src/assets/Shade_Library_Hero.webp' },
        motifs: ['paper', 'wood', 'brass'],
        personalityCopy: {
            homeQuote: true,
            emptyCatalog: null,
        },
        seasonalVariants: [],
    },
    dalmo: {
        id: 'dalmo',
        coverMark: 'DL',
        shortName: 'Dalmo',
        themeColor: '#064c50',
        backgroundColor: '#064c50',
        favicon: '/favicon-dalmo.png',
        hosts: ['dalmo'],
        aliases: [],
        libraryName: "Dalmo's Library",
        wordmark: "Dalmo's Library",
        tagline: null,
        palette: 'dalmo',
        typographyAccent: 'clean',
        assets: { header: '/src/assets/Dalmo_header.webp', hero: '/src/assets/Dalmo_hero.webp' },
        motifs: ['paper', 'sacred-geometry', 'multilingual-script'],
        personalityCopy: {
            homeQuote: false,
            emptyCatalog: null,
        },
        seasonalVariants: [],
    },
    jamie: {
        id: 'jamie',
        coverMark: 'JL',
        shortName: 'Jamie',
        themeColor: '#8f2f06',
        backgroundColor: '#8f2f06',
        favicon: '/favicon-jamie.png',
        hosts: ['jamie'],
        aliases: [],
        libraryName: "Jamie's Library",
        wordmark: "Jamie's Library",
        tagline: "What's the vibe?",
        palette: 'jamie',
        typographyAccent: 'warm',
        assets: { header: '/src/assets/Jamies_header.webp', hero: '/src/assets/Jamies_hero.webp' },
        motifs: ['monstera', 'parrot', 'disco-ball'],
        personalityCopy: {
            homeQuote: false,
            emptyCatalog: null,
        },
        seasonalVariants: [],
    },
} satisfies Record<string, LibraryIdentity>

export type LibraryId = keyof typeof branding
export const TENANT_BRANDING: Readonly<Record<LibraryId, LibraryIdentity>> = branding

export const NEUTRAL_LIBRARY_IDENTITY: LibraryIdentity = {
    id: 'unknown',
    coverMark: 'SL',
    shortName: 'Library',
    themeColor: '#0f2a26',
    backgroundColor: '#0f2a26',
    favicon: '/favicon.png',
    hosts: [],
    aliases: [],
    libraryName: 'Library',
    wordmark: 'Library',
    tagline: null,
    palette: 'neutral',
    typographyAccent: 'neutral',
    assets: { header: null, hero: null },
    motifs: [],
    personalityCopy: {
        homeQuote: false,
        emptyCatalog: null,
    },
    seasonalVariants: [],
}

