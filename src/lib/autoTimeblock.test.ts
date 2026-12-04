import { describe, expect, it } from 'vitest'
import { calendarFixture } from '../test/calendarFixtures'
import { instantFromZonedWallTime } from './calendarModel'
import {
  buildFocusDefenseRequests,
  commitApprovedTimeblocks,
  computeFreeSlots,
  countActiveEvents,
  DEFAULT_AUTO_TIMEBLOCK_CONFIG,
  envelopeToTimeblockRequest,
  generateAutoTimeblockPlan,
  normalizeCrossAppProposals,
  openStoreTasksToRequests,
  proposedTimeblockToDraftEvent,
  rejectProposedTimeblock,
  resolveTimeblockCalendarId,
  undoAcceptedTimeblockBatch,
  type TimeblockRequest,
} from './autoTimeblock'
import { createProposalEnvelope } from './proposalBus'
import type { CalendarEvent } from '../types'

const TZ = 'America/Los_Angeles'

function makeEvent(
  id: string,
  dateKey: string,
  startHour: number,
  startMin: number,
  endHour: number,
  endMin: number,
  extra: Partial<CalendarEvent> = {},
): CalendarEvent {
  return {
    id,
    calendarId: 'cal_work',
    title: id,
    description: '',
    startsAt: instantFromZonedWallTime(dateKey, startHour, startMin, TZ),
    endsAt: instantFromZonedWallTime(dateKey, endHour, endMin, TZ),
    timeZone: TZ,
    allDay: false,
    status: 'confirmed',
    lifecycle: 'active',
    visibility: 'default',
    busyStatus: 'busy',
    attendees: [],
    reminders: [],
    attachments: [],
    linkedItems: [],
    source: 'provider',
    syncState: 'synced',
    ...extra,
  }
}

describe('autoTimeblock engine', () => {
  it('computes conflict-free slots respecting work hours, lunch buffer, weekends, cancelled/free events, and nowMs', () => {
    // 2026-12-03 is Thursday, 2026-12-04 Friday, 2026-12-05 Sat, 2026-12-06 Sun, 2026-12-07 Mon
    const events: CalendarEvent[] = [
      makeEvent('standup', '2026-12-03', 9, 0, 10, 0),
      makeEvent('cancelled_sync', '2026-12-03', 10, 0, 11, 0, {
        status: 'cancelled',
      }),
      makeEvent('free_hold', '2026-12-03', 10, 0, 11, 0, {
        busyStatus: 'free',
      }),
      makeEvent('design_review', '2026-12-03', 14, 0, 15, 30),
    ]

    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 5,
      workStartMinutes: 9 * 60,
      workEndMinutes: 17 * 60 + 30,
      lunchBufferEnabled: true,
      lunchStartMinutes: 12 * 60,
      lunchEndMinutes: 13 * 60,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 9, 10, TZ)),
    })

    const slots = computeFreeSlots(events, config)
    const thuSlots = slots.filter(s => s.dateKey === '2026-12-03')
    // Thursday slots: 10:00–12:00 (120m), 13:00–14:00 (60m), 15:30–17:30 (120m)
    expect(thuSlots).toHaveLength(3)
    expect(thuSlots.map(s => s.durationMinutes)).toEqual([120, 60, 120])
    expect(thuSlots.map(s => s.window)).toEqual([
      'morning',
      'afternoon',
      'afternoon',
    ])

    // Saturday & Sunday must be skipped for Mon-Fri working days
    expect(slots.some(s => s.dateKey === '2026-12-05')).toBe(false)
    expect(slots.some(s => s.dateKey === '2026-12-06')).toBe(false)
    // Friday and Monday included
    expect(slots.some(s => s.dateKey === '2026-12-04')).toBe(true)
    expect(slots.some(s => s.dateKey === '2026-12-07')).toBe(true)
  })

  it('packs tasks by priority and deadline, respects preferred windows, and never overlaps existing events', () => {
    const events: CalendarEvent[] = [
      makeEvent('meeting_1', '2026-12-03', 9, 0, 10, 30),
      makeEvent('meeting_2', '2026-12-03', 14, 0, 15, 0),
    ]
    const requests: TimeblockRequest[] = [
      {
        id: 'low_1',
        title: 'Clean up backlog',
        durationMinutes: 60,
        priority: 'low',
        preferredWindow: 'morning',
        kind: 'task',
      },
      {
        id: 'urgent_1',
        title: 'Ship release notes',
        durationMinutes: 90,
        priority: 'urgent',
        deadline: '2026-12-03',
        preferredWindow: 'morning',
        kind: 'task',
      },
      {
        id: 'high_afternoon',
        title: 'Architecture review prep',
        durationMinutes: 60,
        priority: 'high',
        deadline: '2026-12-03',
        preferredWindow: 'afternoon',
        kind: 'task',
      },
    ]

    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 3,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 8, 0, TZ)),
    })

    const plan = generateAutoTimeblockPlan(requests, events, config)

    expect(plan.unschedulable).toHaveLength(0)
    expect(plan.proposals).toHaveLength(3)
    // Priority ordering: urgent first, then high, then low
    expect(plan.proposals.map(p => p.requestId)).toEqual([
      'urgent_1',
      'high_afternoon',
      'low_1',
    ])

    // Urgent gets Thu morning 10:30–12:00
    const urgent = plan.proposals[0]!
    expect(urgent.startsAt).toBe(instantFromZonedWallTime('2026-12-03', 10, 30, TZ))
    expect(urgent.endsAt).toBe(instantFromZonedWallTime('2026-12-03', 12, 0, TZ))
    expect(urgent.matchedPreferredWindow).toBe(true)

    // High afternoon gets Thu 13:00–14:00 (after lunch, before 14:00 meeting)
    const high = plan.proposals[1]!
    expect(high.startsAt).toBe(instantFromZonedWallTime('2026-12-03', 13, 0, TZ))
    expect(high.endsAt).toBe(instantFromZonedWallTime('2026-12-03', 14, 0, TZ))
    expect(high.matchedPreferredWindow).toBe(true)

    // Verify zero overlap against every existing event and between all proposals
    for (const proposal of plan.proposals) {
      const ps = Date.parse(proposal.startsAt)
      const pe = Date.parse(proposal.endsAt)
      for (const existing of events) {
        const es = Date.parse(existing.startsAt)
        const ee = Date.parse(existing.endsAt)
        expect(ps < ee && pe > es).toBe(false)
      }
    }
    for (let i = 0; i < plan.proposals.length; i += 1) {
      for (let j = i + 1; j < plan.proposals.length; j += 1) {
        const a = plan.proposals[i]!
        const b = plan.proposals[j]!
        expect(
          Date.parse(a.startsAt) < Date.parse(b.endsAt) &&
            Date.parse(a.endsAt) > Date.parse(b.startsAt),
        ).toBe(false)
      }
    }
  })

  it('enforces the Proposal-First non-mutation invariant: never silently commits active events', () => {
    const store = calendarFixture()
    const snapshotJson = JSON.stringify(store)
    const activeBefore = countActiveEvents(store.events)
    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 5,
      focusDefenseHoursPerDay: 2,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 8, 0, TZ)),
    })
    const requests = openStoreTasksToRequests(store.tasks)
    const plan = generateAutoTimeblockPlan(requests, store.events, config, {
      includeFocusDefense: true,
    })

    // Store is completely untouched!
    expect(JSON.stringify(store)).toBe(snapshotJson)
    expect(countActiveEvents(store.events)).toBe(activeBefore)
    expect(plan.proposals.length).toBeGreaterThan(0)
    // Every single generated proposal is staged strictly as 'draft' + 'proposed'
    for (const proposal of plan.proposals) {
      expect(proposal.lifecycle).toBe('draft')
      expect(proposal.status).toBe('proposed')
      const draftEvent = proposedTimeblockToDraftEvent(proposal, 'cal_focus', TZ)
      expect(draftEvent.lifecycle).toBe('draft')
      expect(draftEvent.status).toBe('tentative')
    }
  })

  it('flags unschedulable tasks cleanly with actionable reason and quick-fix actions', () => {
    // Pack Thursday almost full, leaving only a 45m gap 11:15-12:00
    const events: CalendarEvent[] = [
      makeEvent('m1', '2026-12-03', 9, 0, 11, 15),
      makeEvent('m2', '2026-12-03', 13, 0, 17, 30),
    ]
    const requests: TimeblockRequest[] = [
      {
        id: 'big_task',
        title: 'Write grant proposal',
        durationMinutes: 120,
        priority: 'urgent',
        deadline: '2026-12-03',
        preferredWindow: 'morning',
        kind: 'task',
      },
    ]
    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 2,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 8, 0, TZ)),
    })

    const plan = generateAutoTimeblockPlan(requests, events, config)
    expect(plan.proposals).toHaveLength(0)
    expect(plan.unschedulable).toHaveLength(1)
    const flagged = plan.unschedulable[0]!
    expect(flagged.largestAvailableSlotMinutes).toBe(45)
    expect(flagged.reason).toContain('120m')
    expect(flagged.reason).toContain('45m')
    const kinds = flagged.quickActions.map(a => a.kind)
    expect(kinds).toContain('shorten')
    expect(kinds).toContain('clear-deadline')
    expect(kinds).toContain('extend-horizon')
    expect(kinds).toContain('disable-lunch')
    const shorten = flagged.quickActions.find(a => a.kind === 'shorten')
    expect(shorten && shorten.kind === 'shorten' && shorten.suggestedDurationMinutes).toBe(45)
  })

  it('supports Accept Per-Block, Accept All, Reject, Stage as Drafts, and full Undo of accepted batch', () => {
    const store = calendarFixture()
    const initialEventCount = store.events.length
    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 3,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 8, 0, TZ)),
    })
    const requests: TimeblockRequest[] = [
      ...openStoreTasksToRequests(store.tasks),
      {
        id: 'custom_1',
        title: 'Deep coding sprint',
        durationMinutes: 60,
        priority: 'high',
        preferredWindow: 'morning',
        kind: 'focus',
      },
      {
        id: 'custom_2',
        title: 'Inbox zero pass',
        durationMinutes: 30,
        priority: 'low',
        preferredWindow: 'afternoon',
        kind: 'task',
      },
    ]
    const plan = generateAutoTimeblockPlan(requests, store.events, config)
    expect(plan.proposals).toHaveLength(3)

    // 1. Reject one block — store unchanged
    const afterReject = rejectProposedTimeblock(plan.proposals, plan.proposals[2]!.id)
    expect(afterReject[2]!.status).toBe('rejected')
    expect(store.events).toHaveLength(initialEventCount)

    // 2. Accept Per-Block (first proposal)
    const singleCommit = commitApprovedTimeblocks(
      store,
      afterReject,
      [afterReject[0]!.id],
      TZ,
      'active',
    )
    expect(singleCommit.undoBatch).not.toBeNull()
    expect(singleCommit.store.events).toHaveLength(initialEventCount + 1)
    expect(singleCommit.proposals[0]!.status).toBe('accepted')
    expect(singleCommit.proposals[1]!.status).toBe('proposed')

    // 3. Accept All remaining proposed blocks
    const remainingIds = singleCommit.proposals
      .filter(p => p.status === 'proposed')
      .map(p => p.id)
    const batchCommit = commitApprovedTimeblocks(
      singleCommit.store,
      singleCommit.proposals,
      remainingIds,
      TZ,
      'active',
    )
    expect(batchCommit.undoBatch?.createdEventIds).toHaveLength(1)
    expect(batchCommit.store.events).toHaveLength(initialEventCount + 2)

    // 4. Undo the batch commit
    const undone = undoAcceptedTimeblockBatch(
      batchCommit.store,
      batchCommit.proposals,
      batchCommit.undoBatch!,
    )
    expect(undone.store.events).toHaveLength(initialEventCount + 1)
    expect(undone.proposals[1]!.status).toBe('proposed')
    expect(undone.proposals[1]!.lifecycle).toBe('draft')

    // 5. Undo the first single commit too — back to exact initial count
    const fullyUndone = undoAcceptedTimeblockBatch(
      undone.store,
      undone.proposals,
      singleCommit.undoBatch!,
    )
    expect(fullyUndone.store.events).toHaveLength(initialEventCount)
    expect(fullyUndone.proposals[0]!.status).toBe('proposed')
  })

  it('normalizes cross-app PureTasks / PureMail proposals and generates focus defense blocks', () => {
    const normalized = normalizeCrossAppProposals([
      {
        title: '  Draft investor update  ',
        durationMinutes: 90,
        priority: 'urgent',
        preferredWindow: 'morning',
        sourceApp: 'PureMail',
      },
      { title: '   ' }, // ignored empty
    ])
    expect(normalized).toHaveLength(1)
    expect(normalized[0]!.title).toBe('Draft investor update')
    expect(normalized[0]!.sourceLabel).toBe('PureMail')
    expect(normalized[0]!.kind).toBe('imported')

    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 4, // Thu, Fri, Sat, Sun -> 2 working days
      focusDefenseHoursPerDay: 2,
    })
    const focusBlocks = buildFocusDefenseRequests(config)
    expect(focusBlocks).toHaveLength(2)
    expect(focusBlocks[0]!.durationMinutes).toBe(120)
  })

  it('never auto-selects team calendars, preserves unrelated task edits on undo, leaves tasks unmoved on draft stage, rechecks stale conflicts, and uses provider source', () => {
    const store = calendarFixture()
    // Put a writable team calendar named "Focus" ahead of personal calendars
    store.calendars = [
      {
        id: 'team:focus',
        sourceId: 'src_team',
        name: 'Team Focus',
        color: '#336699',
        visible: true,
      },
      ...store.calendars,
    ]
    expect(resolveTimeblockCalendarId(store)).toBe('cal_focus')

    // Add an unrelated task to ensure Undo never clobbers its edits
    store.tasks.push({
      id: 'task_unrelated',
      calendarId: 'cal_focus',
      title: 'Original unrelated title',
      sourceLabel: 'PureTasks',
      status: 'open',
      syncState: 'synced',
    })

    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 3,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 8, 0, TZ)),
    })
    const requests = openStoreTasksToRequests([store.tasks[0]!])
    const plan = generateAutoTimeblockPlan(requests, store.events, config)
    expect(plan.proposals).toHaveLength(1)

    // Stage as Draft must NOT reschedule existing task_brief
    const origStart = store.tasks[0]!.scheduledStart
    const draftStage = commitApprovedTimeblocks(
      store,
      plan.proposals,
      [plan.proposals[0]!.id],
      TZ,
      'draft',
    )
    expect(draftStage.store.tasks[0]!.scheduledStart).toBe(origStart)
    const createdEvent = draftStage.store.events[draftStage.store.events.length - 1]!
    expect(createdEvent.source).toBe('provider') // Google sync compatible
    expect(createdEvent.lifecycle).toBe('draft')

    // Accept active, then edit unrelated task, then Undo -> unrelated task edit survives!
    const activeCommit = commitApprovedTimeblocks(
      store,
      plan.proposals,
      [plan.proposals[0]!.id],
      TZ,
      'active',
    )
    const editedStore = {
      ...activeCommit.store,
      tasks: activeCommit.store.tasks.map(t =>
        t.id === 'task_unrelated' ? { ...t, title: 'Renamed by user', status: 'done' as const } : t,
      ),
    }
    const undone = undoAcceptedTimeblockBatch(
      editedStore,
      activeCommit.proposals,
      activeCommit.undoBatch!,
    )
    const unrelatedAfter = undone.store.tasks.find(t => t.id === 'task_unrelated')!
    expect(unrelatedAfter.title).toBe('Renamed by user')
    expect(unrelatedAfter.status).toBe('done')

    // Stale conflict recheck: if a new meeting syncs into the proposed slot before Accept, Accept skips it
    const syncedMeeting = makeEvent(
      'synced_override',
      plan.proposals[0]!.dateKey,
      9,
      0,
      12,
      0,
    )
    const storeWithNewMeeting = {
      ...store,
      events: [...store.events, syncedMeeting],
    }
    const staleCommit = commitApprovedTimeblocks(
      storeWithNewMeeting,
      plan.proposals,
      [plan.proposals[0]!.id],
      TZ,
      'active',
    )
    expect(staleCommit.conflictedIds).toEqual([plan.proposals[0]!.id])
    expect(staleCommit.undoBatch).toBeNull()
  })

  it('namespaces colliding cross-app IDs, skips already-booked tasks on regenerate, tombstones Google-synced events on undo, preserves later task reschedules, and checks hidden destination calendars', () => {
    // 1. Cross-app items with identical IDs get distinct namespaced IDs
    const dupes = normalizeCrossAppProposals([
      { id: 'item-1', title: 'Task A', sourceApp: 'PureTasks', durationMinutes: 30 },
      { id: 'item-1', title: 'Mail B', sourceApp: 'PureMail', durationMinutes: 30 },
    ])
    expect(new Set(dupes.map(d => d.id)).size).toBe(2)

    // 2. Hidden destination calendar still checked for conflicts on commit
    const store = calendarFixture()
    store.calendars = store.calendars.map(c =>
      c.id === 'cal_focus' ? { ...c, visible: false } : c,
    )
    // Prefer visible personal calendar over hidden Focus calendar
    expect(resolveTimeblockCalendarId(store)).toBe('cal_work')

    // 3. Google-synced ID replacement + tombstoning on Undo + preserving later task reschedule
    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-03', {
      horizonDays: 3,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-03', 8, 0, TZ)),
    })
    const reqs = openStoreTasksToRequests(store.tasks, store.events)
    const plan = generateAutoTimeblockPlan(reqs, store.events, config)
    const committed = commitApprovedTimeblocks(
      store,
      plan.proposals,
      [plan.proposals[0]!.id],
      TZ,
      'active',
    )
    // Once accepted, regenerating openStoreTasksToRequests excludes the booked task
    expect(openStoreTasksToRequests(committed.store.tasks, committed.store.events)).toHaveLength(0)

    // Simulate Google sync replacing local event ID with provider `g:` ID, AND user rescheduling task manually
    const createdId = committed.undoBatch!.createdEventIds[0]!
    const manualRescheduleStart = instantFromZonedWallTime('2026-12-04', 15, 0, TZ)
    const manualRescheduleEnd = instantFromZonedWallTime('2026-12-04', 16, 0, TZ)
    const syncedStore = {
      ...committed.store,
      events: committed.store.events.map(ev =>
        ev.id === createdId
          ? { ...ev, id: 'g:primary:synced_123', syncState: 'synced' as const }
          : ev,
      ),
      tasks: committed.store.tasks.map(t =>
        t.id === 'task_brief'
          ? { ...t, scheduledStart: manualRescheduleStart, scheduledEnd: manualRescheduleEnd }
          : t,
      ),
    }

    const undone = undoAcceptedTimeblockBatch(
      syncedStore,
      committed.proposals,
      committed.undoBatch!,
    )
    // Synced provider event removed AND tombstoned for Google delete!
    expect(undone.store.events.some(e => e.id === 'g:primary:synced_123')).toBe(false)
    expect(undone.store.removedEventIds).toContain('g:primary:synced_123')
    // User's manual task reschedule was preserved!
    expect(undone.store.tasks[0]!.scheduledStart).toBe(manualRescheduleStart)
  })

  it('converts live PureProposalEnvelopes from PureMail and PureTasks into staged candidate timeblocks', () => {
    const mailEnv = createProposalEnvelope({
      sourceApp: 'puremail',
      targetApp: 'purecalendar',
      kind: 'calendar_block',
      title: 'Budget sync with Dr. Elena Vance',
      body: 'Confirm Q4 grant budget line items.',
      metadata: { durationMinutes: 30, timeHint: 'Tomorrow 10:00 AM', priority: 'high' },
      origin: {
        app: 'puremail',
        itemId: 'thread-q4',
        label: 'Re: Q4 Grant Budget',
        senderOrSpeaker: 'Dr. Elena Vance',
      },
    })
    const taskEnv = createProposalEnvelope({
      sourceApp: 'puretasks',
      targetApp: 'purecalendar',
      kind: 'calendar_block',
      title: 'Deep work: Write methods section',
      body: 'Scheduled from PureTasks Intake.',
      metadata: { durationMinutes: 60, preferredWindow: 'afternoon', priority: 'medium' },
      origin: {
        app: 'puretasks',
        itemId: 'task-methods',
        label: 'Methods Draft',
      },
    })

    const req1 = envelopeToTimeblockRequest(mailEnv)!
    const req2 = envelopeToTimeblockRequest(taskEnv)!
    expect(req1.sourceLabel).toBe('From PureMail')
    expect(req1.preferredWindow).toBe('morning')
    expect(req1.busEnvelopeId).toBe(mailEnv.id)
    expect(req2.sourceLabel).toBe('From PureTasks')
    expect(req2.preferredWindow).toBe('afternoon')
    expect(req2.busEnvelopeId).toBe(taskEnv.id)

    const config = DEFAULT_AUTO_TIMEBLOCK_CONFIG(TZ, '2026-12-07', {
      horizonDays: 3,
      nowMs: Date.parse(instantFromZonedWallTime('2026-12-07', 8, 0, TZ)),
    })
    const plan = generateAutoTimeblockPlan([req1, req2], [], config)
    expect(plan.proposals).toHaveLength(2)
    expect(plan.proposals.every(p => p.status === 'proposed' && p.lifecycle === 'draft')).toBe(true)
    expect(plan.proposals.map(p => p.busEnvelopeId).sort()).toEqual([mailEnv.id, taskEnv.id].sort())
  })
})
