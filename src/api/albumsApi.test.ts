import { describe, expect, it, vi } from 'vitest'
import { createAlbumsApi } from './albumsApi'
import type { createApiClient } from './apiClient'

describe('album shelf filters', () => {
    it('combines shelf ID, name and other filters with pagination', async () => {
        const getJson = vi.fn()
        const client = { getJson } as unknown as ReturnType<typeof createApiClient>
        await createAlbumsApi(client).list({
            shelfId: '550e8400-e29b-41d4-a716-446655440000',
            shelfName: 'jazz',
            genreIds: ['genre-1'],
            skip: 24,
            take: 24,
        })
        const url = new URL(getJson.mock.calls[0][0], 'https://example.test')
        expect(Object.fromEntries(url.searchParams)).toMatchObject({
            shelf_id: '550e8400-e29b-41d4-a716-446655440000',
            shelf_name: 'jazz',
            genre_id: 'genre-1',
            skip: '24',
            take: '24',
        })
    })
})
