import { useEffect, useRef } from 'react'
import { AppFrame } from '@purescience/platform-bridge/components/AppFrame'
import { EmptyState } from '@purescience/platform-ui/components/common/feedback/EmptyState'
import { usePlatformBridge } from '@purescience/platform-ui/bridge/react/usePlatformBridge'
import { usePlatformViewportResource } from '@purescience/platform-ui/bridge/react/usePlatformViewportResource'
import { PureCalendarShell } from './components/PureCalendarShell'
import { useCompactInRoom } from './hooks/useCompactInRoom'
import { useMobileLayout } from './hooks/useMobileLayout'
import { useAppAgentTools } from './hooks/useAppAgentTools'
import { usePureCalendarBoot } from './hooks/usePureCalendarBoot'
import { setAgentStore } from './agents/handlers'
import type { CalendarStore } from './types'

function isStandaloneDevMode(): boolean {
  return import.meta.env.DEV && window.parent === window
}

export function App(): React.ReactElement {
  const { error: bridgeError, ready, meta } = usePlatformBridge()
  useAppAgentTools(ready)
  const standalone = isStandaloneDevMode()
  // held in a page: the held look's styles hang off this attribute and nothing else
  const compactFrame = useCompactInRoom() ? { 'data-compact-room': '' } : undefined
  // On a phone (embedded in PureMobile, or a window 640px or narrower) the calendar's own bar is the only bar.
  const { embed, mobile } = useMobileLayout()
  const mobileFrame = mobile
    ? { hideWordmark: true, 'data-mobile-layout': '', ...(embed ? { 'data-embed': 'mobile' } : {}) }
    : undefined
  const appReady = ready || standalone
  const { store, calendarProvider, notice, bootError, retryBoot } =
    usePureCalendarBoot(appReady)
  const storeRef = useRef<CalendarStore | null>(null)
  useEffect(() => {
    storeRef.current = store
    setAgentStore(storeRef)
    return () => {
      storeRef.current = null
      setAgentStore(null)
    }
  }, [store])
  const { resource, clearResource } = usePlatformViewportResource(
    ready && !standalone,
    meta,
  )

  if (bridgeError && !standalone) {
    return (
      <AppFrame>
        <EmptyState
          tone="error"
          title="Bridge unavailable"
          message={bridgeError.message}
        />
      </AppFrame>
    )
  }

  if (bootError) {
    return (
      <AppFrame>
        <EmptyState
          tone="error"
          title="Calendar could not open"
          action={{ label: 'Try again', onClick: retryBoot }}
          message={bootError.message}
        />
      </AppFrame>
    )
  }

  if (!appReady || !store) {
    return (
      <AppFrame>
        <EmptyState
          tone="neutral"
          title="PureCalendar"
          message="Loading calendar workspace..."
        />
      </AppFrame>
    )
  }

  return (
    <AppFrame {...compactFrame} {...mobileFrame}>
      <PureCalendarShell
        initialStore={store}
        calendarProvider={calendarProvider}
        {...(notice ? { bootNotice: notice } : {})}
        resource={resource}
        onResourceHandled={clearResource}
      />
    </AppFrame>
  )
}
