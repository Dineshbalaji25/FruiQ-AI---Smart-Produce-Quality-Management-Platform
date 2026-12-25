export const fridgeKey = 'fruiq.fridge.v1'

export interface FridgeItem {
    id: string
    name: string
    quantity: number
    checkOn: string
}

// These are local calendar dates. Converting midnight to UTC can shift the day.
export function localDate(date = new Date()) {
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${date.getFullYear()}-${month}-${day}`
}

export function checkDate(estimatedDays: number, start = new Date()) {
    const date = new Date(start)
    date.setDate(date.getDate() + Math.max(0, estimatedDays - 1))
    return localDate(date)
}

export function checkLabel(date: string, today: string) {
    if (!date) return 'No date set'
    if (date < today) return 'Check now'
    if (date === today) return 'Check today'
    const tomorrow = new Date(today + 'T12:00:00')
    tomorrow.setDate(tomorrow.getDate() + 1)
    if (date === localDate(tomorrow)) return 'Tomorrow'
    return new Date(date + 'T12:00:00').toLocaleDateString(undefined, {
        month: 'short', day: 'numeric', year: date.slice(0, 4) !== today.slice(0, 4) ? 'numeric' : undefined,
    })
}

export function validItem(item: FridgeItem) {
    return item && typeof item.id === 'string' && !!item.id &&
        typeof item.name === 'string' && !!item.name.trim() && item.name.length <= 60 &&
        Number.isSafeInteger(item.quantity) && item.quantity > 0 &&
        typeof item.checkOn === 'string' && (item.checkOn === '' ||
            (/^\d{4}-\d{2}-\d{2}$/.test(item.checkOn) &&
             localDate(new Date(item.checkOn + 'T12:00:00')) === item.checkOn))
}

