/** The wire contract accepts exactly one non-null selector. */
export function shelfSelector(request: { shelf_id?: string | null; shelf_name?: string | null }):
    { shelf_id: string } | { shelf_name: string } {
    const hasId = Object.hasOwn(request, 'shelf_id')
    const hasName = Object.hasOwn(request, 'shelf_name')
    if (hasId === hasName) throw new Error('Supply exactly one shelf selector.')
    const value = hasId ? request.shelf_id : request.shelf_name
    if (typeof value !== 'string' || !value.trim()) throw new Error('A shelf selector is required.')
    return hasId ? { shelf_id: value } : { shelf_name: value }
}
