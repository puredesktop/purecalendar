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
})
