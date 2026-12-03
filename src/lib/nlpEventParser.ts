import type { CalendarEvent, CalendarStore, EventAttendee } from '../types'
import {
  computeFreeSlots,
  DEFAULT_AUTO_TIMEBLOCK_CONFIG,
} from './autoTimeblock'
import {
  createDraftEvent,
  dateKeyInTimeZone,
  eventsInRange,
  firstEditableCalendarId,
  instantFromZonedWallTime,
  isValidTimeZone,
  parseEventBoundMs,
  systemTimeZone,
} from './calendarModel'

export interface ParsedNlpAttendee {
  name: string
  email?: string
}

export interface ParsedNlpEvent {
  rawInput: string
  title: string
  /** YYYY-MM-DD in target timeZone */
  date: string
  /** HH:MM (24h wall clock in target timeZone) */
  startTime: string
  /** HH:MM (24h wall clock in target timeZone) */
  endTime: string
  /** ISO 8601 instant */
  startsAt: string
  /** ISO 8601 instant */
  endsAt: string
  durationMinutes: number
  attendees: ParsedNlpAttendee[]
  location: string | null
  isFocusBlock: boolean
  confidence: 'high' | 'medium' | 'low'
  warnings: string[]
  inferredFields: {
    date: boolean
    time: boolean
    duration: boolean
  }
}

export interface NlpParseOptions {
  now?: Date
  timeZone?: string
  defaultHour?: number
  defaultMinute?: number
  defaultDurationMinutes?: number
}

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
}

const MONTH_INDEX: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

const FOCUS_BLOCK_RE =
  /\b(deep\s+work|focus(?:\s+(?:block|time|session))?|heads[\s-]down|writing\s+block|coding\s+block|maker\s+time|no[\s-]meetings?)\b/i

const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/

function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)
}

function weekdayForDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
}

function formatWallTime(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % (24 * 60)) + 24 * 60) % (24 * 60)
  const h = Math.floor(wrapped / 60)
  const m = wrapped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function to24Hour(hour: number, meridiem?: string): number | null {
  if (!Number.isInteger(hour)) return null
  const m = meridiem?.toLowerCase()
  if (m === 'am' || m === 'pm') {
    if (hour < 1 || hour > 12) return null
    if (m === 'pm' && hour < 12) return hour + 12
    if (m === 'am' && hour === 12) return 0
    return hour
  }
  if (hour < 0 || hour > 23) return null
  return hour
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const check = new Date(Date.UTC(year, month - 1, day))
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  )
}

function stripSpan(source: string, index: number, length: number): string {
  return `${source.slice(0, index)} ${source.slice(index + length)}`
}

const STOP_TOKEN_RE =
  /^(?:today|tomorrow|tmrw|tonight|this|next|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday|at|on|for|from|noon|midnight|morning|afternoon|evening|\d{1,2}(?::\d{2})?(?:am|pm)?|\d{4}-\d{2}-\d{2}|@.*)$/i

function parseAttendeeList(raw: string): ParsedNlpAttendee[] {
  const chunks = raw
    .split(/(?:\s*,\s*|\s+and\s+|\s*&\s*)/i)
    .map(c => c.trim().replace(/^[.,;:]+|[.,;:]+$/g, ''))
    .filter(Boolean)
  const seen = new Set<string>()
  const out: ParsedNlpAttendee[] = []
  for (const chunk of chunks) {
    if (EMAIL_RE.test(chunk)) {
      const lower = chunk.toLowerCase()
      if (seen.has(lower)) continue
      seen.add(lower)
      const local = lower.split('@')[0] ?? lower
      const pretty = local
        .split(/[._-]+/)
        .filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
      out.push({ name: pretty || lower, email: lower })
      continue
    }
    const key = chunk.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name: chunk })
  }
  return out
}

/**
 * Deterministic natural-language event parser.
 * Handles phrases like:
 * - "Design review Thu 2pm-3pm with Alex"
 * - "Deep Work tomorrow 9am for 90m @Home"
 * - "1:1 with Sarah next Mon 11:30am-12pm"
 * - "Lunch Friday noon"
 */
export function parseNlpEvent(
  input: string,
  options: NlpParseOptions = {},
): ParsedNlpEvent | null {
  const rawInput = input.trim()
  if (!rawInput) return null

  const timeZone =
    options.timeZone && isValidTimeZone(options.timeZone)
      ? options.timeZone
      : systemTimeZone()
  const now = options.now ?? new Date()
  const baseDateKey = dateKeyInTimeZone(now, timeZone)
  const defaultHour = options.defaultHour ?? 9
  const defaultMinute = options.defaultMinute ?? 0
  const defaultDuration = options.defaultDurationMinutes ?? 30

  let working = rawInput
  const warnings: string[] = []

  let location: string | null = null
  const attendees: ParsedNlpAttendee[] = []
  let dateKey = baseDateKey
  let explicitDate = false
  let explicitTime = false
  let explicitDuration = false
  let startHour = defaultHour
  let startMinute = defaultMinute
  let explicitEndWall: { hour: number; minute: number; nextDay: boolean } | null = null
  let durationMinutes = defaultDuration

  // 1. Extract explicit `@Location` (quoted `@"Room 4B"` or unquoted `@Home` / `@Room 4B` up to stop token)
  const atQuotedMatch = working.match(/@"([^"]+)"/)
  if (atQuotedMatch && atQuotedMatch.index !== undefined) {
    location = atQuotedMatch[1]!.trim() || null
    working = stripSpan(working, atQuotedMatch.index, atQuotedMatch[0].length)
  } else {
    // Avoid matching email addresses (preceded by non-whitespace)
    const atLocMatch = working.match(/(?:^|\s)@([^\s,;@]+(?:\s+[^\s,;@]+){0,3})/)
    if (atLocMatch && atLocMatch.index !== undefined) {
      const words = atLocMatch[1]!.split(/\s+/)
      const kept: string[] = []
      for (const word of words) {
        if (kept.length > 0 && STOP_TOKEN_RE.test(word)) break
        kept.push(word)
      }
      if (kept.length > 0) {
        location = kept.join(' ').trim()
        const fullPrefixLen = atLocMatch[0].startsWith(' ') ? 1 : 0
        const removeStart = atLocMatch.index + fullPrefixLen
        const removeLen = 1 + kept.join(' ').length
        working = stripSpan(working, removeStart, removeLen)
      }
    }
  }

  // 1b. Extract ISO date (`YYYY-MM-DD`) BEFORE time-range parsing so `2026-12-07 2pm-3pm`
  // never lets the range regex consume part of the ISO date!
  const isoMatch = working.match(/\b(?:on\s+)?(\d{4}-\d{2}-\d{2})\b/i)
  if (isoMatch && isoMatch.index !== undefined) {
    const [y, m, d] = isoMatch[1]!.split('-').map(Number)
    if (isValidCalendarDate(y!, m!, d!)) {
      dateKey = isoMatch[1]!
      explicitDate = true
      working = stripSpan(working, isoMatch.index, isoMatch[0].length)
    } else {
      warnings.push(`Invalid date "${isoMatch[1]}" — defaulting to ${dateKey}.`)
      working = stripSpan(working, isoMatch.index, isoMatch[0].length)
    }
  }

  // 2. Extract duration (`for 90m`, `for 1.5h`, `for 1h 30m`, `for 2 hours`, or standalone `90m` / `45min` / `1.5h`)
  // Guard against matching substrings inside email addresses (e.g. `alex+45m@example.com`).
  const compoundDurMatch = working.match(
    /(?<![A-Za-z0-9._%+-])\b(?:for\s+)?(\d+)\s*(?:h|hr|hrs|hour|hours)\s*(\d+)\s*(?:m|min|mins|minute|minutes)\b(?!\S*@)/i,
  )
  if (compoundDurMatch && compoundDurMatch.index !== undefined) {
    const hrs = Number(compoundDurMatch[1])
    const mins = Number(compoundDurMatch[2])
    const total = hrs * 60 + mins
    if (total > 0) {
      durationMinutes = total
      explicitDuration = true
      working = stripSpan(working, compoundDurMatch.index, compoundDurMatch[0].length)
    }
  } else {
    const simpleDurMatch = working.match(
      /(?<![A-Za-z0-9._%+-])\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b(?!\S*@)/i,
    )
    if (simpleDurMatch && simpleDurMatch.index !== undefined) {
      const value = Number(simpleDurMatch[1])
      const unit = simpleDurMatch[2]!.toLowerCase()
      const total = unit.startsWith('h') ? Math.round(value * 60) : Math.round(value)
      if (Number.isFinite(total) && total > 0) {
        durationMinutes = total
        explicitDuration = true
        working = stripSpan(working, simpleDurMatch.index, simpleDurMatch[0].length)
      }
    }
  }

  // 3. Extract explicit time range (`2pm-3pm`, `11:30am-12pm`, `2-3pm`, `14:00-15:30`, `2pm to 3:30pm`)
  // Note: clock minutes ALWAYS require two digits (`:\d{2}`) so "1:1" is never misparsed as a time!
  const rangeMatch = working.match(
    /\b(?:(?:at|from)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|—|\bto\b)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i,
  )
  if (rangeMatch && rangeMatch.index !== undefined) {
    const rawH1 = Number(rangeMatch[1])
    const rawM1 = Number(rangeMatch[2] ?? '0')
    let mer1 = rangeMatch[3]?.toLowerCase()
    const rawH2 = Number(rangeMatch[4])
    const rawM2 = Number(rangeMatch[5] ?? '0')
    const mer2 = rangeMatch[6]?.toLowerCase()
    const hasExplicitMarker = Boolean(
      rangeMatch[2] || mer1 || rangeMatch[5] || mer2,
    )
    if (hasExplicitMarker && rawM1 <= 59 && rawM2 <= 59) {
      // Share trailing meridiem if omitted on start (e.g. "2-3pm" -> 2pm-3pm, "11-12pm" -> 11am-12pm)
      if (!mer1 && mer2) {
        if (mer2 === 'pm' && rawH1 > rawH2 && rawH1 <= 12) {
          mer1 = 'am'
        } else if (mer2 === 'pm' && rawH2 === 12 && rawH1 < 12) {
          mer1 = 'am'
        } else {
          mer1 = mer2
        }
      }
      const h1 = to24Hour(rawH1, mer1)
      const h2 = to24Hour(rawH2, mer2)
      if (h1 !== null && h2 !== null) {
        startHour = h1
        startMinute = rawM1
        explicitTime = true
        const startTotal = h1 * 60 + rawM1
        const endTotal = h2 * 60 + rawM2
        if (endTotal > startTotal) {
          durationMinutes = endTotal - startTotal
          explicitEndWall = { hour: h2, minute: rawM2, nextDay: false }
          explicitDuration = true
        } else if (endTotal === startTotal) {
          warnings.push('End time matches start time — using default duration.')
        } else {
          // e.g. "11pm-1am" wraps overnight, or "3pm-2pm" warns
          if (h1 >= 18 && h2 <= 6) {
            durationMinutes = 24 * 60 - startTotal + endTotal
            explicitEndWall = { hour: h2, minute: rawM2, nextDay: true }
            explicitDuration = true
          } else {
            warnings.push('End time is before start time — using default duration.')
          }
        }
        working = stripSpan(working, rangeMatch.index, rangeMatch[0].length)
      }
    }
  }

  // 4. Extract single time if no range matched (`at 2:30pm`, `9am`, `14:30`, `noon`, `midnight`, `morning`, `afternoon`, `evening`)
  if (!explicitTime) {
    const namedTimeMatch = working.match(
      /\b(?:at\s+)?(noon|midnight|morning|afternoon|evening)\b/i,
    )
    const clockMatch = working.match(
      /(?:\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b|\b(\d{1,2}):(\d{2})\s*(am|pm)?\b|\b(\d{1,2})\s*(am|pm)\b)/i,
    )
    if (clockMatch && clockMatch.index !== undefined) {
      const rawH = Number(clockMatch[1] ?? clockMatch[4] ?? clockMatch[7])
      const rawM = Number(clockMatch[2] ?? clockMatch[5] ?? '0')
      const mer = (clockMatch[3] ?? clockMatch[6] ?? clockMatch[8])?.toLowerCase()
      const h = to24Hour(rawH, mer)
      if (h !== null && rawM <= 59) {
        startHour = h
        startMinute = rawM
        explicitTime = true
        working = stripSpan(working, clockMatch.index, clockMatch[0].length)
      }
    } else if (namedTimeMatch && namedTimeMatch.index !== undefined) {
      const word = namedTimeMatch[1]!.toLowerCase()
      if (word === 'noon') {
        startHour = 12
        startMinute = 0
      } else if (word === 'midnight') {
        startHour = 0
        startMinute = 0
      } else if (word === 'morning') {
        startHour = 9
        startMinute = 0
      } else if (word === 'afternoon') {
        startHour = 14
        startMinute = 0
      } else if (word === 'evening') {
        startHour = 18
        startMinute = 0
      }
      explicitTime = true
      working = stripSpan(working, namedTimeMatch.index, namedTimeMatch[0].length)
    }
  }

  // 5. Extract remaining date forms (`today`, `tomorrow`/`tmrw`, `tonight`, `next/this <weekday>`, `<weekday>`, `May 14` / `Dec 5`)
  if (!explicitDate) {
    const relMatch = working.match(/(?<![@.])\b(today|tomorrow|tmrw|tonight)\b(?!@)/i)
    if (relMatch && relMatch.index !== undefined) {
      const token = relMatch[1]!.toLowerCase()
      if (token === 'tomorrow' || token === 'tmrw') {
        dateKey = addDaysToDateKey(baseDateKey, 1)
      } else {
        dateKey = baseDateKey
        if (token === 'tonight' && !explicitTime) {
          startHour = 19
          startMinute = 0
          explicitTime = true
        }
      }
      explicitDate = true
      working = stripSpan(working, relMatch.index, relMatch[0].length)
    }
  }

  if (!explicitDate) {
    const weekdayMatch = working.match(
      /(?<![@.])\b(?:on\s+)?(?:(this|next)\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday|day)?|wed(?:nesday)?|thu(?:r|rs|rsday|rday|day)?|fri(?:day)?|sat(?:urday)?)\b(?![@.])/i,
    )
    if (weekdayMatch && weekdayMatch.index !== undefined) {
      const qualifier = weekdayMatch[1]?.toLowerCase()
      const target = WEEKDAY_INDEX[weekdayMatch[2]!.toLowerCase()]
      if (target !== undefined) {
        const current = weekdayForDateKey(baseDateKey)
        let daysAhead: number
        if (qualifier === 'next') {
          // "next Mon": Monday of next calendar week (at least next week's occurrence;
          // if target is already later this week, push to the following week).
          const diff = (target - current + 7) % 7
          daysAhead = diff === 0 ? 7 : current <= target ? diff + 7 : diff
          // Wait: if today is Wed (3) and user says "next Mon" (1), diff = (1-3+7)%7 = 5 (next week's Mon).
          // If today is Mon (1) and user says "next Wed" (3), current <= target so diff + 7 = 9 (next week's Wed).
          // If today is Sun (0) and user says "next Mon" (1), Monday is tomorrow (next ISO week starts Mon) -> diff = 1 if Sunday, else diff + 7.
          if (current === 0 && target !== 0) {
            daysAhead = target
          }
        } else if (qualifier === 'this') {
          daysAhead = (target - current + 7) % 7
        } else {
          // Bare weekday: upcoming occurrence (today if same day? No — `(target - current + 7) % 7 || 7` matches existing calendarModel convention when same weekday)
          daysAhead = (target - current + 7) % 7 || 7
        }
        dateKey = addDaysToDateKey(baseDateKey, daysAhead)
        explicitDate = true
        working = stripSpan(working, weekdayMatch.index, weekdayMatch[0].length)
      }
    }
  }

  if (!explicitDate) {
    const monthDayMatch = working.match(
      /\b(?:on\s+)?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i,
    )
    if (monthDayMatch && monthDayMatch.index !== undefined) {
      const month = MONTH_INDEX[monthDayMatch[1]!.toLowerCase()]
      const day = Number(monthDayMatch[2])
      const baseYear = Number(baseDateKey.slice(0, 4))
      let year = monthDayMatch[3] ? Number(monthDayMatch[3]) : baseYear
      if (month && isValidCalendarDate(year, month, day)) {
        let candidate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
        if (!monthDayMatch[3] && candidate < baseDateKey) {
          year += 1
          candidate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
        }
        dateKey = candidate
        explicitDate = true
        working = stripSpan(working, monthDayMatch.index, monthDayMatch[0].length)
      }
    }
  }

  // 6. Extract attendees (`with Alex`, `with Sarah and Ben`, `w/ alex@pure.science`)
  // Because date/time/location/duration tokens have already been stripped, `with <names>`
  // cleanly captures names up to the end or punctuation.
  const withMatch = working.match(
    /\b(?:with|w\/)\s+([A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?(?:(?:\s*,\s*|\s+and\s+|\s*&\s*|\s+)[A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)*)/i,
  )
  if (withMatch && withMatch.index !== undefined) {
    // Trim trailing non-name words if user wrote something like "with Sarah about roadmap"
    const rawSegment = withMatch[1]!
    const aboutSplit = rawSegment.split(/\s+\b(?:about|re|for|regarding|on|in|at)\b\s+/i)
    const attendeePart = aboutSplit[0]!.trim()
    const parsedAttendees = parseAttendeeList(attendeePart)
    if (parsedAttendees.length > 0) {
      attendees.push(...parsedAttendees)
      // Remove only `with <attendeePart>` so anything after `about ...` stays in the title
      const prefixLen = withMatch[0].indexOf(rawSegment)
      working = stripSpan(working, withMatch.index, prefixLen + attendeePart.length)
    }
  }

  // 7. Extract trailing `at <Location>` if no `@Location` was set (e.g. "Lunch at Tartine")
  if (!location) {
    const atPlaceMatch = working.match(/\bat\s+([A-Z][\w'-]*(?:\s+[A-Z0-9][\w'-]*){0,3})\s*$/)
    if (atPlaceMatch && atPlaceMatch.index !== undefined) {
      location = atPlaceMatch[1]!.trim()
      working = stripSpan(working, atPlaceMatch.index, atPlaceMatch[0].length)
    }
  }

  // Clean up title
  const cleanTitle = working
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-:,;@\s]+|[-:,;@\s]+$/g, '')
    .trim()

  const title = cleanTitle || 'New event'
  const isFocusBlock = FOCUS_BLOCK_RE.test(rawInput)

  if (durationMinutes > 8 * 60) {
    warnings.push(`Long duration (${Math.round(durationMinutes / 60)}h) — double-check end time.`)
  }
  if (!explicitDate && !explicitTime) {
    warnings.push(
      `No date or time recognized — defaulting to ${dateKey} at ${formatWallTime(startHour * 60 + startMinute)}.`,
    )
  } else if (!explicitTime) {
    warnings.push(`No time specified — defaulting to ${formatWallTime(startHour * 60 + startMinute)}.`)
  }

  const wallTimeOfInstant = (iso: string): string => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(iso))
    const hh = parts.find(p => p.type === 'hour')?.value ?? '00'
    const mm = parts.find(p => p.type === 'minute')?.value ?? '00'
    return `${hh === '24' ? '00' : hh}:${mm}`
  }

  const requestedStartWall = formatWallTime(startHour * 60 + startMinute)
  const startsAt = instantFromZonedWallTime(dateKey, startHour, startMinute, timeZone)
  const actualStartWall = wallTimeOfInstant(startsAt)
  if (explicitTime && actualStartWall !== requestedStartWall) {
    warnings.push(
      `${requestedStartWall} does not exist on ${dateKey} due to daylight saving transition — adjusted to ${actualStartWall}.`,
    )
  }

  const startMs = Date.parse(startsAt)
  let endsAt: string
  if (explicitEndWall) {
    const endDateKey = explicitEndWall.nextDay
      ? addDaysToDateKey(dateKey, 1)
      : dateKey
    const requestedEndWall = formatWallTime(
      explicitEndWall.hour * 60 + explicitEndWall.minute,
    )
    const resolvedEndIso = instantFromZonedWallTime(
      endDateKey,
      explicitEndWall.hour,
      explicitEndWall.minute,
      timeZone,
    )
    const resolvedEndMs = Date.parse(resolvedEndIso)
    if (Number.isFinite(resolvedEndMs) && resolvedEndMs > startMs) {
      endsAt = resolvedEndIso
      durationMinutes = Math.round((resolvedEndMs - startMs) / 60_000)
      const actualEndWall = wallTimeOfInstant(endsAt)
      if (actualEndWall !== requestedEndWall) {
        warnings.push(
          `${requestedEndWall} does not exist on ${endDateKey} due to daylight saving transition — adjusted to ${actualEndWall}.`,
        )
      }
    } else {
      endsAt = new Date(startMs + durationMinutes * 60_000).toISOString()
    }
  } else {
    endsAt = new Date(startMs + durationMinutes * 60_000).toISOString()
  }

  if (explicitDate && explicitTime && startMs < now.getTime() - 60_000) {
    warnings.push('Selected start time is in the past.')
  }

  const startTime = actualStartWall
  const endTime = wallTimeOfInstant(endsAt)

  let confidence: 'high' | 'medium' | 'low'
  if (explicitDate && explicitTime && cleanTitle.length > 0) {
    confidence = warnings.length > 0 ? 'medium' : 'high'
  } else if ((explicitDate || explicitTime) && cleanTitle.length > 0) {
    confidence = 'medium'
  } else {
    confidence = 'low'
  }

  return {
    rawInput,
    title,
    date: dateKey,
    startTime,
    endTime,
    startsAt,
    endsAt,
    durationMinutes,
    attendees,
    location,
    isFocusBlock,
    confidence,
    warnings,
    inferredFields: {
      date: !explicitDate,
      time: !explicitTime,
      duration: !explicitDuration,
    },
  }
}

/**
 * Find existing visible busy/tentative events that overlap a parsed NLP event.
 */
export function detectNlpEventConflicts(
  parsed: ParsedNlpEvent,
  store: CalendarStore,
  timeZone: string,
): CalendarEvent[] {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : systemTimeZone()
  const startMs = Date.parse(parsed.startsAt)
  const endMs = Date.parse(parsed.endsAt)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return []

  const visibleCalIds = new Set(store.calendars.filter(c => c.visible).map(c => c.id))
  const windowStart = new Date(startMs - 24 * 60 * 60_000).toISOString()
  const windowEnd = new Date(endMs + 24 * 60 * 60_000).toISOString()
  const expanded = eventsInRange(
    store.events.filter(e => visibleCalIds.has(e.calendarId)),
    windowStart,
    windowEnd,
  )

  const BARE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
  return expanded.filter(ev => {
    if (ev.status === 'cancelled' || ev.busyStatus === 'free') return false
    if (ev.allDay) {
      const evZone = isValidTimeZone(ev.timeZone) ? ev.timeZone : safeZone
      const startKey = BARE_DATE_RE.test(ev.startsAt.trim())
        ? ev.startsAt.trim()
        : dateKeyInTimeZone(ev.startsAt, evZone)
      const endKeyRaw = BARE_DATE_RE.test(ev.endsAt.trim())
        ? ev.endsAt.trim()
        : dateKeyInTimeZone(ev.endsAt, evZone)
      const evStart = Date.parse(instantFromZonedWallTime(startKey, 0, 0, safeZone))
      const endKey = endKeyRaw > startKey ? endKeyRaw : addDaysToDateKey(startKey, 1)
      const evEnd = Date.parse(instantFromZonedWallTime(endKey, 0, 0, safeZone))
      if (!Number.isFinite(evStart) || !Number.isFinite(evEnd) || evEnd <= evStart) return false
      return evStart < endMs && evEnd > startMs
    }
    const evStart = parseEventBoundMs(ev.startsAt, safeZone)
    const evEnd = parseEventBoundMs(ev.endsAt, safeZone)
    if (!Number.isFinite(evStart) || !Number.isFinite(evEnd) || evEnd <= evStart) return false
    return evStart < endMs && evEnd > startMs
  })
}

/**
 * Build a CalendarEvent from a ParsedNlpEvent, choosing `draft` or `active` lifecycle.
 * Excludes shared team calendars (`team:*`) from automatic selection.
 */
export function buildEventFromParsedNlp(
  store: CalendarStore,
  parsed: ParsedNlpEvent,
  timeZone: string,
  lifecycle: 'draft' | 'active',
): CalendarEvent | null {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : systemTimeZone()
  const isPersonalEditable = (c: CalendarStore['calendars'][number]) =>
    !c.readOnly && !c.id.startsWith('team:')
  const focusCal = parsed.isFocusBlock
    ? store.calendars.find(c => isPersonalEditable(c) && c.name.toLowerCase().includes('focus'))
    : undefined
  const personalCal = store.calendars.find(isPersonalEditable)
  const fallback = firstEditableCalendarId(store)
  const calendarId =
    focusCal?.id ??
    personalCal?.id ??
    (fallback && !fallback.startsWith('team:') ? fallback : null)
  if (!calendarId) return null

  const draft = createDraftEvent(calendarId, parsed.startsAt, parsed.title, safeZone)
  const attendees: EventAttendee[] = parsed.attendees.map(att => ({
    name: att.name,
    email: att.email ?? `${att.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@team.local`,
    response: 'needsAction',
  }))

  return {
    ...draft,
    endsAt: parsed.endsAt,
    location: parsed.location ?? undefined,
    attendees,
    lifecycle,
    status: lifecycle === 'active' ? 'confirmed' : 'tentative',
    syncState: 'pending',
  }
}

/**
 * Find the next conflict-free slot for a parsed NLP event (used by the
 * 1-click "Move to next free slot" conflict recovery action in Quick Add).
 */
export function findNextConflictFreeSlotForParsed(
  parsed: ParsedNlpEvent,
  store: CalendarStore,
  timeZone: string,
): { date: string; startTime: string; endTime: string; startsAt: string; endsAt: string } | null {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : systemTimeZone()
  const parsedStartMs = Date.parse(parsed.startsAt)
  const visibleCalIds = new Set(store.calendars.filter(c => c.visible).map(c => c.id))
  const visibleEvents = store.events.filter(e => visibleCalIds.has(e.calendarId))
  const workStartHour = store.settings.availableStartHour ?? store.settings.workStart ?? 9
  const workEndHour = store.settings.availableEndHour ?? store.settings.workEnd ?? 17
  const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(safeZone, parsed.date, {
    horizonDays: 5,
    workingDays: store.settings.availableDays ?? [1, 2, 3, 4, 5],
    workStartMinutes: workStartHour * 60,
    workEndMinutes: workEndHour * 60,
    lunchBufferEnabled: false,
    nowMs: Number.isFinite(parsedStartMs) ? parsedStartMs : Date.now(),
  })
  const freeSlots = computeFreeSlots(visibleEvents, config)
  const neededMs = Math.max(15, parsed.durationMinutes) * 60_000
  const fit = freeSlots.find(slot => slot.endMs - slot.startMs >= neededMs)
  if (!fit) return null
  const startsAt = new Date(fit.startMs).toISOString()
  const endsAt = new Date(fit.startMs + neededMs).toISOString()
  const startParts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(fit.startMs))
  const endParts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(fit.startMs + neededMs))
  const getPart = (parts: Intl.DateTimeFormatPart[], type: string) =>
    parts.find(p => p.type === type)?.value ?? '00'
  return {
    date: fit.dateKey,
    startTime: `${getPart(startParts, 'hour')}:${getPart(startParts, 'minute')}`,
    endTime: `${getPart(endParts, 'hour')}:${getPart(endParts, 'minute')}`,
    startsAt,
    endsAt,
  }
}

