import type {
  CalendarEvent,
  CalendarStore,
  CalendarTask,
  EventLifecycle,
} from '../types'
import {
  proposalAppDisplayName,
  type PureProposalEnvelope,
} from './proposalBus'
import {
  createDraftEvent,
  dateKeyInTimeZone,
  eventsInRange,
  firstEditableCalendarId,
  instantFromZonedWallTime,
  isDraftEvent,
  isValidTimeZone,
  parseEventBoundMs,
  removeEventWithTombstone,
  systemTimeZone,
} from './calendarModel'

export type TimeblockPriority = 'urgent' | 'high' | 'medium' | 'low'
export type PreferredWindow = 'any' | 'morning' | 'afternoon'
export type TimeblockItemKind = 'task' | 'focus' | 'imported'

export interface TimeblockRequest {
  id: string
  title: string
  durationMinutes: number
  priority: TimeblockPriority
  deadline?: string
  preferredWindow?: PreferredWindow
  kind: TimeblockItemKind
  sourceLabel?: string
  taskId?: string
  calendarId?: string
  notes?: string
  busEnvelopeId?: string
  busUndoToken?: string
}

export interface AutoTimeblockConfig {
  timeZone: string
  /** YYYY-MM-DD in `timeZone` */
  horizonStartDateKey: string
  /** Number of calendar days to scan (default 5) */
  horizonDays: number
  /** Weekdays 0 (Sun) .. 6 (Sat) allowed for scheduling (default Mon–Fri) */
  workingDays: number[]
  /** Minutes from midnight in `timeZone`, default 540 (09:00) */
  workStartMinutes: number
  /** Minutes from midnight in `timeZone`, default 1050 (17:30) */
  workEndMinutes: number
  /** Reserve a daily lunch buffer (default true) */
  lunchBufferEnabled: boolean
  /** Minutes from midnight in `timeZone`, default 720 (12:00) */
  lunchStartMinutes: number
  /** Minutes from midnight in `timeZone`, default 780 (13:00) */
  lunchEndMinutes: number
  /** Rounding increment for slot starts & durations (default 15) */
  slotStepMinutes: number
  /** Optional buffer padding around existing busy events (default 0) */
  bufferMinutes: number
  /** Optional daily focus-defense target in hours (default 0 when disabled) */
  focusDefenseHoursPerDay: number
  /** Preferred window for generated focus-defense blocks */
  focusDefenseWindow: PreferredWindow
  /** Current epoch ms — prevents proposing slots in the past on today */
  nowMs?: number
}

export interface FreeSlot {
  dateKey: string
  startMs: number
  endMs: number
  startsAt: string
  endsAt: string
  durationMinutes: number
  window: 'morning' | 'afternoon'
}

export type ProposedTimeblockStatus = 'proposed' | 'accepted' | 'rejected'

export interface ProposedTimeblock {
  id: string
  batchId: string
  requestId: string
  title: string
  kind: TimeblockItemKind
  priority: TimeblockPriority
  sourceLabel: string
  dateKey: string
  startsAt: string
  endsAt: string
  durationMinutes: number
  preferredWindow: PreferredWindow
  matchedPreferredWindow: boolean
  deadline?: string
  rationale: string
  taskId?: string
  calendarId?: string
  notes?: string
  /** Always 'draft' while staged as a proposal; never silently committed active. */
  lifecycle: EventLifecycle
  status: ProposedTimeblockStatus
  stagedEventId?: string
  busEnvelopeId?: string
  busUndoToken?: string
}

export type UnschedulableQuickAction =
  | {
      kind: 'shorten'
      label: string
      suggestedDurationMinutes: number
    }
  | {
      kind: 'extend-horizon'
      label: string
      suggestedHorizonDays: number
    }
  | {
      kind: 'clear-deadline'
      label: string
    }
  | {
      kind: 'disable-lunch'
      label: string
    }

export interface UnschedulableTask {
  request: TimeblockRequest
  reason: string
  largestAvailableSlotMinutes: number
  quickActions: UnschedulableQuickAction[]
}

export interface AutoTimeblockSummary {
  totalFreeMinutes: number
  totalRequestedMinutes: number
  scheduledMinutes: number
  unscheduledMinutes: number
  focusDefenseMinutes: number
}

export interface AutoTimeblockPlan {
  batchId: string
  generatedAt: string
  config: AutoTimeblockConfig
  freeSlots: FreeSlot[]
  proposals: ProposedTimeblock[]
  unschedulable: UnschedulableTask[]
  summary: AutoTimeblockSummary
}

export interface AcceptedTaskSnapshot {
  id: string
  scheduledStart?: string
  scheduledEnd?: string
  syncState: CalendarTask['syncState']
  appliedStart: string
  appliedEnd: string
}

export interface AcceptedEventFingerprint {
  id: string
  calendarId: string
  title: string
  startsAt: string
  endsAt: string
}

export interface AcceptedTimeblockBatch {
  batchId: string
  acceptedAt: string
  proposalIds: string[]
  createdEventIds: string[]
  createdEvents?: AcceptedEventFingerprint[]
  previousTasks: AcceptedTaskSnapshot[]
}

const MINUTE_MS = 60_000
const PRIORITY_RANK: Record<TimeblockPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
}

const BARE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const DEFAULT_AUTO_TIMEBLOCK_CONFIG = (
  timeZone: string,
  horizonStartDateKey: string,
  overrides: Partial<AutoTimeblockConfig> = {},
): AutoTimeblockConfig => {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : systemTimeZone()
  const workStartMinutes = clampMinutes(overrides.workStartMinutes ?? 9 * 60, 0, 23 * 60)
  const workEndMinutes = clampMinutes(
    overrides.workEndMinutes ?? 17 * 60 + 30,
    workStartMinutes + 30,
    24 * 60,
  )
  const lunchStartMinutes = clampMinutes(overrides.lunchStartMinutes ?? 12 * 60, 0, 23 * 60)
  const lunchEndMinutes = clampMinutes(
    overrides.lunchEndMinutes ?? 13 * 60,
    lunchStartMinutes + 15,
    24 * 60,
  )
  const workingDays =
    overrides.workingDays && overrides.workingDays.length > 0
      ? Array.from(
          new Set(
            overrides.workingDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6),
          ),
        ).sort()
      : [1, 2, 3, 4, 5]

  return {
    timeZone: safeZone,
    horizonStartDateKey,
    horizonDays: Math.max(1, Math.min(14, Math.floor(overrides.horizonDays ?? 5))),
    workingDays: workingDays.length > 0 ? workingDays : [1, 2, 3, 4, 5],
    workStartMinutes,
    workEndMinutes,
    lunchBufferEnabled: overrides.lunchBufferEnabled ?? true,
    lunchStartMinutes,
    lunchEndMinutes,
    slotStepMinutes: Math.max(5, Math.min(60, Math.floor(overrides.slotStepMinutes ?? 15))),
    bufferMinutes: Math.max(0, Math.min(60, Math.floor(overrides.bufferMinutes ?? 0))),
    focusDefenseHoursPerDay: Math.max(
      0,
      Math.min(6, Number.isFinite(overrides.focusDefenseHoursPerDay) ? overrides.focusDefenseHoursPerDay! : 0),
    ),
    focusDefenseWindow: overrides.focusDefenseWindow ?? 'morning',
    nowMs: overrides.nowMs,
  }
}

function clampMinutes(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day! + days))
  return date.toISOString().slice(0, 10)
}

function weekdayForDateKey(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()
}

function zonedWallInstantMs(dateKey: string, minutesFromMidnight: number, timeZone: string): number {
  if (minutesFromMidnight >= 24 * 60) {
    return Date.parse(instantFromZonedWallTime(addDaysToDateKey(dateKey, 1), 0, 0, timeZone))
  }
  const hour = Math.floor(minutesFromMidnight / 60)
  const minute = minutesFromMidnight % 60
  return Date.parse(instantFromZonedWallTime(dateKey, hour, minute, timeZone))
}

function ceilMsToStep(ms: number, stepMinutes: number): number {
  const stepMs = Math.max(1, stepMinutes) * MINUTE_MS
  return Math.ceil(ms / stepMs) * stepMs
}

interface Interval {
  start: number
  end: number
}

function mergeIntervals(intervals: Interval[]): Interval[] {
  const valid = intervals
    .filter(item => Number.isFinite(item.start) && Number.isFinite(item.end) && item.end > item.start)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  if (valid.length === 0) return []
  const merged: Interval[] = [{ ...valid[0]! }]
  for (let i = 1; i < valid.length; i += 1) {
    const next = valid[i]!
    const prev = merged[merged.length - 1]!
    if (next.start <= prev.end) {
      prev.end = Math.max(prev.end, next.end)
    } else {
      merged.push({ ...next })
    }
  }
  return merged
}

function subtractIntervals(base: Interval[], blockers: Interval[]): Interval[] {
  if (base.length === 0 || blockers.length === 0) return base.map(b => ({ ...b }))
  const mergedBlockers = mergeIntervals(blockers)
  let current = base.map(b => ({ ...b }))
  for (const blocker of mergedBlockers) {
    const next: Interval[] = []
    for (const seg of current) {
      if (blocker.end <= seg.start || blocker.start >= seg.end) {
        next.push(seg)
        continue
      }
      if (blocker.start > seg.start) {
        next.push({ start: seg.start, end: blocker.start })
      }
      if (blocker.end < seg.end) {
        next.push({ start: blocker.end, end: seg.end })
      }
    }
    current = next
  }
  return current
}

function deadlineEndMs(deadline: string | undefined, config: AutoTimeblockConfig): number {
  if (!deadline || !deadline.trim()) return Number.POSITIVE_INFINITY
  const trimmed = deadline.trim()
  if (BARE_DATE_RE.test(trimmed)) {
    return zonedWallInstantMs(trimmed, config.workEndMinutes, config.timeZone)
  }
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY
}

/**
 * Compute conflict-free working slots across the configured horizon.
 * Never mutates `existingEvents`.
 */
export function computeFreeSlots(
  existingEvents: readonly CalendarEvent[],
  config: AutoTimeblockConfig,
): FreeSlot[] {
  const safeZone = isValidTimeZone(config.timeZone) ? config.timeZone : systemTimeZone()
  const dateKeys: string[] = []
  for (let offset = 0; offset < config.horizonDays; offset += 1) {
    dateKeys.push(addDaysToDateKey(config.horizonStartDateKey, offset))
  }
  if (dateKeys.length === 0) return []

  const firstDayStartIso = instantFromZonedWallTime(dateKeys[0]!, 0, 0, safeZone)
  const lastDayEndIso = instantFromZonedWallTime(
    addDaysToDateKey(dateKeys[dateKeys.length - 1]!, 1),
    0,
    0,
    safeZone,
  )

  const expanded = eventsInRange([...existingEvents], firstDayStartIso, lastDayEndIso)
  const bufferMs = config.bufferMinutes * MINUTE_MS
  const busyBlockers: Interval[] = []

  for (const ev of expanded) {
    if (ev.status === 'cancelled' || ev.busyStatus === 'free') continue
    if (ev.allDay) {
      // Resolve ISO-backed all-day dates in the event's own timezone so a
      // Dec 3 Tokyo all-day event never shifts to Dec 2 in Los Angeles.
      const evZone = isValidTimeZone(ev.timeZone) ? ev.timeZone : safeZone
      const startKey = BARE_DATE_RE.test(ev.startsAt.trim())
        ? ev.startsAt.trim()
        : dateKeyInTimeZone(ev.startsAt, evZone)
      const endKeyRaw = BARE_DATE_RE.test(ev.endsAt.trim())
        ? ev.endsAt.trim()
        : dateKeyInTimeZone(ev.endsAt, evZone)
      const startMs = Date.parse(instantFromZonedWallTime(startKey, 0, 0, safeZone))
      const endKey = endKeyRaw > startKey ? endKeyRaw : addDaysToDateKey(startKey, 1)
      const endMs = Date.parse(instantFromZonedWallTime(endKey, 0, 0, safeZone))
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
        busyBlockers.push({ start: startMs, end: endMs })
      }
      continue
    }
    const startMs = parseEventBoundMs(ev.startsAt, safeZone)
    const endMs = parseEventBoundMs(ev.endsAt, safeZone)
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      busyBlockers.push({ start: startMs - bufferMs, end: endMs + bufferMs })
    }
  }

  const mergedBusy = mergeIntervals(busyBlockers)
  const slots: FreeSlot[] = []

  for (const dateKey of dateKeys) {
    if (!config.workingDays.includes(weekdayForDateKey(dateKey))) continue
    let dayStart = zonedWallInstantMs(dateKey, config.workStartMinutes, safeZone)
    const dayEnd = zonedWallInstantMs(dateKey, config.workEndMinutes, safeZone)
    if (config.nowMs !== undefined && Number.isFinite(config.nowMs)) {
      if (config.nowMs >= dayEnd) continue
      if (config.nowMs > dayStart) {
        dayStart = ceilMsToStep(config.nowMs, config.slotStepMinutes)
      }
    }
    if (dayEnd <= dayStart) continue

    const dayBlockers: Interval[] = [...mergedBusy]
    const lunchStart = zonedWallInstantMs(dateKey, config.lunchStartMinutes, safeZone)
    const lunchEnd = zonedWallInstantMs(dateKey, config.lunchEndMinutes, safeZone)
    if (config.lunchBufferEnabled && lunchEnd > lunchStart) {
      dayBlockers.push({ start: lunchStart, end: lunchEnd })
    }

    const freeIntervals = subtractIntervals([{ start: dayStart, end: dayEnd }], dayBlockers)
    const splitPoint = config.lunchBufferEnabled
      ? lunchStart
      : zonedWallInstantMs(dateKey, 12 * 60, safeZone)

    for (const seg of freeIntervals) {
      const alignedStart = ceilMsToStep(seg.start, config.slotStepMinutes)
      if (seg.end - alignedStart < 15 * MINUTE_MS) continue
      // Keep morning and afternoon halves cleanly tagged if a slot spans midday without lunch buffer.
      if (!config.lunchBufferEnabled && alignedStart < splitPoint && seg.end > splitPoint) {
        const morningDur = Math.floor((splitPoint - alignedStart) / MINUTE_MS)
        const afternoonStart = ceilMsToStep(splitPoint, config.slotStepMinutes)
        const afternoonDur = Math.floor((seg.end - afternoonStart) / MINUTE_MS)
        if (morningDur >= 15 && afternoonDur >= 15) {
          // Keep as one continuous slot when needed, tagged by where it starts;
          // packing can still use the full unbroken span!
          const durationMinutes = Math.floor((seg.end - alignedStart) / MINUTE_MS)
          slots.push({
            dateKey,
            startMs: alignedStart,
            endMs: seg.end,
            startsAt: new Date(alignedStart).toISOString(),
            endsAt: new Date(seg.end).toISOString(),
            durationMinutes,
            window: alignedStart < splitPoint ? 'morning' : 'afternoon',
          })
          continue
        }
      }
      const durationMinutes = Math.floor((seg.end - alignedStart) / MINUTE_MS)
      slots.push({
        dateKey,
        startMs: alignedStart,
        endMs: seg.end,
        startsAt: new Date(alignedStart).toISOString(),
        endsAt: new Date(seg.end).toISOString(),
        durationMinutes,
        window: alignedStart < splitPoint ? 'morning' : 'afternoon',
      })
    }
  }

  return slots
}

/**
 * Deterministic priority + deadline ordering:
 * 1. Priority (urgent > high > medium > low)
 * 2. Earlier deadline first (deadlined items ahead of undated items of same priority)
 * 3. Longer duration first (better bin-packing inside tight days)
 * 4. Stable lexical id tie-breaker
 */
export function orderTimeblockRequests(
  requests: readonly TimeblockRequest[],
  config: AutoTimeblockConfig,
): TimeblockRequest[] {
  return [...requests].sort((a, b) => {
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    if (pDiff !== 0) return pDiff
    const da = deadlineEndMs(a.deadline, config)
    const db = deadlineEndMs(b.deadline, config)
    if (da !== db) return da - db
    if (b.durationMinutes !== a.durationMinutes) return b.durationMinutes - a.durationMinutes
    return a.id.localeCompare(b.id)
  })
}

/**
 * Synthesize flexible daily Focus Defense requests for each working day in the horizon.
 */
export function buildFocusDefenseRequests(config: AutoTimeblockConfig): TimeblockRequest[] {
  if (config.focusDefenseHoursPerDay <= 0) return []
  const durationMinutes = Math.max(30, Math.round((config.focusDefenseHoursPerDay * 60) / 15) * 15)
  const requests: TimeblockRequest[] = []
  for (let offset = 0; offset < config.horizonDays; offset += 1) {
    const dateKey = addDaysToDateKey(config.horizonStartDateKey, offset)
    if (!config.workingDays.includes(weekdayForDateKey(dateKey))) continue
    requests.push({
      id: `focus_defense_${dateKey}`,
      title: 'Protected Deep Work',
      durationMinutes,
      priority: 'medium',
      deadline: dateKey,
      preferredWindow: config.focusDefenseWindow,
      kind: 'focus',
      sourceLabel: 'Focus Defense',
      notes: `Flexible ${config.focusDefenseHoursPerDay}h daily focus protection.`,
    })
  }
  return requests
}

function formatPriorityWord(priority: TimeblockPriority): string {
  switch (priority) {
    case 'urgent':
      return 'Urgent priority'
    case 'high':
      return 'High priority'
    case 'medium':
      return 'Medium priority'
    case 'low':
      return 'Low priority'
  }
}

function buildRationale(
  req: TimeblockRequest,
  slot: FreeSlot,
  matchedPreferred: boolean,
  config: AutoTimeblockConfig,
): string {
  const parts: string[] = [formatPriorityWord(req.priority)]
  if (req.deadline) {
    const deadlineKey = BARE_DATE_RE.test(req.deadline)
      ? req.deadline
      : dateKeyInTimeZone(req.deadline, config.timeZone)
    parts.push(`before ${deadlineKey}`)
  }
  if (req.preferredWindow && req.preferredWindow !== 'any') {
    parts.push(
      matchedPreferred
        ? `fits preferred ${req.preferredWindow} window`
        : `placed in ${slot.window} (${req.preferredWindow} full)`,
    )
  } else {
    parts.push(`earliest conflict-free ${slot.window} opening`)
  }
  return parts.join(' · ')
}

function slotWindowForStart(
  dateKey: string,
  startMs: number,
  config: AutoTimeblockConfig,
): 'morning' | 'afternoon' {
  const splitPoint = zonedWallInstantMs(
    dateKey,
    config.lunchBufferEnabled ? config.lunchStartMinutes : 12 * 60,
    config.timeZone,
  )
  return startMs < splitPoint ? 'morning' : 'afternoon'
}

/**
 * Proposal-First Auto-Timeblocking Engine.
 * Pure & deterministic: NEVER mutates `existingEvents` or commits active events.
 * Every output block is staged as a visual proposed (`draft`) timeblock.
 */
export function generateAutoTimeblockPlan(
  inputRequests: readonly TimeblockRequest[],
  existingEvents: readonly CalendarEvent[],
  config: AutoTimeblockConfig,
  options: { batchId?: string; includeFocusDefense?: boolean } = {},
): AutoTimeblockPlan {
  const batchId =
    options.batchId ??
    `atb_${config.horizonStartDateKey.replace(/-/g, '')}_${Math.abs(
      hashString(`${inputRequests.map(r => `${r.id}:${r.durationMinutes}:${r.priority}`).join('|')}:${config.horizonDays}`),
    )}`

  const initialFreeSlots = computeFreeSlots(existingEvents, config)
  const workingPool: FreeSlot[] = initialFreeSlots.map(s => ({ ...s }))

  const focusRequests =
    options.includeFocusDefense === true ? buildFocusDefenseRequests(config) : []
  const combinedRequests = [...inputRequests, ...focusRequests].filter(
    req => req.title.trim().length > 0 && req.durationMinutes >= 15,
  )
  const ordered = orderTimeblockRequests(combinedRequests, config)

  const proposals: ProposedTimeblock[] = []
  const unschedulable: UnschedulableTask[] = []
  const usedProposalIds = new Set<string>()

  const lunchStartMin = config.lunchStartMinutes
  const lunchEndMin = config.lunchEndMinutes

  for (const req of ordered) {
    const durationMinutes = Math.max(
      15,
      Math.ceil(req.durationMinutes / config.slotStepMinutes) * config.slotStepMinutes,
    )
    const durationMs = durationMinutes * MINUTE_MS
    const reqDeadlineMs = deadlineEndMs(req.deadline, config)
    const preferred: PreferredWindow = req.preferredWindow ?? 'any'

    // For a daily focus defense block tied to one specific day, restrict it to that day.
    const focusExactDay =
      req.kind === 'focus' && req.id.startsWith('focus_defense_') && req.deadline && BARE_DATE_RE.test(req.deadline)
        ? req.deadline
        : null

    const findBestSlotIndex = (requirePreferredWindow: boolean): { index: number; startMs: number } | null => {
      for (let i = 0; i < workingPool.length; i += 1) {
        const slot = workingPool[i]!
        if (focusExactDay && slot.dateKey !== focusExactDay) continue
        if (slot.endMs - slot.startMs < durationMs) continue

        let candidateStart = slot.startMs
        if (preferred === 'afternoon' && requirePreferredWindow) {
          const afternoonBoundary = zonedWallInstantMs(
            slot.dateKey,
            config.lunchBufferEnabled ? lunchEndMin : 12 * 60,
            config.timeZone,
          )
          if (candidateStart < afternoonBoundary) {
            candidateStart = ceilMsToStep(afternoonBoundary, config.slotStepMinutes)
          }
          if (candidateStart + durationMs > slot.endMs) continue
        } else if (preferred === 'morning' && requirePreferredWindow) {
          const morningBoundary = zonedWallInstantMs(
            slot.dateKey,
            config.lunchBufferEnabled ? lunchStartMin : 12 * 60,
            config.timeZone,
          )
          if (candidateStart >= morningBoundary) continue
          if (candidateStart + durationMs > morningBoundary) continue
        }

        if (candidateStart + durationMs > reqDeadlineMs) continue
        return { index: i, startMs: candidateStart }
      }
      return null
    }

    let match = preferred !== 'any' ? findBestSlotIndex(true) : findBestSlotIndex(false)
    let matchedPreferredWindow = match !== null
    if (!match && preferred !== 'any') {
      match = findBestSlotIndex(false)
      matchedPreferredWindow = false
    }

    if (match) {
      const slot = workingPool[match.index]!
      const chosenStart = match.startMs
      const chosenEnd = chosenStart + durationMs
      const actualWindow = slotWindowForStart(slot.dateKey, chosenStart, config)

      // Split the consumed free slot into optional leading + trailing remainders
      const replacements: FreeSlot[] = []
      if (chosenStart - slot.startMs >= 15 * MINUTE_MS) {
        replacements.push({
          dateKey: slot.dateKey,
          startMs: slot.startMs,
          endMs: chosenStart,
          startsAt: new Date(slot.startMs).toISOString(),
          endsAt: new Date(chosenStart).toISOString(),
          durationMinutes: Math.floor((chosenStart - slot.startMs) / MINUTE_MS),
          window: slotWindowForStart(slot.dateKey, slot.startMs, config),
        })
      }
      const tailStart = ceilMsToStep(chosenEnd, config.slotStepMinutes)
      if (slot.endMs - tailStart >= 15 * MINUTE_MS) {
        replacements.push({
          dateKey: slot.dateKey,
          startMs: tailStart,
          endMs: slot.endMs,
          startsAt: new Date(tailStart).toISOString(),
          endsAt: new Date(slot.endMs).toISOString(),
          durationMinutes: Math.floor((slot.endMs - tailStart) / MINUTE_MS),
          window: slotWindowForStart(slot.dateKey, tailStart, config),
        })
      }
      workingPool.splice(match.index, 1, ...replacements)

      let proposalId = `${batchId}_${req.id}`
      let suffix = 2
      while (usedProposalIds.has(proposalId)) {
        proposalId = `${batchId}_${req.id}_${suffix}`
        suffix += 1
      }
      usedProposalIds.add(proposalId)

      proposals.push({
        id: proposalId,
        batchId,
        requestId: req.id,
        title: req.title.trim(),
        kind: req.kind,
        priority: req.priority,
        sourceLabel: req.sourceLabel ?? (req.kind === 'focus' ? 'Focus Defense' : 'PureCalendar'),
        dateKey: slot.dateKey,
        startsAt: new Date(chosenStart).toISOString(),
        endsAt: new Date(chosenEnd).toISOString(),
        durationMinutes,
        preferredWindow: preferred,
        matchedPreferredWindow: preferred === 'any' ? true : matchedPreferredWindow,
        deadline: req.deadline,
        rationale: buildRationale(
          req,
          { ...slot, window: actualWindow },
          preferred === 'any' ? true : matchedPreferredWindow,
          config,
        ),
        taskId: req.taskId,
        calendarId: req.calendarId,
        notes: req.notes,
        lifecycle: 'draft',
        status: 'proposed',
        ...(req.busEnvelopeId ? { busEnvelopeId: req.busEnvelopeId } : {}),
        ...(req.busUndoToken ? { busUndoToken: req.busUndoToken } : {}),
      })
      continue
    }

    // Could not schedule — compute actionable reason & quick fixes
    const eligibleBeforeDeadline = workingPool.filter(slot => {
      if (focusExactDay && slot.dateKey !== focusExactDay) return false
      const maxEnd = Math.min(slot.endMs, reqDeadlineMs)
      return maxEnd - slot.startMs >= 15 * MINUTE_MS
    })
    const largestBeforeDeadline = eligibleBeforeDeadline.reduce((best, slot) => {
      const maxEnd = Math.min(slot.endMs, reqDeadlineMs)
      const mins = Math.floor((maxEnd - slot.startMs) / MINUTE_MS)
      return Math.max(best, mins)
    }, 0)
    const largestOverall = workingPool.reduce(
      (best, slot) => Math.max(best, slot.durationMinutes),
      0,
    )
    const hasSlotAfterDeadline =
      Number.isFinite(reqDeadlineMs) && largestOverall >= durationMinutes

    const quickActions: UnschedulableQuickAction[] = []
    const suggestedShort =
      Math.floor(largestBeforeDeadline / config.slotStepMinutes) * config.slotStepMinutes
    if (suggestedShort >= 15 && suggestedShort < durationMinutes) {
      quickActions.push({
        kind: 'shorten',
        label: `Shorten to ${suggestedShort}m`,
        suggestedDurationMinutes: suggestedShort,
      })
    }
    if (hasSlotAfterDeadline && !focusExactDay) {
      quickActions.push({
        kind: 'clear-deadline',
        label: 'Allow after deadline',
      })
    }
    if (config.horizonDays < 14 && !focusExactDay) {
      const nextHorizon = Math.min(14, config.horizonDays + 3)
      quickActions.push({
        kind: 'extend-horizon',
        label: `Extend to ${nextHorizon}d`,
        suggestedHorizonDays: nextHorizon,
      })
    }
    if (config.lunchBufferEnabled) {
      quickActions.push({
        kind: 'disable-lunch',
        label: 'Allow lunch slot',
      })
    }

    let reason: string
    if (hasSlotAfterDeadline) {
      reason = `Needs ${durationMinutes}m before ${req.deadline}; largest open slot before deadline is ${largestBeforeDeadline}m.`
    } else if (largestBeforeDeadline > 0) {
      reason = `Needs ${durationMinutes}m; largest open slot in this ${config.horizonDays}-day horizon is ${largestBeforeDeadline}m.`
    } else {
      reason = `No free working slot available in this ${config.horizonDays}-day window (${formatMinutesLabel(config.workStartMinutes)}–${formatMinutesLabel(config.workEndMinutes)}).`
    }

    unschedulable.push({
      request: req,
      reason,
      largestAvailableSlotMinutes: largestBeforeDeadline,
      quickActions,
    })
  }

  const totalFreeMinutes = initialFreeSlots.reduce((acc, s) => acc + s.durationMinutes, 0)
  const totalRequestedMinutes = ordered.reduce((acc, r) => acc + r.durationMinutes, 0)
  const scheduledMinutes = proposals.reduce((acc, p) => acc + p.durationMinutes, 0)
  const focusDefenseMinutes = proposals
    .filter(p => p.kind === 'focus')
    .reduce((acc, p) => acc + p.durationMinutes, 0)

  return {
    batchId,
    generatedAt: new Date(config.nowMs ?? Date.now()).toISOString(),
    config,
    freeSlots: initialFreeSlots,
    proposals,
    unschedulable,
    summary: {
      totalFreeMinutes,
      totalRequestedMinutes,
      scheduledMinutes,
      unscheduledMinutes: Math.max(0, totalRequestedMinutes - scheduledMinutes),
      focusDefenseMinutes,
    },
  }
}

function hashString(text: string): number {
  let hash = 0
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0
  }
  return hash
}

export function formatMinutesLabel(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(minutes)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/**
 * Resolve the target calendar id for a timeblock (preferring a personal Focus
 * calendar for focus/task blocks). NEVER auto-selects shared team calendars
 * (`team:*`) so private task titles and notes are never published to a team.
 */
export function resolveTimeblockCalendarId(
  store: CalendarStore,
  preferredCalendarId?: string,
): string | null {
  const isPersonalEditable = (c: CalendarStore['calendars'][number]) =>
    !c.readOnly && !c.id.startsWith('team:')
  if (
    preferredCalendarId &&
    store.calendars.some(c => c.id === preferredCalendarId && isPersonalEditable(c))
  ) {
    return preferredCalendarId
  }
  const visibleFocus = store.calendars.find(
    c => c.visible && isPersonalEditable(c) && c.name.toLowerCase().includes('focus'),
  )
  if (visibleFocus) return visibleFocus.id
  const visiblePersonal = store.calendars.find(
    c => c.visible && isPersonalEditable(c),
  )
  if (visiblePersonal) return visiblePersonal.id
  const focusCal = store.calendars.find(
    c => isPersonalEditable(c) && c.name.toLowerCase().includes('focus'),
  )
  if (focusCal) return focusCal.id
  const firstPersonal = store.calendars.find(isPersonalEditable)
  if (firstPersonal) return firstPersonal.id
  const fallback = firstEditableCalendarId(store)
  return fallback && !fallback.startsWith('team:') ? fallback : null
}

let commitIdSeq = 0

/**
 * Convert a proposed timeblock into a staged `draft` CalendarEvent.
 * Preserves the Proposal-First invariant: NEVER creates an `active` event.
 * Keeps `source: 'provider'` so accepted timeblocks on Google calendars sync.
 */
export function proposedTimeblockToDraftEvent(
  proposal: ProposedTimeblock,
  calendarId: string,
  timeZone: string,
): CalendarEvent {
  const base = createDraftEvent(calendarId, proposal.startsAt, proposal.title, timeZone)
  commitIdSeq += 1
  return {
    ...base,
    id: `atb_evt_${proposal.id}_${Date.now()}_${commitIdSeq}`,
    endsAt: proposal.endsAt,
    lifecycle: 'draft',
    status: 'tentative',
    busyStatus: 'busy',
    source: 'provider',
    description: [
      proposal.notes,
      `Auto-timeblocked (${proposal.sourceLabel}) — ${proposal.rationale}`,
    ]
      .filter(Boolean)
      .join('\n'),
    linkedItems: proposal.taskId
      ? [{ type: 'task', id: proposal.taskId, label: proposal.title }]
      : [],
  }
}

/**
 * Check whether a proposed timeblock slot overlaps any live busy event in `store`.
 */
export function proposalOverlapsLiveEvents(
  proposal: Pick<ProposedTimeblock, 'startsAt' | 'endsAt'>,
  store: CalendarStore,
  timeZone: string,
  destinationCalendarId?: string | null,
): boolean {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : systemTimeZone()
  const pStart = Date.parse(proposal.startsAt)
  const pEnd = Date.parse(proposal.endsAt)
  if (!Number.isFinite(pStart) || !Number.isFinite(pEnd) || pEnd <= pStart) {
    return false
  }
  const checkedCalIds = new Set(store.calendars.filter(c => c.visible).map(c => c.id))
  if (destinationCalendarId) checkedCalIds.add(destinationCalendarId)
  const windowStart = new Date(pStart - 24 * 60 * 60_000).toISOString()
  const windowEnd = new Date(pEnd + 24 * 60 * 60_000).toISOString()
  const expanded = eventsInRange(
    store.events.filter(e => checkedCalIds.has(e.calendarId)),
    windowStart,
    windowEnd,
  )
  for (const ev of expanded) {
    if (ev.status === 'cancelled' || ev.busyStatus === 'free') continue
    if (ev.allDay) {
      const evZone = isValidTimeZone(ev.timeZone) ? ev.timeZone : safeZone
      const startKey = BARE_DATE_RE.test(ev.startsAt.trim())
        ? ev.startsAt.trim()
        : dateKeyInTimeZone(ev.startsAt, evZone)
      const endKeyRaw = BARE_DATE_RE.test(ev.endsAt.trim())
        ? ev.endsAt.trim()
        : dateKeyInTimeZone(ev.endsAt, evZone)
      const s = Date.parse(instantFromZonedWallTime(startKey, 0, 0, safeZone))
      const endKey = endKeyRaw > startKey ? endKeyRaw : addDaysToDateKey(startKey, 1)
      const e = Date.parse(instantFromZonedWallTime(endKey, 0, 0, safeZone))
      if (Number.isFinite(s) && Number.isFinite(e) && s < pEnd && e > pStart) return true
      continue
    }
    const s = parseEventBoundMs(ev.startsAt, safeZone)
    const e = parseEventBoundMs(ev.endsAt, safeZone)
    if (Number.isFinite(s) && Number.isFinite(e) && e > s && s < pEnd && e > pStart) {
      return true
    }
  }
  return false
}

/**
 * Commit one or more user-approved proposals into the CalendarStore.
 * `mode: 'active'` confirms them as active events (after explicit Accept / Accept All);
 * `mode: 'draft'` stages them as persistent editable draft events (`lifecycle: 'draft'`)
 * without mutating/rescheduling linked tasks.
 * Rechecks live store conflicts before writing so stale proposals never overwrite new meetings.
 */
export function commitApprovedTimeblocks(
  store: CalendarStore,
  proposals: readonly ProposedTimeblock[],
  targetIds: readonly string[],
  timeZone: string,
  mode: 'active' | 'draft' = 'active',
): {
  store: CalendarStore
  proposals: ProposedTimeblock[]
  undoBatch: AcceptedTimeblockBatch | null
  conflictedIds: string[]
} {
  const targetSet = new Set(targetIds)
  const toCommit = proposals.filter(p => targetSet.has(p.id) && p.status === 'proposed')
  if (toCommit.length === 0) {
    return { store, proposals: [...proposals], undoBatch: null, conflictedIds: [] }
  }

  const createdEvents: CalendarEvent[] = []
  const createdEventIds: string[] = []
  const createdEventFingerprints: AcceptedEventFingerprint[] = []
  const conflictedIds: string[] = []
  const previousTaskSnapshots: AcceptedTaskSnapshot[] = []
  const snapshottedTaskIds = new Set<string>()
  let nextTasks = store.tasks
  const committedById = new Map<string, string>()

  // Build an evolving store view so proposals within the same batch also don't overlap each other
  let workingStore = store

  for (const proposal of toCommit) {
    const calendarId = resolveTimeblockCalendarId(workingStore, proposal.calendarId)
    if (!calendarId) continue
    if (proposalOverlapsLiveEvents(proposal, workingStore, timeZone, calendarId)) {
      conflictedIds.push(proposal.id)
      continue
    }
    const draft = proposedTimeblockToDraftEvent(proposal, calendarId, timeZone)
    const event: CalendarEvent =
      mode === 'active'
        ? {
            ...draft,
            lifecycle: 'active',
            status: 'confirmed',
            syncState: 'pending',
          }
        : draft
    createdEvents.push(event)
    createdEventIds.push(event.id)
    createdEventFingerprints.push({
      id: event.id,
      calendarId: event.calendarId,
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
    })
    committedById.set(proposal.id, event.id)
    workingStore = {
      ...workingStore,
      events: [...workingStore.events, event],
    }

    // Only reschedule linked CalendarTask when explicitly accepted as active —
    // staging a private draft must never move an existing scheduled task.
    if (mode === 'active' && proposal.taskId) {
      const existingTask = store.tasks.find(t => t.id === proposal.taskId)
      if (existingTask && !snapshottedTaskIds.has(existingTask.id)) {
        snapshottedTaskIds.add(existingTask.id)
        previousTaskSnapshots.push({
          id: existingTask.id,
          scheduledStart: existingTask.scheduledStart,
          scheduledEnd: existingTask.scheduledEnd,
          syncState: existingTask.syncState,
          appliedStart: proposal.startsAt,
          appliedEnd: proposal.endsAt,
        })
      }
      nextTasks = nextTasks.map(task =>
        task.id === proposal.taskId
          ? {
              ...task,
              scheduledStart: proposal.startsAt,
              scheduledEnd: proposal.endsAt,
              syncState: 'pending',
            }
          : task,
      )
    }
  }

  if (createdEvents.length === 0) {
    return { store, proposals: [...proposals], undoBatch: null, conflictedIds }
  }

  const mergedEvents = [...store.events, ...createdEvents]

  const nextProposals = proposals.map(p => {
    const stagedEventId = committedById.get(p.id)
    if (!stagedEventId) return p
    return {
      ...p,
      status: 'accepted' as const,
      lifecycle: mode,
      stagedEventId,
    }
  })

  return {
    store: {
      ...store,
      events: mergedEvents,
      tasks: nextTasks,
    },
    proposals: nextProposals,
    undoBatch: {
      batchId: toCommit[0]!.batchId,
      acceptedAt: new Date().toISOString(),
      proposalIds: Array.from(committedById.keys()),
      createdEventIds,
      createdEvents: createdEventFingerprints,
      previousTasks: previousTaskSnapshots,
    },
    conflictedIds,
  }
}

/**
 * Reject a single proposed timeblock without mutating the CalendarStore.
 */
export function rejectProposedTimeblock(
  proposals: readonly ProposedTimeblock[],
  proposalId: string,
): ProposedTimeblock[] {
  return proposals.map(p =>
    p.id === proposalId && p.status === 'proposed'
      ? { ...p, status: 'rejected' as const }
      : p,
  )
}

/**
 * Undo a previously accepted timeblock batch: removes the created events
 * (using `removeEventWithTombstone` + fingerprint matching so Google-synced
 * provider-ID replacements are also tombstoned and deleted on next sync),
 * restores ONLY scheduling metadata on untouched linked tasks (preserving
 * unrelated edits or later task reschedules), and returns proposals to `'proposed'`.
 */
export function undoAcceptedTimeblockBatch(
  store: CalendarStore,
  proposals: readonly ProposedTimeblock[],
  batch: AcceptedTimeblockBatch,
): {
  store: CalendarStore
  proposals: ProposedTimeblock[]
} {
  const removeEventIds = new Set(batch.createdEventIds)
  const restoreProposalIds = new Set(batch.proposalIds)
  const previousTaskMap = new Map(batch.previousTasks.map(t => [t.id, t]))

  // Match by exact ID first, then by fingerprint for events whose local ID was
  // replaced with a provider `g:` ID after Google sync.
  const matchedIds = new Set<string>()
  for (const ev of store.events) {
    if (removeEventIds.has(ev.id)) {
      matchedIds.add(ev.id)
    }
  }
  for (const fp of batch.createdEvents ?? []) {
    if (matchedIds.has(fp.id)) continue
    const syncedMatch = store.events.find(
      ev =>
        !matchedIds.has(ev.id) &&
        ev.calendarId === fp.calendarId &&
        ev.title === fp.title &&
        Date.parse(ev.startsAt) === Date.parse(fp.startsAt) &&
        Date.parse(ev.endsAt) === Date.parse(fp.endsAt),
    )
    if (syncedMatch) matchedIds.add(syncedMatch.id)
  }

  let nextStore: CalendarStore = store
  for (const eventId of matchedIds) {
    nextStore = removeEventWithTombstone(nextStore, eventId)
  }

  const nextTasks = nextStore.tasks.map(task => {
    const prev = previousTaskMap.get(task.id)
    if (!prev) return task
    // Preserve any newer reschedule the user made after Accept
    if (
      task.scheduledStart !== prev.appliedStart ||
      task.scheduledEnd !== prev.appliedEnd
    ) {
      return task
    }
    return {
      ...task,
      scheduledStart: prev.scheduledStart,
      scheduledEnd: prev.scheduledEnd,
      syncState: prev.syncState,
    }
  })
  const nextProposals = proposals.map(p =>
    restoreProposalIds.has(p.id)
      ? {
          ...p,
          status: 'proposed' as const,
          lifecycle: 'draft' as const,
          stagedEventId: undefined,
        }
      : p,
  )

  return {
    store: {
      ...nextStore,
      tasks: nextTasks,
    },
    proposals: nextProposals,
  }
}

/**
 * Convert open CalendarTasks from the store into TimeblockRequests.
 * Skips tasks that already have an active non-cancelled linked event in `events`
 * so regenerating a plan never double-books an accepted task.
 */
export function openStoreTasksToRequests(
  tasks: readonly CalendarTask[],
  events: readonly CalendarEvent[] = [],
): TimeblockRequest[] {
  const bookedTaskIds = new Set<string>()
  for (const ev of events) {
    if (ev.status === 'cancelled' || isDraftEvent(ev)) continue
    for (const item of ev.linkedItems) {
      if (item.type === 'task') bookedTaskIds.add(item.id)
    }
  }

  return tasks
    .filter(task => task.status === 'open' && !bookedTaskIds.has(task.id))
    .map(task => {
      let durationMinutes = 45
      if (task.scheduledStart && task.scheduledEnd) {
        const diff = Math.round(
          (Date.parse(task.scheduledEnd) - Date.parse(task.scheduledStart)) / MINUTE_MS,
        )
        if (Number.isFinite(diff) && diff >= 15 && diff <= 240) {
          durationMinutes = diff
        }
      }
      return {
        id: `task_${task.id}`,
        title: task.title,
        durationMinutes,
        priority: task.dueAt ? 'high' : 'medium',
        deadline: task.dueAt,
        preferredWindow: 'any',
        kind: 'task',
        sourceLabel: task.sourceLabel || 'PureTasks',
        taskId: task.id,
        calendarId: task.calendarId,
      }
    })
}

export interface CrossAppProposalItem {
  id?: string
  title: string
  durationMinutes?: number
  priority?: TimeblockPriority
  deadline?: string
  preferredWindow?: PreferredWindow
  sourceApp?: string
  notes?: string
}

/**
 * Normalize imported cross-app proposals (from PureTasks or PureMail local outbox).
 * Namespaces IDs by sourceApp + ensures uniqueness so items with identical IDs
 * from different apps never collide on Accept.
 */
export function normalizeCrossAppProposals(
  items: readonly CrossAppProposalItem[],
  defaultSource = 'PureTasks',
): TimeblockRequest[] {
  const out: TimeblockRequest[] = []
  const seenIds = new Set<string>()
  items.forEach((item, index) => {
    const title = typeof item.title === 'string' ? item.title.trim() : ''
    if (!title) return
    const rawDuration =
      typeof item.durationMinutes === 'number' && Number.isFinite(item.durationMinutes)
        ? Math.max(15, Math.min(240, Math.round(item.durationMinutes)))
        : 60
    const priority: TimeblockPriority =
      item.priority === 'urgent' ||
      item.priority === 'high' ||
      item.priority === 'medium' ||
      item.priority === 'low'
        ? item.priority
        : 'medium'
    const preferredWindow: PreferredWindow =
      item.preferredWindow === 'morning' || item.preferredWindow === 'afternoon'
        ? item.preferredWindow
        : 'any'
    const sourceLabel = item.sourceApp?.trim() || defaultSource
    const sourceSlug = sourceLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'import'
    const rawId = item.id?.trim() || `${index}_${Math.abs(hashString(title))}`
    let uniqueId = `${sourceSlug}_${rawId}`
    let counter = 2
    while (seenIds.has(uniqueId)) {
      uniqueId = `${sourceSlug}_${rawId}_${counter}`
      counter += 1
    }
    seenIds.add(uniqueId)
    out.push({
      id: uniqueId,
      title,
      durationMinutes: rawDuration,
      priority,
      deadline: item.deadline?.trim() || undefined,
      preferredWindow,
      kind: 'imported',
      sourceLabel,
      notes: item.notes?.trim() || undefined,
    })
  })
  return out
}

/**
 * Converts a canonical PureProposalEnvelope targeting PureCalendar into a staged
 * TimeblockRequest with origin provenance (e.g. From PureMail, From PureTasks).
 */
export function envelopeToTimeblockRequest(
  envelope: PureProposalEnvelope,
): TimeblockRequest | null {
  if (envelope.targetApp !== 'purecalendar') return null
  const title = envelope.title.trim()
  if (!title) return null

  const meta = envelope.metadata ?? {}
  const rawDuration =
    typeof meta.durationMinutes === 'number' && Number.isFinite(meta.durationMinutes)
      ? Math.max(15, Math.min(240, Math.round(meta.durationMinutes)))
      : 45

  const rawPriority = typeof meta.priority === 'string' ? meta.priority.toLowerCase() : ''
  const priority: TimeblockPriority =
    rawPriority === 'urgent' || rawPriority === 'high' || rawPriority === 'low'
      ? rawPriority
      : 'medium'

  const rawWindow = typeof meta.preferredWindow === 'string' ? meta.preferredWindow.toLowerCase() : ''
  const timeHint = typeof meta.timeHint === 'string' ? meta.timeHint : ''
  let preferredWindow: PreferredWindow =
    rawWindow === 'morning' || rawWindow === 'afternoon' ? rawWindow : 'any'
  if (preferredWindow === 'any' && timeHint) {
    const meridiemMatch = timeHint.match(/\b(\d{1,2})(?::\d{2})?\s*(am|pm)\b/i)
    if (meridiemMatch) {
      const hour = Number(meridiemMatch[1])
      const mer = meridiemMatch[2]!.toLowerCase()
      if (mer === 'am' && hour >= 6 && hour <= 11) {
        preferredWindow = 'morning'
      } else if (mer === 'pm' && (hour === 12 || (hour >= 1 && hour <= 5))) {
        preferredWindow = 'afternoon'
      }
      // Out-of-hours hints like 10:00 PM stay 'any' rather than being misclassified as morning.
    } else if (/\bmorning\b/i.test(timeHint)) {
      preferredWindow = 'morning'
    } else if (/\bafternoon\b/i.test(timeHint)) {
      preferredWindow = 'afternoon'
    } else {
      const hour24Match = timeHint.match(/\b([01]?\d|2[0-3]):[0-5]\d\b/)
      if (hour24Match) {
        const h24 = Number(hour24Match[1])
        if (h24 >= 6 && h24 < 12) preferredWindow = 'morning'
        else if (h24 >= 12 && h24 <= 17) preferredWindow = 'afternoon'
      }
    }
  }

  const deadline =
    typeof meta.deadline === 'string' && /^\d{4}-\d{2}-\d{2}/.test(meta.deadline.trim())
      ? meta.deadline.trim().slice(0, 10)
      : undefined

  const sourceLabel = `From ${proposalAppDisplayName(envelope.sourceApp)}`
  const provenanceParts = [
    `${sourceLabel}: ${envelope.origin.label}`,
    envelope.origin.senderOrSpeaker ? `(${envelope.origin.senderOrSpeaker})` : '',
    timeHint ? `Hint: ${timeHint}` : '',
    envelope.body ? envelope.body : '',
  ].filter(Boolean)

  return {
    id: `bus_${envelope.id}`,
    title,
    durationMinutes: rawDuration,
    priority,
    ...(deadline ? { deadline } : {}),
    preferredWindow,
    kind: 'imported',
    sourceLabel,
    notes: provenanceParts.join(' · '),
    busEnvelopeId: envelope.id,
    busUndoToken: envelope.undoToken,
  }
}

/**
 * Count how many active (non-draft) events exist in a store — useful for asserting
 * the proposal-first non-mutation invariant.
 */
export function countActiveEvents(events: readonly CalendarEvent[]): number {
  return events.filter(event => !isDraftEvent(event)).length
}
