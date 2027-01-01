import { createContext, useContext } from 'react'
export const Ctx = createContext<{ dark: boolean; setDark: (d: boolean) => void; say: (t: string) => void } | null>(null)
export function useApp() { const c = useContext(Ctx); if (!c) throw new Error('useApp must be used inside the app'); return c }
