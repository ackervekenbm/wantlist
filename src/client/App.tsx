// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { useEffect, useRef, useState } from 'react'
import { HomeScreen, Skeleton } from './components/HomeScreen'
import { IdeaScreen } from './components/IdeaScreen'
import { shownTitle } from './lib/triage'
import { ListsScreen } from './components/ListsScreen'
import { SettingsScreen } from './components/SettingsScreen'
import { LoadFailed } from './components/LoadFailed'
import { SheetError } from './components/Sheet'
import { Shell } from './components/Shell'
import { TopBar } from './components/TopBar'
import { UndoToast } from './components/UndoToast'
import { useIdeas } from './hooks/useIdeas'
import { goHome, useRoute, type Route } from './lib/route'
import { applyTheme, readTheme, writeTheme, type Theme } from './lib/theme'

export function App() {
  const state = useIdeas()
  const [route, navigate] = useRoute()
  const [theme, setTheme] = useState<Theme>(readTheme)

  const openIdea = route.name === 'idea' ? state.ideas.find((i) => i.id === route.id) : undefined
  const missingIdea = route.name === 'idea' && state.loaded && !openIdea
  useEffect(() => {
    if (missingIdea) navigate({ name: 'home' }, { replace: true })
  }, [missingIdea, navigate])

  useRouteFocus(route, state.loaded)

  const currentId = state.status?.current?.ideaId
  const current = state.ideas.find((i) => i.id === currentId)

  const loadFailed = !state.loaded && state.loadError && <LoadFailed error={state.loadError} onRetry={state.reload} />

  const left = (
    <div className="app">
      <TopBar
        status={state.status}
        currentTitle={current ? shownTitle(current) : null}
        theme={theme}
        onTheme={(t) => {
          writeTheme(t)
          applyTheme(t)
          setTheme(t)
        }}
      />

      <HomeScreen
        loaded={state.loaded}
        // Off home, the main area says so.
        loadFailed={loadFailed && route.name !== 'home' ? <></> : loadFailed}
        ideas={state.ideas}
        status={state.status}
        selectedId={route.name === 'idea' ? route.id : null}
        selectedList={route.name === 'lists' ? route.tab : null}
        onOpen={(id) => navigate({ name: 'idea', id })}
        onLists={(tab) => navigate({ name: 'lists', tab })}
        onRunningLow={(id) => void state.runningLow(id).catch(() => {})}
        onAdd={state.add}
        onNewIdea={() => (route.name === 'home' ? focusAddBox() : goHome())}
      />
    </div>
  )

  // Home's main area holds only the add box (a PC shows it there), so no skeleton.
  const right = !state.loaded && route.name !== 'home' ? (
    <div className="screen" aria-busy={!loadFailed}>
      {loadFailed || <Skeleton />}
    </div>
  ) : route.name === 'settings' ? (
    <SettingsScreen status={state.status} />
  ) : route.name === 'lists' ? (
    <ListsScreen
      ideas={state.ideas}
      tab={route.tab}
      onTab={(tab) => navigate({ name: 'lists', tab }, { replace: true })}
      onOpen={(id) => navigate({ name: 'idea', id })}
      // run() already put the failure in the banner
      onPatch={(id, patch) => void state.patch(id, patch).catch(() => {})}
      onRemove={state.remove}
    />
  ) : openIdea ? (
    <IdeaScreen
      key={openIdea.id}
      idea={openIdea}
      status={state.status}
      // Archive and Remove go home like the Home link: back when opened from home, else replacing the idea's entry.
      onBack={goHome}
      actions={state}
    />
  ) : null

  return (
    <SheetError value={state.error}>
      <Shell
        route={route}
        left={left}
        right={right}
        banner={
          state.error && (
            <div className="banner" role="alert">
              <span>{state.error}</span>
              <button type="button" className="banner-close" onClick={state.dismissError}>
                Dismiss
              </button>
            </div>
          )
        }
        toast={
          state.bought ? (
            <UndoToast
              key={`bought-${state.bought.purchaseId}`}
              text={
                state.bought.covered
                  ? `Covered. ${state.bought.title} sleeps in the Pantry until you're running low.`
                  : `Bought. ${state.bought.title} moved to Bought.`
              }
              onUndo={() => void state.undoBuy().catch(() => {})}
              onHold={state.holdUndo}
            />
          ) : (
            state.removed && (
              <UndoToast
                key={`removed-${state.removed.id}`}
                text={`Removed “${truncate(state.removed.text, 40)}”`}
                onUndo={state.undoRemove}
                onHold={state.holdUndo}
              />
            )
          )
        }
      />
    </SheetError>
  )
}

const onPc = (): boolean => window.matchMedia?.('(min-width: 900px)').matches ?? false

const focusAddBox = () => document.querySelector<HTMLElement>('.pane-left form[aria-label="Add an idea"] textarea')?.focus()

/**
 * Opening an idea or the lists focuses that screen's h1 and scrolls to the
 * top; a tab switch on the lists leaves focus on the tab. Going back home
 * returns focus to the idea's row, else to home's h1; on a PC home
 * puts the cursor in the add box instead.
 */
function useRouteFocus(route: Route, loaded: boolean) {
  const previous = useRef(route)
  const first = useRef(true)
  useEffect(() => {
    const prev = previous.current
    const isFirst = first.current
    previous.current = route
    first.current = false
    if (route.name === 'home') {
      if (onPc() && (isFirst || prev.name !== 'home')) {
        focusAddBox()
        return
      }
      if (prev.name === 'home') return
      const row = prev.name === 'idea' && document.querySelector<HTMLElement>(`.pane-left [data-idea-id="${prev.id}"]`)
      ;(row || document.querySelector<HTMLElement>('.pane-left h1'))?.focus()
      return
    }
    if (prev !== route && prev.name === 'lists' && route.name === 'lists') return
    const h1 = document.querySelector<HTMLElement>('.pane-right h1')
    if (!h1) return
    h1.focus({ preventScroll: true })
    // Below 900 px the document scrolls, from 900 px the pane; resetting both is right in either layout.
    document.documentElement.scrollTop = 0
    const pane = h1.closest<HTMLElement>('.pane')
    if (pane) pane.scrollTop = 0
  }, [route, loaded])
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}
