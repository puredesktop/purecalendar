import { describe, expect, it } from 'vitest'
import { calendarFixture } from '../test/calendarFixtures'
import { instantFromZonedWallTime } from './calendarModel'
import {
  buildEventFromParsedNlp,
  detectNlpEventConflicts,
  findNextConflictFreeSlotForParsed,
  parseNlpEvent,
} from './nlpEventParser'

const TZ = 'America/Los_Angeles'
// Fixed reference: Wednesday, 2026-12-02 10:00 AM PST
const NOW = new Date(instantFromZonedWallTime('2026-12-02', 10, 0, TZ))

describe('nlpEventParser', () => {
  it('parses "Design review Thu 2pm-3pm with Alex"', () => {
    const parsed = parseNlpEvent('Design review Thu 2pm-3pm with Alex', {
      now: NOW,
      timeZone: TZ,
    })
    expect(parsed).not.toBeNull()
    expect(parsed!.title).toBe('Design review')
    expect(parsed!.date).toBe('2026-12-03') // Thursday
    expect(parsed!.startTime).toBe('14:00')
    expect(parsed!.endTime).toBe('15:00')
    expect(parsed!.durationMinutes).toBe(60)
    expect(parsed!.attendees).toEqual([{ name: 'Alex' }])
    expect(parsed!.location).toBeNull()
    expect(parsed!.isFocusBlock).toBe(false)
    expect(parsed!.confidence).toBe('high')
    expect(parsed!.warnings).toEqual([])
  })

  it('parses "Deep Work tomorrow 9am for 90m @Home" with focus block & location', () => {
    const parsed = parseNlpEvent('Deep Work tomorrow 9am for 90m @Home', {
      now: NOW,
      timeZone: TZ,
    })
    expect(parsed).not.toBeNull()
    expect(parsed!.title).toBe('Deep Work')
    expect(parsed!.date).toBe('2026-12-03')
    expect(parsed!.startTime).toBe('09:00')
    expect(parsed!.endTime).toBe('10:30')
    expect(parsed!.durationMinutes).toBe(90)
    expect(parsed!.location).toBe('Home')
    expect(parsed!.isFocusBlock).toBe(true)
    expect(parsed!.confidence).toBe('high')
  })

  it('parses "1:1 with Sarah next Mon 11:30am-12pm" without misparsing 1:1 as a clock time', () => {
    const parsed = parseNlpEvent('1:1 with Sarah next Mon 11:30am-12pm', {
      now: NOW,
      timeZone: TZ,
    })
    expect(parsed).not.toBeNull()
    expect(parsed!.title).toBe('1:1')
    expect(parsed!.date).toBe('2026-12-07') // Next Monday after Wed Dec 2
    expect(parsed!.startTime).toBe('11:30')
    expect(parsed!.endTime).toBe('12:00')
    expect(parsed!.durationMinutes).toBe(30)
    expect(parsed!.attendees).toEqual([{ name: 'Sarah' }])
    expect(parsed!.confidence).toBe('high')
  })

  it('parses "Lunch Friday noon"', () => {
    const parsed = parseNlpEvent('Lunch Friday noon', {
      now: NOW,
      timeZone: TZ,
    })
    expect(parsed).not.toBeNull()
    expect(parsed!.title).toBe('Lunch')
    expect(parsed!.date).toBe('2026-12-04') // Friday
    expect(parsed!.startTime).toBe('12:00')
    expect(parsed!.endTime).toBe('12:30')
    expect(parsed!.durationMinutes).toBe(30)
    expect(parsed!.confidence).toBe('high')
  })

  it('handles shared meridiem ranges, compound durations, multiple attendees, emails, and quoted locations', () => {
    const shared = parseNlpEvent('Sprint planning tomorrow 2-3:30pm with Alex, Sam & priya@pure.science @"Room 4B"', {
      now: NOW,
      timeZone: TZ,
    })
    expect(shared).not.toBeNull()
    expect(shared!.title).toBe('Sprint planning')
    expect(shared!.startTime).toBe('14:00')
    expect(shared!.endTime).toBe('15:30')
    expect(shared!.durationMinutes).toBe(90)
    expect(shared!.location).toBe('Room 4B')
    expect(shared!.attendees).toEqual([
      { name: 'Alex' },
      { name: 'Sam' },
      { name: 'Priya', email: 'priya@pure.science' },
    ])

    const compound = parseNlpEvent('Writing block 2026-12-10 14:00 for 1h 30m', {
      now: NOW,
      timeZone: TZ,
    })
    expect(compound!.date).toBe('2026-12-10')
    expect(compound!.startTime).toBe('14:00')
    expect(compound!.endTime).toBe('15:30')
    expect(compound!.durationMinutes).toBe(90)
    expect(compound!.isFocusBlock).toBe(true)
  })

  it('surfaces warnings and lowers confidence for ambiguous or reversed times', () => {
    const reversed = parseNlpEvent('Sync tomorrow 3pm-2pm', {
      now: NOW,
      timeZone: TZ,
    })
    expect(reversed!.warnings.some(w => w.includes('before start time'))).toBe(true)
    expect(reversed!.durationMinutes).toBe(30)

    const vague = parseNlpEvent('Catch up', {
      now: NOW,
      timeZone: TZ,
    })
    expect(vague!.confidence).toBe('low')
    expect(vague!.warnings.length).toBeGreaterThan(0)
    expect(parseNlpEvent('   ', { now: NOW, timeZone: TZ })).toBeNull()
  })

  it('detects conflicts against visible events and finds the next conflict-free slot', () => {
    const store = calendarFixture()
    // Put a confirmed 9:00–10:00 event on 2026-12-03
    store.events = [
      {
        ...store.events[0]!,
        id: 'evt_busy',
        title: 'Product Sync',
        startsAt: instantFromZonedWallTime('2026-12-03', 9, 0, TZ),
        endsAt: instantFromZonedWallTime('2026-12-03', 10, 0, TZ),
        timeZone: TZ,
        recurrenceRule: undefined,
      },
    ]

    const parsed = parseNlpEvent('Deep Work tomorrow 9:15am for 45m', {
      now: NOW,
      timeZone: TZ,
    })!
    const conflicts = detectNlpEventConflicts(parsed, store, TZ)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]!.title).toBe('Product Sync')

    const nextFree = findNextConflictFreeSlotForParsed(parsed, store, TZ)
    expect(nextFree).not.toBeNull()
    expect(nextFree!.date).toBe('2026-12-03')
    expect(nextFree!.startTime).toBe('10:00')
    expect(nextFree!.endTime).toBe('10:45')

    // Draft vs Active event builder
    const draft = buildEventFromParsedNlp(store, parsed, TZ, 'draft')!
    expect(draft.lifecycle).toBe('draft')
    expect(draft.status).toBe('tentative')
    expect(draft.calendarId).toBe('cal_focus') // focus block routes to Focus calendar

    const active = buildEventFromParsedNlp(store, parsed, TZ, 'active')!
    expect(active.lifecycle).toBe('active')
    expect(active.status).toBe('confirmed')
  })

  it('handles ISO dates with ranges, weekday email local-parts, DST transitions, busy all-day conflicts, and exact workEndHour', () => {
    // ISO date + time range must not eat the end time
    const isoRange = parseNlpEvent('Planning 2026-12-07 2pm-3pm', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(isoRange.date).toBe('2026-12-07')
    expect(isoRange.startTime).toBe('14:00')
    expect(isoRange.endTime).toBe('15:00')
    expect(isoRange.durationMinutes).toBe(60)

    // Email local-part "mon@example.com" must not trigger Monday weekday parsing
    const withMonEmail = parseNlpEvent('Planning 2pm with mon@example.com', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(withMonEmail.date).toBe('2026-12-02') // stays today, not shifted to Monday!
    expect(withMonEmail.attendees).toEqual([
      { name: 'Mon', email: 'mon@example.com' },
    ])

    // DST spring-forward in America/Los_Angeles (2027-03-14): 1am-4am wall clock = 2 elapsed hours
    const dstSpan = parseNlpEvent('Maintenance on March 14 2027 1am-4am', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(dstSpan.date).toBe('2027-03-14')
    expect(dstSpan.startTime).toBe('01:00')
    expect(dstSpan.endTime).toBe('04:00')
    expect(dstSpan.durationMinutes).toBe(120)

    // Nonexistent spring-forward start time 2:30am emits a clear warning
    const dstGap = parseNlpEvent('Maintenance on March 14 2027 2:30am', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(dstGap.warnings.some(w => w.includes('daylight saving'))).toBe(true)

    // Busy all-day event triggers conflict detection, and Move-to respects exact workEndHour (15:00)
    const store = calendarFixture()
    store.settings = {
      ...store.settings,
      workStart: 9,
      workEnd: 15,
      availableStartHour: 9,
      availableEndHour: 15,
    }
    store.events = [
      {
        ...store.events[0]!,
        id: 'ooo_allday',
        title: 'Out of office',
        startsAt: '2026-12-03',
        endsAt: '2026-12-04',
        allDay: true,
        busyStatus: 'busy',
        status: 'confirmed',
        recurrenceRule: undefined,
      },
      {
        ...store.events[0]!,
        id: 'fri_busy',
        title: 'Workshop',
        startsAt: instantFromZonedWallTime('2026-12-04', 9, 0, TZ),
        endsAt: instantFromZonedWallTime('2026-12-04', 15, 0, TZ),
        allDay: false,
        busyStatus: 'busy',
        status: 'confirmed',
        recurrenceRule: undefined,
      },
    ]
    const onOoo = parseNlpEvent('Design sync 2026-12-03 10am-11am', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(detectNlpEventConflicts(onOoo, store, TZ).map(e => e.id)).toEqual([
      'ooo_allday',
    ])

    const lateFri = parseNlpEvent('Sync 2026-12-04 14:30 for 30m', {
      now: NOW,
      timeZone: TZ,
    })!
    const nextSlot = findNextConflictFreeSlotForParsed(lateFri, store, TZ)
    // Must NOT offer 15:00-15:30 on Friday since workEndHour is 15! Must jump to Monday 09:00!
    expect(nextSlot).not.toBeNull()
    expect(nextSlot!.date).toBe('2026-12-07')
    expect(nextSlot!.startTime).toBe('09:00')

    // Invalid ISO date warns explicitly instead of silently defaulting to high-confidence today
    const invalidIso = parseNlpEvent('Review 2027-02-29 2pm', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(invalidIso.warnings.some(w => w.includes('Invalid date'))).toBe(true)

    // Email with duration-like plus tag (`alex+45m@example.com`) keeps email intact
    const plusEmail = parseNlpEvent('Review tomorrow 2pm with alex+45m@example.com', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(plusEmail.durationMinutes).toBe(30) // 45m inside email NOT consumed as duration!
    expect(plusEmail.attendees).toEqual([
      { name: 'Alex+45m', email: 'alex+45m@example.com' },
    ])

    // Cross-timezone ISO-backed all-day event (Dec 3 in Asia/Tokyo) still blocks Dec 3 in LA
    const tokyoOooStore = calendarFixture()
    tokyoOooStore.events = [
      {
        ...tokyoOooStore.events[0]!,
        id: 'tokyo_ooo',
        title: 'Tokyo Holiday',
        startsAt: instantFromZonedWallTime('2026-12-03', 0, 0, 'Asia/Tokyo'),
        endsAt: instantFromZonedWallTime('2026-12-04', 0, 0, 'Asia/Tokyo'),
        timeZone: 'Asia/Tokyo',
        allDay: true,
        busyStatus: 'busy',
        status: 'confirmed',
        recurrenceRule: undefined,
      },
    ]
    const laDec3 = parseNlpEvent('Sync 2026-12-03 10am-11am', {
      now: NOW,
      timeZone: TZ,
    })!
    expect(detectNlpEventConflicts(laDec3, tokyoOooStore, TZ).map(e => e.id)).toEqual([
      'tokyo_ooo',
    ])
  })
})
