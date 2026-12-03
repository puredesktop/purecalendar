import type { CalendarEvent, CalendarView } from '../types'
import { eventMeetingUrl } from './eventLinks'

/**
 * The phone layout: PureCalendar embedded in PureMobile (`?embed=mobile`), or any window 640px wide or less. One
 * compact bar instead of the desk's stacked wordmark, toolbar and status rows; the agenda first; events open in a
 * bottom sheet. The desk's saved view is never touched by it.
 */
export const MOBILE_MAX_WIDTH = 640
export const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_MAX_WIDTH}px)`

/** What the phone opens on, and the four views its switcher offers, in order. */
export const MOBILE_DEFAULT_VIEW: CalendarView = 'agenda'
export const MOBILE_VIEWS: ReadonlyArray<{ value: CalendarView; label: string }> = [
  { value: 'agenda', label: 'Agenda' },
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

/**
 * The shared embed contract across Pure* apps: `?embed=mobile`, `?embed=mobile=1`, or `?embed=1&mobile=1`.
 */
export function isMobileEmbedSearch(search: string): boolean {
  const params = new URLSearchParams(search)
  const embed = params.get('embed')
  return embed === 'mobile' || embed === 'mobile=1' || (embed === '1' && params.get('mobile') === '1')
}

export function isMobileEmbed(): boolean {
  return typeof window !== 'undefined' && isMobileEmbedSearch(window.location.search)
}

/** Marks the document `data-embed="mobile"` (or clears it), so CSS can tell before the first render. */
export function applyMobileEmbedAttribute(
  root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement,
  active: boolean = isMobileEmbed(),
): boolean {
  if (!root) return active
  if (active) root.dataset.embed = 'mobile'
  else if (root.dataset.embed === 'mobile') delete root.dataset.embed
  return active
}

/** True when the window is phone-narrow. False where matchMedia is missing (tests, SSR). */
export function isNarrowViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MOBILE_MEDIA_QUERY).matches
    : false
}

/** The view to show: the phone keeps its own (agenda first); the desk keeps its saved one. */
export function effectiveCalendarView(
  mobile: boolean,
  savedView: CalendarView | undefined,
  mobileView: CalendarView = MOBILE_DEFAULT_VIEW,
): CalendarView {
  return mobile ? mobileView : savedView ?? 'week'
}

/** How many days the phone agenda lists from its anchor. */
export const MOBILE_AGENDA_DAYS = 7

/** What a card shows under its title: how to join, else where. Null when the event has neither. */
export function mobileEventBadge(
  event: Pick<CalendarEvent, 'conferenceLink' | 'description' | 'location'>,
): { kind: 'meeting' | 'location'; label: string } | null {
  const url = eventMeetingUrl({
    description: event.description ?? '',
    ...(event.conferenceLink ? { conferenceLink: event.conferenceLink } : {}),
    ...(event.location ? { location: event.location } : {}),
  })
  if (url) {
    let host = url
    try {
      host = new URL(url).hostname.replace(/^www\./, '')
    } catch {
      // keep the raw link
    }
    return { kind: 'meeting', label: host }
  }
  const location = event.location?.trim()
  return location ? { kind: 'location', label: location } : null
}
