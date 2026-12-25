import type { ReactNode } from 'react'
import { KitchenContext, useKitchenState } from './useKitchen'

export function KitchenProvider({ children }: { children: ReactNode }) {
    const state = useKitchenState()
    return <KitchenContext.Provider value={state}>{children}</KitchenContext.Provider>
}
