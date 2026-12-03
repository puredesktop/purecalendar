// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { dateKeyInTimeZone, formatTimeInTimeZone, instantFromZonedWallTime } from './calendarModel'
import {
  MOBILE_DEFAULT_VIEW,
  MOBILE_VIEWS,
  applyMobileEmbedAttribute,
  effectiveCalendarView,
  isMobileEmbedSearch,
  mobileAgendaCardTime,
  mobileEventBadge,
  shiftAgendaAnchor,
} from './mobileLayout'

const weekday = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone }).format(new Date(iso))

function dayBounds(key: string, nextKey: string, timeZone: string) {
  return {
    start: instantFromZonedWallTime(key, 0, 0, timeZone),
    end: instantFromZonedWallTime(nextKey, 0, 0, timeZone),
  }
}

describe('mobileAgendaCardTime', () => {
  const zone = 'America/New_York'
  // Monday 7 December 2026 → Wednesday 9 December 2026, New York wall time.
  const monday = dayBounds('2026-12-07', '2026-12-08', zone)
  const tuesday = dayBounds('2026-12-08', '2026-12-09', zone)
  const wednesday = dayBounds('2026-12-09', '2026-12-10', zone)
  const multiDay = {
    startsAt: instantFromZonedWallTime('2026-12-07', 9, 0, zone),
    endsAt: instantFromZonedWallTime('2026-12-09', 17, 0, zone),
    timeZone: zone,
    allDay: false,
  }

  it('shows a timed event that runs past its first day continuing to the later date', () => {
    const time = mobileAgendaCardTime(multiDay, monday, zone)
    expect(time.first).toBe(formatTimeInTimeZone(multiDay.startsAt, zone))
    expect(time.second).toBe(`→ ${weekday(multiDay.endsAt, zone)} ${formatTimeInTimeZone(multiDay.endsAt, zone)}`)
    expect(time.second).not.toBe(formatTimeInTimeZone(multiDay.endsAt, zone))
  })

  it('says Continues on a middle day and Until on the last', () => {
    expect(mobileAgendaCardTime(multiDay, tuesday, zone)).toEqual({
      first: 'Continues',
      second: `→ ${weekday(multiDay.endsAt, zone)} ${formatTimeInTimeZone(multiDay.endsAt, zone)}`,
    })
    expect(mobileAgendaCardTime(multiDay, wednesday, zone)).toEqual({
      first: 'Until',
      second: formatTimeInTimeZone(multiDay.endsAt, zone),
    })
  })

  it('keeps a same-day event to its start and end, and all-day to All day', () => {
    const sameDay = {
      startsAt: instantFromZonedWallTime('2026-12-07', 9, 0, zone),
      endsAt: instantFromZonedWallTime('2026-12-07', 10, 0, zone),
      timeZone: zone,
      allDay: false,
    }
    expect(mobileAgendaCardTime(sameDay, monday, zone)).toEqual({
      first: formatTimeInTimeZone(sameDay.startsAt, zone),
      second: formatTimeInTimeZone(sameDay.endsAt, zone),
    })
    // Ending exactly at midnight is not continuing.
    const toMidnight = { ...sameDay, endsAt: monday.end }
    expect(mobileAgendaCardTime(toMidnight, monday, zone).second).toBe(formatTimeInTimeZone(monday.end, zone))
    expect(mobileAgendaCardTime({ ...sameDay, allDay: true }, monday, zone)).toEqual({ first: 'All day', second: null })
  })
})

describe('shiftAgendaAnchor (±7 display-zone days)', () => {
  it.each([
    // Across the US spring-forward (8 March 2026) and fall-back (1 November 2026).
    ['America/New_York', '2026-03-05', '2026-03-12', '2026-02-26'],
    ['America/New_York', '2026-10-29', '2026-11-05', '2026-10-22'],
    // Across the European clock changes (29 March, 25 October 2026), whatever the device zone is.
    ['Europe/London', '2026-03-26', '2026-04-02', '2026-03-19'],
    ['Pacific/Auckland', '2026-04-02', '2026-04-09', '2026-03-26'],
  ])('%s: %s → next %s, previous %s', (zone, from, next, previous) => {
    const anchor = new Date(instantFromZonedWallTime(from, 0, 30, zone))
    expect(dateKeyInTimeZone(shiftAgendaAnchor(anchor, 1, zone), zone)).toBe(next)
    expect(dateKeyInTimeZone(shiftAgendaAnchor(anchor, -1, zone), zone)).toBe(previous)
  })

  it('never drifts over many steps: every week lands on display-zone noon', () => {
    const zone = 'America/New_York'
    let anchor = new Date(instantFromZonedWallTime('2026-01-01', 23, 30, zone))
    for (let step = 0; step < 60; step += 1) {
      anchor = shiftAgendaAnchor(anchor, 1, zone)
      const expectedKey = new Date(Date.UTC(2026, 0, 1 + (step + 1) * 7)).toISOString().slice(0, 10)
      expect(dateKeyInTimeZone(anchor, zone)).toBe(expectedKey)
      expect(anchor.toISOString()).toBe(instantFromZonedWallTime(expectedKey, 12, 0, zone))
    }
  })
})

describe('the ?embed=mobile contract', () => {
  it.each([
    ['?embed=mobile', true],
    ['?embed=mobile=1', true],
    ['?embed=1&mobile=1', true],
    ['?mobile=1&embed=1&x=2', true],
    ['', false],
    ['?embed=1', false],
    ['?mobile=1', false],
    ['?embed=desktop', false],
    ['?embed=1&mobile=0', false],
  ])('%s → %s', (search, expected) => {
    expect(isMobileEmbedSearch(search)).toBe(expected)
  })

  it('marks and clears data-embed="mobile" on the root', () => {
    const root = document.createElement('html')
    expect(applyMobileEmbedAttribute(root, true)).toBe(true)
    expect(root.dataset.embed).toBe('mobile')
    applyMobileEmbedAttribute(root, false)
    expect(root.dataset.embed).toBeUndefined()
  })

  it('leaves a different embed value alone when inactive', () => {
    const root = document.createElement('html')
    root.dataset.embed = 'kiosk'
    applyMobileEmbedAttribute(root, false)
    expect(root.dataset.embed).toBe('kiosk')
  })
})

describe('the phone view', () => {
  it('opens on the agenda on a phone and keeps the desk on its saved view', () => {
    expect(MOBILE_DEFAULT_VIEW).toBe('agenda')
    expect(effectiveCalendarView(true, 'month')).toBe('agenda')
    expect(effectiveCalendarView(true, 'month', 'week')).toBe('week')
    expect(effectiveCalendarView(false, 'month', 'day')).toBe('month')
    expect(effectiveCalendarView(false, undefined)).toBe('week')
  })

  it('offers Agenda / Day / Week / Month, in that order', () => {
    expect(MOBILE_VIEWS.map(view => view.label)).toEqual(['Agenda', 'Day', 'Week', 'Month'])
  })
})

describe('mobileEventBadge', () => {
  it('prefers the meeting link, shown by its host', () => {
    expect(
      mobileEventBadge({ description: '', conferenceLink: 'https://meet.google.com/abc-defg-hij', location: 'Room 4' }),
    ).toEqual({ kind: 'meeting', label: 'meet.google.com' })
  })

  it('falls back to the location', () => {
    expect(mobileEventBadge({ description: '', location: '  Level 3, Room 4 ' })).toEqual({
      kind: 'location',
      label: 'Level 3, Room 4',
    })
  })

  it('is null with neither', () => {
    expect(mobileEventBadge({ description: 'Bring notes' })).toBeNull()
  })
})
