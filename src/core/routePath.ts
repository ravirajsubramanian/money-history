// The route path owning the page currently rendered. App provides it per
// route, so an add form can tell the store which route to activate when an
// undo reopens it — without the form itself needing a router (the store and
// the forms stay testable outside one).
import { createContext, useContext } from 'react'

export const RoutePathContext = createContext<string>('')

export const useRoutePath = (): string => useContext(RoutePathContext)