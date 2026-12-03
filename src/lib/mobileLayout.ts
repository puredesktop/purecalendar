import type { CalendarEvent, CalendarView } from '../types'
import {
  dateKeyInTimeZone,
  formatTimeInTimeZone,
  instantFromZonedWallTime,
  isValidTimeZone,
  parseEventBoundMs,
  systemTimeZone,
} from './calendarModel'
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

function addDaysToKey(key: string, count: number): string {
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10)
}

/**
 * Previous / Next on the phone agenda: the display zone's date key moves ±7 calendar days and the new anchor is that
 * day's noon in the display zone. Device-local `Date.setDate` would skip or repeat a day when the device's own DST
 * boundary differs from the calendar's zone.
 */
export function shiftAgendaAnchor(anchor: Date, direction: number, timeZone: string): Date {
  const key = addDaysToKey(dateKeyInTimeZone(anchor, timeZone), direction * MOBILE_AGENDA_DAYS)
  return new Date(instantFromZonedWallTime(key, 12, 0, timeZone))
}

/** The slice of one agenda day a card sits under: its zone-local start and the next day's start. */
export interface MobileAgendaDayBounds {
  start: string
  end: string
}

/**
 * The time column of a phone agenda card. A timed event that runs past the day says where it ends
 * ("9:00 AM" over "→ Wed 5:00 PM"); one that began earlier and runs on says "Continues"; one that began earlier and
 * ends this day says "Until".
 */
export function mobileAgendaCardTime(
  event: Pick<CalendarEvent, 'startsAt' | 'endsAt' | 'allDay' | 'timeZone'>,
  day: MobileAgendaDayBounds,
  timeZone: string,
): { first: string; second: string | null } {
  if (event.allDay) return { first: 'All day', second: null }
  const zone = isValidTimeZone(timeZone) ? timeZone : systemTimeZone()
  const startMs = parseEventBoundMs(event.startsAt, event.timeZone || zone)
  const endMs = parseEventBoundMs(event.endsAt, event.timeZone || zone)
  const startedBefore = startMs < Date.parse(day.start)
  const endsAfter = endMs > Date.parse(day.end)
  const endTime = formatTimeInTimeZone(new Date(endMs).toISOString(), zone)
  const continuesTo = (): string => {
    const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: zone }).format(new Date(endMs))
    return `→ ${weekday} ${endTime}`
  }
  if (startedBefore && endsAfter) return { first: 'Continues', second: continuesTo() }
  if (startedBefore) return { first: 'Until', second: endTime }
  const startTime = formatTimeInTimeZone(new Date(startMs).toISOString(), zone)
  return { first: startTime, second: endsAfter ? continuesTo() : endTime }
}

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
