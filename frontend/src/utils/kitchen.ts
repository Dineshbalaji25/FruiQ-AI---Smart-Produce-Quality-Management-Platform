import { fridgeKey, validItem, type FridgeItem } from './fridge'
import { validOutcome, type Outcome } from './savings'
import type { Grocery } from './shopping'

export interface Kitchen {
    items: FridgeItem[]
    shopping: Grocery[]
    history: Outcome[]
}

export const emptyKitchen: Kitchen = { items: [], shopping: [], history: [] }

export function loadKitchen(): Kitchen | null {
    try {
        const data = JSON.parse(localStorage.getItem(fridgeKey) ?? '[]')
        // The original local fridge stores only an array of produce.
        const kitchen: Kitchen = Array.isArray(data) ? { ...emptyKitchen, items: data } : data
        if (!Array.isArray(kitchen.items) || !kitchen.items.every(validItem) ||
            !Array.isArray(kitchen.shopping) || !kitchen.shopping.every(item => validItem({ ...item, checkOn: '' })) ||
            !Array.isArray(kitchen.history) || !kitchen.history.every(validOutcome)) return null
        return kitchen
    } catch { return null }
}

export function saveLocal(kitchen: Kitchen) {
    const stored = kitchen.history.length || kitchen.shopping.length ? kitchen : kitchen.items
    localStorage.setItem(fridgeKey, JSON.stringify(stored))
}

export class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
        super(message)
        this.status = status
    }
}

export async function request<T>(path: string, method: string, token?: string, body?: unknown, timeoutMs = 15000): Promise<T> {
    const upload = body instanceof FormData
    const response = await fetch((import.meta.env.VITE_API_URL || '') + '/api/v1/' + path, {
        method,
        headers: {
            ...(token && { Authorization: 'Bearer ' + token }),
            ...(body !== undefined && !upload && { 'Content-Type': 'application/json' }),
        },
        body: upload ? body : JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
    })
    const result = response.status === 204 ? null : await response.json()
    if (!response.ok) throw new ApiError(response.status, result?.error || 'Could not reach the kitchen service.')
    return result as T
}
