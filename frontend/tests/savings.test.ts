import { it, expect } from 'vitest'
import { logOutcome, valueInPaise, totals, undoOutcome } from '../src/utils/savings'

const start = { items: [{ id: 'a', name: 'Apple', quantity: 4, checkOn: '2026-12-15' }], history: [] }
it('counts only the value explicitly marked as saved from waste and handles partial use', () => {
    const saved = logOutcome(start, 'a', 'saved', 2, 2350, '2026-12-20')
    expect(saved.items[0].quantity).toBe(2)
    const used = logOutcome(saved, 'a', 'used', 1, 0, '2026-12-21')
    const discarded = logOutcome(used, 'a', 'discarded', 1, 0, '2027-01-02')
    expect(discarded.items).toEqual([])
    expect(totals(discarded.history)).toEqual({ used: 3, discarded: 1, saved: 2, paise: 2350 })
    expect(totals(discarded.history, '2026-12').discarded).toBe(0)
    expect(undoOutcome(discarded)).toEqual(used)
    expect(undoOutcome(saved)).toEqual(start)
})
it('rejects invalid amounts and impossible quantities', () => {
    expect(valueInPaise('39.9')).toBe(3990)
    expect(valueInPaise('0.29')).toBe(29)
    for (const amount of ['-1', '1.001', 'not money', '1e5']) expect(valueInPaise(amount)).toBeNull()
    for (const n of [0, 5, -1, 1.2]) expect(logOutcome(start, 'a', 'used', n, 0, '2026-12-20')).toBe(start)
    expect(logOutcome(start, 'a', 'used', 2, 500, '2026-12-20')).toBe(start)
})
