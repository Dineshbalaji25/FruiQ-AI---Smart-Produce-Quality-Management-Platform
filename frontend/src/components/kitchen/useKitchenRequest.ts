import { useState } from 'react'
import { ApiError, request } from '../../utils/kitchen'

export function useKitchenRequest<T>() {
    const [pending, setPending] = useState(false)
    const [error, setError] = useState('')
    const [result, setResult] = useState<T | null>(null)

    async function submit(path: string, body: unknown, timeout = 20000) {
        if (pending) return
        setPending(true)
        setError('')
        setResult(null)
        try {
            setResult(await request<T>('kitchen/' + path, 'POST', undefined, body, timeout))
        } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Could not reach the kitchen service. Try again shortly.')
        } finally {
            setPending(false)
        }
    }
    return { pending, error, result, submit, setResult, setError }
}
