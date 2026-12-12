import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

// Render the server snapshot until browser storage and local time are available.
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false)
}
