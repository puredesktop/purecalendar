import { AppSettingsPages, useAppSettings } from '@purescience/platform-bridge/components/settings/AppSettings'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { styled } from 'styled-components'
import { ChevronLeft, ChevronRight, Layers, Plus, X } from 'lucide-react'
import { CompactAgenda } from './CompactAgenda'
import { MobileAgenda } from './MobileAgenda'
import { useMobileLayout } from '../hooks/useMobileLayout'
import {
  MOBILE_AGENDA_DAYS,
  MOBILE_DEFAULT_VIEW,
  MOBILE_VIEWS,
  effectiveCalendarView,
  shiftAgendaAnchor,
} from '../lib/mobileLayout'
import { EventSurfaceTitle } from './EventSurfaceTitle'
import {
  bridge,
  PLATFORM_BRIDGE_METHODS,
} from '@purescience/platform-ui/bridge/client'
import {
  CALENDAR_DRAFT_INTENT_STORAGE_FILE,
  CALENDAR_DRAFT_INTENT_STORAGE_SLUG,
  isCalendarDraftResourceId,
  normalizeCalendarDraftIntentStore,
  type CalendarDraftIntent,
} from '@purescience/platform-ui/bridge/calendarDraftIntent'
import {
  CALENDAR_INVITE_INTENT_STORAGE_FILE,
  CALENDAR_INVITE_INTENT_STORAGE_SLUG,
  isCalendarInviteResourceId,
  normalizeCalendarInviteIntentStore,
  type CalendarInviteIntent,
  type CalendarInviteResponse,
} from '@purescience/platform-ui/bridge/calendarInviteIntent'
import type { ResourceOpenEvent } from '@purescience/platform-ui/bridge/types'
import {
  calendarInviteIntentFromIcsFile,
  isIcsFilePath,
  parseIcsFileInvite,
} from '../lib/icsFileInvite'
import { intentStoreWithoutKey } from '../lib/intentConsumption'
import { Button } from '../ui/Button'
import { isPersonGesture, releaseButton } from '@purescience/platform-ui/release/gesture'
import { CALENDAR_SCOPES } from '@purescience/platform-ui/bridge/googleAuth'
import { ProviderConnection } from '@purescience/platform-ui/components/common/connections/ProviderConnection.js'
import { PlatformIcon } from '@purescience/platform-ui/components/chrome/PlatformIcon'
import { SegmentedControl } from '@purescience/platform-ui/components/common/buttons/SegmentedControl'
import { Badge } from '@purescience/platform-ui/components/common/feedback/Badge'
import { openExternalUrl } from '@purescience/platform-ui/bridge/os.mjs'
import { eventMeetingUrl, eventDescriptionSegments, eventLinkLabel } from '../lib/eventLinks'
import { openMeetingForEvent, teamCalendar, teamCalendarOffered } from '../bridge/platformBridge'
import { EmptyState } from '@purescience/platform-ui/components/common/feedback/EmptyState'
import { generateIcsEventExport } from '@purescience/platform-ui/ics/generateIcs'
import {
  cancelNotification,
  scheduleNotification,
} from '@purescience/platform-ui/bridge/notifications'
import {
  fetchGoogleCredentialStatus,
  GOOGLE_CREDENTIAL_ID,
  isStandaloneDevMode,
  networkFetch,
  recordOperation,
  saveTextFile,
  type OAuthCredentialStatus,
} from '../bridge/platformBridge'
import { mergeGoogleSnapshot } from '../hooks/usePureCalendarBoot'
import { useTeamCalendar } from '../hooks/useTeamCalendar'
import { firstFreeTime, isTeamCalendarId, isTeamEvent, teamResponse, teamServerId, teammateId } from '../lib/teamCalendar'
import { TeammatePicker } from './TeammatePicker'
import { useTeamAvailabilityShare } from '../hooks/useTeamAvailabilityShare'
import { useTeamDates } from '../hooks/useTeamDates'
import { useCalendarStorePersistence } from '../hooks/useCalendarStorePersistence'
import { mergeCalendarPushResult } from '../lib/calendarSync'
import {
  syncAgentStore,
  setAgentStoreDispatch,
  setMeetingSources,
} from '../agents/handlers'
import { MeetingTimeFinder } from './MeetingTimeFinder'
import { DeskLeftRail } from './DeskLeftRail'
import { MultiZoneHeaderSpacer, MultiZoneTimeRail, totalTimeRailWidth } from './MultiZoneTimeRail'
import { EventTimeZoneStrip } from './EventTimeZoneStrip'
import { ShareAvailabilityBar } from './ShareAvailabilityBar'
import { SchedulingLinksPanel } from './SchedulingLinksPanel'
import { CommandPalette } from './CommandPalette'
import { AutoTimeblockPanel } from './AutoTimeblockPanel'
import { NlpQuickAddBar } from './NlpQuickAddBar'
import {
  commitApprovedTimeblocks,
  DEFAULT_AUTO_TIMEBLOCK_CONFIG,
  envelopeToTimeblockRequest,
  generateAutoTimeblockPlan,
  normalizeCrossAppProposals,
  openStoreTasksToRequests,
  proposalOverlapsLiveEvents,
  proposedTimeblockToDraftEvent,
  rejectProposedTimeblock,
  resolveTimeblockCalendarId,
  undoAcceptedTimeblockBatch,
  type AcceptedTimeblockBatch,
  type AutoTimeblockConfig,
  type AutoTimeblockPlan,
  type CrossAppProposalItem,
  type TimeblockRequest,
  type UnschedulableQuickAction,
} from '../lib/autoTimeblock'
import { getSharedProposalBus } from '../lib/proposalBus'
import {
  buildEventFromParsedNlp,
  type ParsedNlpEvent,
} from '../lib/nlpEventParser'
import { useSchedulingLinks } from '../hooks/useSchedulingLinks'
import { openPureMailCompose, utf8ToBase64 } from '../lib/schedulingClient'
import { formatProposedSlotsText } from '../lib/overlapMatrix'
import { timeZoneDisplayLabel, timeZoneShortCode } from '../lib/timeZoneDirectory'
import type { CandidateSlot, ProposedSlot } from '../types'
import { withMeetingDraft } from '../lib/meetingTimes'
import type { TeamBusyReader } from '../lib/meetingAvailability'
import { refreshOwnerCalendar } from '../lib/meetingOwnerRefresh'
import type { OwnerCalendarRead } from '../lib/meetingTimes'
import {
  mergeIcsFeedEvents,
  parseIcsFeed,
  pruneIcsFeeds,
} from '../lib/icsFeed'
import { calendarCommandForKey } from '../lib/calendarCommands'
import {
  allDayEventPatch,
  allDayEventsInRange,
  allDayInclusiveEndDateKey,
  allDayRangeFromInclusiveDates,
  applyRecurringEventEdit,
  calendarSyncSummary,
  canEditCalendarEvent,
  createDraftEvent,
  createEventFromCalendarDraftIntent,
  dateKeyInTimeZone,
  dateTimeLocalToIsoInTimeZone,
  dateTimeLocalValueInTimeZone,
  duplicateEvent,
  editableCalendars,
  formatDayInTimeZone,
  formatEventAttendeesText,
  formatEventReminderMinutes,
  firstEditableCalendarId,
  ensureLocalCalendar,
  isLocalCalendar,
  isValidTimeZone,
  formatTimeInTimeZone,
  instantFromZonedWallTime,
  isAvailableWallTime,
  moveEvent,
  normalizeAvailabilitySettings,
  parseEventAttendeesText,
  parseEventBoundMs,
  parseEventReminderMinutes,
  quickAddCalendarEvent,
  recoverCalendarEventSync,
  recoverCalendarTaskSync,
  recurrenceBaseEventId,
  recurringEditResultId,
  clearDemoData,
  computeEventReminders,
  keepDemoData,
  removeEventWithTombstone,
  removeRecurringEventOccurrence,
  resolveRsvpAttendee,
  retryCalendarSyncFailures,
  type RecurrenceEditScope,
  resolveCalendarTimeZone,
  searchCalendarStore,
  addLocalCalendar,
  removeCalendar,
  setCalendarVisibility,
  undoCalendarEventChange,
  updateCalendar,
  updateCalendarTask,
  isDraftEvent,
  upsertInviteEvent,
  upsertMirroredInviteEvent,
  visibleCalendarEvents,
  visibleScheduledTasks,
  weekRange,
} from '../lib/calendarModel'
import type { CalendarEventUndo } from '../lib/calendarModel'
import { readableAccentColor } from '../lib/calendarColors'
import { describeRecurrenceRule } from '../lib/googleRecurrence'
import { exportStoreToIcs, importIcsIntoStore, type IcsImportSummary } from '../lib/icsExchange'
import { GOOGLE_FUTURE_WINDOW_MS, parseGoogleEventLocalId } from '../lib/googleCalendarProvider'
import { setGoogleCalendarPreferences } from '../lib/googleCalendarPreferences'
import {
  GRID_Z_DRAGGING_EVENT,
  GRID_Z_EVENT,
  GRID_Z_NOW_MARKER,
  GRID_Z_RESIZE_HANDLE,
  GRID_Z_STICKY_HEADER,
} from '../lib/gridLayers'
import {
  labelForIcsFeedUrl,
  parseCalendarAddress,
  parseIcsFeedUrl,
} from '../lib/calendarAddress'
import type {
  BusyStatus,
  Calendar,
  CalendarEvent,
  CalendarProvider,
  CalendarStore,
  CalendarTask,
  CalendarView,
  EventAttendee,
  EventStatus,
  RecurrenceRule,
} from '../types'
import { calendarRefs, eventRefs } from '../lib/agentRefs'
import {
  compactAgendaDays,
  compactAgendaRange,
  compactAgendaTitle,
  compactIgnoresCommand,
} from '../lib/compactAgenda'
import { useBackgroundWork } from '../hooks/useBackgroundWork'
import { useCompactInRoom } from '../hooks/useCompactInRoom'
import { useHeldCommand } from '@purescience/platform-ui/bridge/react/heldCommand'
import { describeQuickEvent, readHeldView, readJoin } from '../lib/heldCalendar'

interface PendingCalendarDraft {
  intent: CalendarDraftIntent
  title: string
  description: string
  calendarId: string
  startsAt: string
  endsAt: string
}

interface PendingCalendarInvite {
  intent: CalendarInviteIntent
  title: string
  description: string
  calendarId: string
  response: CalendarInviteResponse
}

function calendarResourcePath(path: string): string {
  const prefix = 'purescience://calendar/'
  return path.startsWith(prefix) ? path.slice(prefix.length) : path
}

interface GridDraftSelection {
  dayKey: string
  pointerId: number
  startMinutes: number
  endMinutes: number
}

interface EventResizeState {
  dayKey: string
  edge: 'start' | 'end'
  eventId: string
  originalEvent: CalendarEvent
  originalStartMinutes: number
  originalEndMinutes: number
  pointerId: number
}

interface EventDragState {
  dayKey: string
  eventId: string
  moved: boolean
  originalEvent: CalendarEvent
  pointerId: number
  pointerOffsetMinutes: number
  startClientX: number
  startClientY: number
  targetDayKey: string
}

interface TimedItemLayout {
  compact: boolean
  event?: CalendarEvent
  style: CSSProperties
  task?: CalendarTask
  type: 'event' | 'task'
}

const EVENT_CATEGORY_COLORS = {
  work: '#3F7F59',
  focus: '#9B6B3E',
  personal: '#7A5A8E',
  tasks: '#A56A2D',
  fallback: '#6F6A5A',
} as const

const FALLBACK_EVENT_CATEGORY_SEQUENCE = [
  EVENT_CATEGORY_COLORS.work,
  EVENT_CATEGORY_COLORS.focus,
  EVENT_CATEGORY_COLORS.personal,
  '#8A4E62',
  '#5F7B4B',
  '#7A6848',
] as const

function stableCategoryIndex(value: string): number {
  return Array.from(value).reduce(
    (total, character) => total + character.charCodeAt(0),
    0,
  )
}

function calendarCategoryColor(
  calendar?: Pick<Calendar, 'id' | 'name' | 'color'> | null,
): string {
  if (!calendar) return EVENT_CATEGORY_COLORS.fallback
  // The calendar's OWN colour comes first — that is what distinguishes
  // one Google calendar's events from another's. Only a calendar with no
  // usable colour falls through to the keyword/hash palette.
  if (calendar.color) {
    const accent = readableAccentColor(calendar.color)
    if (accent) return accent
  }
  const key = `${calendar.id} ${calendar.name}`.toLowerCase()
  if (key.includes('work')) return EVENT_CATEGORY_COLORS.work
  if (key.includes('focus')) return EVENT_CATEGORY_COLORS.focus
  if (key.includes('personal')) return EVENT_CATEGORY_COLORS.personal
  return FALLBACK_EVENT_CATEGORY_SEQUENCE[
    stableCategoryIndex(key) % FALLBACK_EVENT_CATEGORY_SEQUENCE.length
  ]
}

const DAY_START_HOUR = 0
const DAY_END_HOUR = 24
const SNAP_MINUTES = 15
const MIN_EVENT_MINUTES = 15
const DEFAULT_CLICK_MINUTES = 30
const HOUR_HEIGHT = 56


interface CalendarProviderOption {
  id: string
  title: string
  description: string
  meta: string
  badge: string
  defaults: string
}

/**
 * Exactly the ways a calendar can actually be added, and nothing else.
 *
 * This list used to advertise iCloud, Outlook, CalDAV, Microsoft 365 and a
 * bring-your-own Google client. None of them were reachable: the add-calendar
 * flow has only ever had three modes, and those five ids were never read by
 * any code. Meanwhile "On this device" — which does work — was missing from
 * the list entirely. A catalogue that names connectors you cannot pick is
 * worse than a short one: every entry reads as a promise.
 *
 * iCloud and Outlook are not gone, they were never separate. Both publish
 * ordinary webcal/ICS links, which the feed option below takes.
 */
const CALENDAR_PROVIDER_OPTIONS: CalendarProviderOption[] = [
  {
    id: 'google',
    title: 'Google Calendar',
    description:
      'Best live path. Sign in through Google, sync events, and keep events editable.',
    meta: 'Browser sign-in · editable events',
    badge: 'works now',
    defaults:
      'Uses a desktop OAuth client with PKCE and Google Calendar scopes. Public client settings are shared with PureMail; tokens stay in the shell vault.',
  },
  {
    id: 'ics',
    title: 'ICS or webcal feed',
    description:
      'Subscribe to a read-only published calendar — including iCloud and Outlook, which both publish ordinary webcal links.',
    meta: 'Read-only · no password',
    badge: 'works now',
    defaults:
      'Accepts HTTPS .ics URLs and webcal links from Google, iCloud, Outlook, Fastmail, Nextcloud, and most hosted calendars. Feeds are read-only and can lag by provider.',
  },
  {
    id: 'local',
    title: 'On this device',
    description:
      'A calendar kept in your workspace. Nothing to sign in to, and events are yours to edit.',
    meta: 'Local · editable',
    badge: 'works now',
    defaults:
      'Stored with the rest of your workspace data. Nothing leaves the machine and no provider can rate-limit it.',
  },
]

function calendarHandoffErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (/Missing permission "filesystem"/i.test(message)) {
    return 'Calendar handoff permission is missing. Restart PureDesktop after enabling filesystem permission for PureMail and PureCalendar.'
  }
  return message || 'Could not load calendar handoff.'
}

/**
 * Deletes ONE consumed invite intent from the shared intent file. Mail keeps
 * adding intents to the same keyed map concurrently, so this re-reads the
 * file immediately before writing and removes only the consumed key —
 * writing back the map captured at consume time could silently drop intents
 * mail added in between. Best-effort: if the removal fails, the intent is
 * offered again on the next open, and `upsertInviteEvent` dedups by UID.
 */
async function removeConsumedInviteIntent(resourceId: string): Promise<void> {
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = (await bridge.call(
        PLATFORM_BRIDGE_METHODS.STORAGE_READ_JSON,
        [
          {
            appSlug: CALENDAR_INVITE_INTENT_STORAGE_SLUG,
            fileName: CALENDAR_INVITE_INTENT_STORAGE_FILE,
          },
        ],
      )) as { value?: unknown; version?: string | null } | null
      const fresh = normalizeCalendarInviteIntentStore(result?.value)
      if (!(resourceId in fresh.intents)) return
      // Applied only if the file is still as read: Mail may have added an intent since.
      const written = (await bridge.call(PLATFORM_BRIDGE_METHODS.STORAGE_WRITE_JSON, [
        {
          appSlug: CALENDAR_INVITE_INTENT_STORAGE_SLUG,
          fileName: CALENDAR_INVITE_INTENT_STORAGE_FILE,
          value: intentStoreWithoutKey(fresh, resourceId),
          ...(result?.version !== undefined ? { ifMatch: result.version } : {}),
        },
      ])) as { conflict?: boolean } | null
      if (!written?.conflict) return
    }
  } catch {
    // Cleanup only — the intent stays until a later consume removes it.
  }
}


/**
 * Marks an element for the platform chrome stylesheet (theme/chromeCss in
 * @purescience/platform-ui): sidebars, rows, section labels, meta, fields,
 * toolbars and list rows get their measures, faces and theme colours from
 * the --pure-chrome-* tokens, so nothing here restates a width or a grey.
 * Typed loosely on purpose: styled-components' attrs rejects data-* literals.
 */
const chrome = (
  kind: string,
  extra: Record<string, string> = {},
): Record<string, string> => ({ 'data-chrome': kind, ...extra })

const Root = styled.div`
  /* The app's palette, read from the platform chrome tokens so light and
     dark are the same room lit differently. */
  --app-primary-fill: var(--pure-chrome-accent);
  --calendar-accent-fill: var(--pure-chrome-accent);
  --calendar-accent-hover: var(--app-text, var(--pure-chrome-accent));
  --calendar-bg: var(--platform-colors-bg);
  --calendar-ink: var(--platform-colors-text);
  --calendar-ink-faint: var(--pure-chrome-muted);
  --calendar-page: var(--pure-chrome-paper);
  --calendar-surface: var(--platform-colors-surface);
  --calendar-surface-muted: var(--pure-chrome-well);
  --calendar-time-gutter-width: 76px;
  --calendar-grid-line: var(--pure-chrome-line);
  --calendar-grid-line-strong: var(--platform-colors-border-strong);
  /* Today is marked by its heading in Calendar's colour, never a tinted column. */
  --calendar-today-bg: var(--calendar-bg);
  --calendar-today-text: var(--calendar-accent-fill);
  --calendar-time-rule: color-mix(
    in srgb,
    var(--calendar-grid-line-strong) 76%,
    transparent
  );
  --calendar-time-rule-soft: color-mix(
    in srgb,
    var(--calendar-grid-line) 42%,
    transparent
  );
  --calendar-draft-stripe: var(--platform-colors-divider);
  --calendar-unavailable-bg: color-mix(
    in srgb,
    var(--platform-colors-text) 2.5%,
    transparent
  );
  --calendar-danger: var(--platform-colors-danger);
  /* Accent-filled controls: the chrome relights the accent for dusk and
     pairs it with its own ink, so the fill reads in both themes. */
  --platform-colors-text-on-accent: var(--pure-chrome-on-accent);

  display: flex;
  flex-direction: row;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--calendar-bg);
  color: var(--platform-colors-text);

  /* Narrow: the side panels (navigator, calendars, finder, booking links) lie over the calendar instead of squeezing it. */
  @media (max-width: 768px) {
    position: relative;
  }

  /* The phone layout: a slimmer hour gutter so seven days fit 390px, and nothing wider than the window. */
  &[data-mobile-layout] {
    --calendar-time-gutter-width: 48px;
    max-width: 100vw;
  }

  && [role='group'][aria-label='Calendar view'] {
    border-color: var(--calendar-grid-line);
    background: var(--calendar-surface);
  }

  && [role='group'][aria-label='Calendar view'] button {
    position: relative;
    color: var(--platform-colors-text-secondary);
  }

  /* The open view has the shared selected look (hairline round a faint ground, words ink); never an under-bar. */
  && [role='group'][aria-label='Calendar view'] button[aria-pressed='true'] {
    background: var(--p-chosen);
    box-shadow: var(--p-chosen-edge);
    color: var(--platform-colors-text);
    font-weight: 600;
  }

  [data-platform-theme='dark'] & {
    --calendar-time-rule: color-mix(
      in srgb,
      var(--platform-colors-border) 82%,
      transparent
    );
    --calendar-time-rule-soft: color-mix(
      in srgb,
      var(--platform-colors-border) 46%,
      transparent
    );
    --calendar-unavailable-bg: color-mix(
      in srgb,
      var(--platform-colors-text) 4%,
      transparent
    );
  }
`

const Main = styled.main`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--calendar-bg);
`

/* ── The phone layout: one 48px bar on top, the view switch at the foot, events in a bottom sheet ── */

/** The only chrome on a phone: range title, Prev / Today / Next, New. 48px tall, never wraps. */
const MobileBar = styled.header`
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  box-sizing: border-box;
  height: 48px;
  min-width: 0;
  padding: 2px 8px 2px 12px;
  border-bottom: 1px solid var(--pure-chrome-line);
  background: var(--pure-chrome-bar);
  color: var(--calendar-ink);
`

const MobileBarTitle = styled.h1`
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;

  span {
    color: var(--platform-colors-text-secondary);
    font-weight: 500;
  }
`

const mobileTap = `
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  box-sizing: border-box;
  min-width: 44px;
  height: 44px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  &:focus-visible {
    outline: 2px solid var(--platform-colors-focus);
    outline-offset: -2px;
  }
`

const MobileBarButton = styled.button`
  ${mobileTap}
  background: transparent;
  color: var(--calendar-ink);

  &:active {
    background: var(--calendar-surface-muted);
  }
`

const MobileNewButton = styled.button`
  ${mobileTap}
  margin-left: 2px;
  padding: 0 12px;
  background: var(--calendar-accent-fill);
  color: var(--platform-colors-text-on-accent);

  &:active {
    filter: brightness(0.92);
  }

  @media (max-width: 359px) {
    padding: 0;

    span {
      display: none;
    }
  }
`

/** Agenda / Day / Week / Month, one tap each, at the foot where a thumb is. Same weight on every option: no jump. */
const MobileViewSwitch = styled.div`
  display: grid;
  flex: none;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  box-sizing: border-box;
  min-width: 0;
  padding: 4px 8px calc(4px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--pure-chrome-line);
  background: var(--pure-chrome-bar);
`

const MobileViewOption = styled.button`
  ${mobileTap}
  min-width: 0;
  padding: 0 4px;
  background: transparent;
  color: var(--platform-colors-text-secondary);
  font-size: 13px;
  font-weight: 600;

  &[aria-pressed='true'] {
    background: var(--p-chosen, var(--calendar-surface-muted));
    box-shadow: var(--p-chosen-edge, inset 0 0 0 1px var(--calendar-grid-line));
    color: var(--calendar-ink);
  }
`

/** The event sheet's foot: Edit, Delete and Close, each a full 44px. */
const MobileSheetActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  box-sizing: border-box;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--platform-colors-border);
  background: var(--platform-colors-surface, Canvas);

  > * {
    flex: 1 1 0;
  }

  select {
    flex: 1 1 100%;
    min-height: 44px;
    font-size: 16px;
  }
`

const MobileSheetButton = styled.button<{ $tone?: 'primary' | 'danger' }>`
  ${mobileTap}
  min-width: 0;
  border: 1px solid
    ${({ $tone }) =>
      $tone === 'primary'
        ? 'var(--calendar-accent-fill)'
        : $tone === 'danger'
          ? 'var(--calendar-danger)'
          : 'var(--platform-colors-border)'};
  background: ${({ $tone }) =>
    $tone === 'primary' ? 'var(--calendar-accent-fill)' : 'var(--platform-colors-surface, Canvas)'};
  color: ${({ $tone }) =>
    $tone === 'primary'
      ? 'var(--platform-colors-text-on-accent)'
      : $tone === 'danger'
        ? 'var(--calendar-danger)'
        : 'var(--calendar-ink)'};

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`

const DetailsOverlayBackdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 22;
  display: grid;
  place-items: center;
  padding: 28px;
  background: rgb(18 22 28 / 0.26);
  backdrop-filter: blur(8px);

  @media (max-width: 768px) {
    padding: 12px;
  }

  /* The phone: a bottom sheet, full width, rising from the foot. */
  &[data-mobile-sheet] {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 0;
  }
`

const DetailsOverlay = styled.section`
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  /* One column that never grows past the sheet: an implicit auto track sizes
     to its widest control's min-content and pushes the form past the edge. */
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  width: min(960px, calc(100vw - 56px));
  max-height: min(820px, calc(100vh - 56px));
  overflow: hidden;
  border: 1px solid
    color-mix(in srgb, var(--platform-colors-border) 82%, transparent);
  border-radius: var(--pure-chrome-radius, 3px);
  /* Canvas is the system surface colour, so this follows
     light/dark even when the shell's tokens are absent. A dense glass surface
     keeps the event readable above the blurred calendar. */
  background: color-mix(in srgb, var(--platform-colors-surface, Canvas) 96%, transparent);
  backdrop-filter: blur(24px) saturate(115%);
  color: var(--platform-colors-text, CanvasText);
  box-shadow: 0 24px 80px rgb(0 0 0 / 0.26);

  @media (max-width: 768px) {
    width: calc(100vw - 24px);
    max-height: calc(100dvh - 24px);
  }

  &&[data-mobile-sheet] {
    grid-template-rows: auto minmax(0, 1fr) auto;
    box-sizing: border-box;
    width: 100%;
    max-width: 100%;
    max-height: calc(100dvh - 24px);
    border-width: 1px 0 0;
    border-radius: 12px 12px 0 0;
    background: var(--platform-colors-surface, Canvas);
    backdrop-filter: none;
    box-shadow: 0 -8px 32px rgb(0 0 0 / 0.22);
  }

  /* The grab handle: says "sheet" at a glance. */
  &&[data-mobile-sheet]::before {
    content: '';
    position: absolute;
    top: 6px;
    left: 50%;
    width: 36px;
    height: 4px;
    margin-left: -18px;
    border-radius: 2px;
    background: var(--platform-colors-border-strong, var(--platform-colors-border));
  }
  &&[data-mobile-sheet] {
    position: relative;
  }

  &[data-mobile-sheet] > :first-child {
    gap: 8px;
    padding: 18px 8px 8px 16px;
  }
  &[data-mobile-sheet] > :first-child h1 {
    overflow: hidden;
    font-size: 17px;
    line-height: 1.3;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  &[data-mobile-sheet] > :first-child button {
    min-width: 44px;
    height: 44px;
  }
  &[data-mobile-sheet] > :nth-child(2) {
    padding: 12px 16px 16px;
  }
  &[data-mobile-sheet] > :nth-child(2) > div {
    padding: 0;
  }
`

const DetailsOverlayHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  min-width: 0;
  padding: 18px 22px;
  border-bottom: 1px solid var(--platform-colors-border);
  background: color-mix(
    in srgb,
    var(--platform-colors-surface) 88%,
    var(--calendar-surface-muted) 12%
  );
`

const DetailsHeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
`

const DetailsSaveButton = styled.button`
  flex: none;
  height: var(--pure-chrome-control-height);
  padding: 0 12px;
  border: 1px solid var(--calendar-accent-fill);
  background: var(--calendar-accent-fill);
  color: var(--platform-colors-text-on-accent);
  font: inherit;
  font-size: var(--platform-typography-font-size-sm, 13px);
  font-weight: 500;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--calendar-accent-hover);
    background: var(--calendar-accent-hover);
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`

/**
 * The family's slim status band at the foot of the window: save state, sync
 * recency and a count, in one upright mono line. Pending reads as attention;
 * at rest it stays quiet.
 */
/**
 * The family's slim status band at the foot of the window: save state, sync
 * recency and a count, in one upright mono line. Pending reads as attention;
 * at rest it stays quiet.
 */
const StatusBand = styled.footer.attrs(chrome('meta'))`
  display: flex;
  flex: none;
  align-items: center;
  gap: 14px;
  min-width: 0;
  padding: 6px var(--pure-chrome-inset);
  border-top: 1px solid var(--pure-chrome-line);
  background: var(--pure-chrome-bar);
`

const StatusBandItem = styled.span<{ $tone: 'pending' | 'rest' }>`
  overflow: hidden;
  text-overflow: ellipsis;
  color: ${({ $tone }) =>
    $tone === 'pending'
      ? 'var(--platform-colors-semantic-orange-text, #7a5114)'
      : 'inherit'};
`

const DetailsCloseButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--pure-chrome-control-height);
  height: var(--pure-chrome-control-height);
  flex: 0 0 auto;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--platform-colors-text-secondary);
  cursor: pointer;

  &:hover {
    background: var(--platform-colors-surface-hover);
    color: var(--platform-colors-text);
  }

  &:focus-visible {
    outline: 1px solid var(--platform-colors-focus);
    outline-offset: 2px;
  }
`

const DetailsHeaderCopy = styled.div`
  min-width: 0;
`

const DetailsOverlayBody = styled.div`
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  min-height: 0;
  overflow: auto;
  padding: 22px;
  background: transparent;

  @media (max-width: 480px) {
    padding: 12px;
  }
`

const DetailsPanel = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: 18px;
  padding: 18px;
  border: 0;
  border-radius: var(--platform-radius-sm);
  background: transparent;
`

const DetailsEventGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(280px, 0.75fr);
  gap: 18px;
  align-items: start;
  min-width: 0;

  > * {
    min-width: 0;
  }

  @media (max-width: 900px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const DetailsFormGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  min-width: 0;

  > * {
    min-width: 0;
  }

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
`

const DetailsFullWidth = styled.div`
  grid-column: 1 / -1;
  min-width: 0;
`

const DetailsSummaryPanel = styled.aside`
  display: grid;
  gap: 14px;
  /* A grid item's default min-width is its content, so one long token — an
     IMAP thread id, a conference URL — pushes the panel past the dialog
     instead of wrapping inside it. */
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--calendar-grid-line);
  border-radius: var(--platform-radius-sm);
  background: color-mix(
    in srgb,
    var(--calendar-surface-muted) 72%,
    var(--platform-colors-surface) 28%
  );
`

const DetailsMetaList = styled.div`
  display: grid;
  gap: 10px;
  min-width: 0;
  color: var(--platform-colors-text-secondary);
  font-size: var(--platform-typography-font-size-sm);
  line-height: 1.45;
  /* Ids and links here are opaque runs with nowhere to break: let them
     break anywhere rather than run out of the panel. */
  overflow-wrap: anywhere;

  > * {
    min-width: 0;
  }
`

const DetailsBadgeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const DetailsActionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
`

/* ── Event read view: the important facts first, links live, edit behind a button ── */
const EventReadTitle = styled.h2`
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--calendar-ink, var(--platform-colors-text));
`

const EventReadWhen = styled.div`
  font-size: 14px;
  color: var(--platform-colors-text);
`

const EventReadSubWhen = styled.div`
  margin-top: 2px;
  font-size: var(--platform-typography-font-size-sm);
  color: var(--platform-colors-text-secondary);
`

const EventReadBadgeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 12px 0 0;
`

const EventReadFacts = styled.dl`
  display: grid;
  grid-template-columns: minmax(88px, max-content) 1fr;
  gap: 14px 20px;
  margin: 24px 0;
  padding: 20px 0;
  border-block: 1px solid var(--platform-colors-border);
  @media (max-width: 600px) { grid-template-columns: 1fr; gap: 6px; dd { margin-bottom: 10px; } }

  dt {
    color: var(--platform-colors-text-secondary);
    font-size: var(--platform-typography-font-size-xs);
    font-family: var(--platform-typography-font-family);
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding-top: 2px;
  }
  dd {
    margin: 0;
    min-width: 0;
    font-size: 13.5px;
    color: var(--platform-colors-text);
    overflow-wrap: break-word;
  }
`

const EventReadDescription = styled.div`
  margin: 16px 0 0;
  padding: 12px 14px;
  border: 1px solid var(--calendar-grid-line);
  border-radius: var(--pure-chrome-radius, 3px);
  background: var(--calendar-surface, var(--platform-colors-surface));
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--platform-colors-text);
  white-space: pre-wrap;
  overflow-wrap: break-word;
  max-width: 100%;

  a {
    color: var(--platform-colors-info, #0b57d0);
    text-decoration: underline;
    text-underline-offset: 0.16em;
    word-break: break-word;
  }
`

const EventReadRsvp = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;

  select {
    max-width: 220px;
  }
`

const EventJoinRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0 0;
`

/**
 * The event overlay's default face: what you opened the event to find —
 * when, where, how to join, who's coming — as text with live links, not a
 * wall of form fields. Editing (behind the Edit button) reveals the form.
 */
function EventReadBody({
  event,
  calendar,
  timeZone,
  secondaryTimeZone,
  outsideAvailability,
  rsvpAttendee,
  readOnly,
  readOnlyReason,
  onRsvp,
  rsvpBusy,
  onOpenMail,
}: {
  event: CalendarEvent
  calendar: Calendar
  timeZone: string
  secondaryTimeZone?: string | null
  outsideAvailability: boolean
  rsvpAttendee: EventAttendee | undefined
  readOnly: boolean
  readOnlyReason?: string | null
  rsvpBusy: boolean
  onOpenMail?: () => void
  onRsvp: (response: EventAttendee['response'], email?: string) => void
}): React.ReactElement {
  const when = formatEventWhen(event, timeZone)
  const secondaryWhen =
    !event.allDay && secondaryTimeZone && secondaryTimeZone !== timeZone
      ? `${formatEventWhen(event, secondaryTimeZone)} · ${secondaryTimeZone}`
      : null
  const repeat = event.recurrenceRule
    ? describeRecurrenceRule(event.recurrenceRule, { timeZone })
    : null
  const joinUrl = eventMeetingUrl(event)
  let joinHostname = joinUrl ?? ''
  if (joinUrl) {
    try {
      joinHostname = new URL(joinUrl).hostname
    } catch {
      joinHostname = joinUrl
    }
  }
  const reminder = formatEventReminderMinutes(event.reminders)
  const attendees = event.attendees
    .map(attendee => attendee.name || attendee.email)
    .filter(Boolean)

  return (
    <div>
      <EventReadTitle>{event.title || 'Untitled event'}</EventReadTitle>
      <EventReadWhen>{when}{!event.allDay && ` · ${timeZone}`}</EventReadWhen>
      {secondaryWhen && <EventReadSubWhen>{secondaryWhen}</EventReadSubWhen>}
      {(repeat || outsideAvailability) && (
        <EventReadSubWhen>
          {[repeat, outsideAvailability ? 'Outside available hours' : null]
            .filter(Boolean)
            .join(' · ')}
        </EventReadSubWhen>
      )}

      <EventReadBadgeRow>
        <Badge tone="accent">{calendar.name}</Badge>
        {(calendar.readOnly || readOnly) && (
          <Badge tone="neutral">{readOnlyReason ?? 'read-only'}</Badge>
        )}
        {event.status !== 'confirmed' && (
          <Badge tone="neutral">{event.status}</Badge>
        )}
        {event.lifecycle === 'draft' && !event.externalUid && <Badge tone="neutral">draft</Badge>}
      </EventReadBadgeRow>

      {joinUrl && (
        <EventJoinRow>
          <Button
            size="sm"
            variant="primary"
            onClick={() => void openExternalUrl(joinUrl)}
          >
            Join
          </Button>
        </EventJoinRow>
      )}

      {event.status !== 'cancelled' && (onOpenMail ? (
        <EventReadRsvp>
          <Button size="sm" variant="ghost" onClick={onOpenMail}>Respond in Mail</Button>
          <EventReadSubWhen>Send your response to the organizer from the original invitation.</EventReadSubWhen>
        </EventReadRsvp>
      ) : rsvpAttendee && (parseGoogleEventLocalId(event.id) || teamServerId(event.id)) && (
        <EventReadRsvp aria-busy={rsvpBusy}>
          <Kicker>{teamServerId(event.id) ? 'Are you going?' : 'Your response'}</Kicker>
          {(['accepted', 'tentative', 'declined'] as const).map(response => (
            <Button key={response} size="sm"
              variant={rsvpAttendee.response === response ? 'primary' : 'ghost'}
              disabled={(readOnly && !teamServerId(event.id)) || rsvpBusy}
              onClick={() => onRsvp(response, rsvpAttendee.email)}>
              {teamServerId(event.id)
                ? response === 'accepted' ? 'Yes' : response === 'tentative' ? 'Maybe' : 'No'
                : response === 'accepted' ? 'Accept' : response === 'tentative' ? 'Maybe' : 'Decline'}
            </Button>
          ))}
          {rsvpBusy && <span role="status">Sending response…</span>}
        </EventReadRsvp>
      ))}

      <EventReadFacts>
        {event.location?.trim() && (
          <>
            <dt>Location</dt>
            <dd>{event.location}</dd>
          </>
        )}
        {joinUrl && (
          <>
            <dt>Join link</dt>
            <dd>
              <a
                href={joinUrl}
                onClick={anchorEvent => {
                  anchorEvent.preventDefault()
                  void openExternalUrl(joinUrl)
                }}
              >
                {joinHostname}
              </a>
            </dd>
          </>
        )}
        {attendees.length > 0 && (
          <>
            <dt>Attendees</dt>
            <dd style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {event.attendees.map(attendee => <Badge key={attendee.email} tone="neutral">
                {teamServerId(event.id)
                  ? `${attendee.email === rsvpAttendee?.email ? 'You' : attendee.name} · ${attendee.response === 'accepted' ? 'going' : attendee.response === 'declined' ? 'not going' : attendee.response === 'tentative' ? 'maybe' : 'asked'}`
                  : <>{attendee.name || attendee.email} · {attendee.response === 'needsAction' ? 'Awaiting reply' : attendee.response}</>}
              </Badge>)}
            </dd>
          </>
        )}
        {reminder && (
          <>
            <dt>Reminder</dt>
            <dd>{reminder} minutes before</dd>
          </>
        )}
      </EventReadFacts>

      {event.description.trim() && (
        <EventReadDescription>
          {eventDescriptionSegments(event.description).map((segment, index) =>
            segment.type === 'link' ? (
              <a
                key={index}
                href={segment.href}
                title={segment.href}
                onClick={anchorEvent => {
                  if (segment.href?.startsWith('mailto:')) return
                  anchorEvent.preventDefault()
                  void openExternalUrl(segment.href ?? segment.value)
                }}
              >
                {eventLinkLabel(segment)}
              </a>
            ) : (
              <span key={index}>{segment.value}</span>
            ),
          )}
        </EventReadDescription>
      )}
    </div>
  )
}

/** The calendars column: the platform sidebar, slid in beside the grid. */
const CalendarDrawer = styled.aside.attrs(chrome('sidebar'))`
  order: -1;
  height: 100%;
  box-shadow: 18px 0 34px rgb(0 0 0 / 0.12);

  @media (max-width: 768px) {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 21;
    width: min(340px, calc(100% - 32px));
    max-width: none;
    overflow-y: auto;
  }
`

const DrawerHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px var(--pure-chrome-inset);
  border-bottom: 1px solid var(--pure-chrome-line);
`

const Section = styled.section`
  padding: 16px var(--pure-chrome-inset);
  border-bottom: 1px solid var(--pure-chrome-line);
`

/** A section label: mono, tracked, uppercase — the platform's. */
const Kicker = styled.div`
  color: var(--pure-chrome-muted);
  font-family: var(--platform-typography-font-family);
  font-size: var(--pure-chrome-label-size);
  font-weight: 500;
  letter-spacing: var(--pure-chrome-label-tracking);
  text-transform: uppercase;
`

const Header = styled.header`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding: 12px var(--pure-chrome-inset) 8px;
  border-bottom: 1px solid var(--pure-chrome-line);
  background: var(--pure-chrome-bar);

  @media (max-width: 720px) {
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
  }
`

const Title = styled.h1`
  margin: 0;
  font-size: 21px;
  letter-spacing: 0;
`

const HeaderTitleRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 10px;
  white-space: nowrap;
`

const HeaderYear = styled.span`
  color: var(--platform-colors-text-secondary);
  font-size: 22px;
  font-weight: 700;
`



const Toolbar = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  padding: 8px var(--pure-chrome-inset) 9px;
  border-bottom: 1px solid var(--pure-chrome-line);
  background: var(--pure-chrome-bar);

  /* Three centred columns need this much room; narrower, the groups take rows so they never print over each other. */
  @media (max-width: 1100px) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;

    > :nth-child(2) {
      justify-content: flex-start;
    }

    > :last-child {
      flex: 1 1 180px;
    }
  }
`

const ToolbarGroup = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;

  &:nth-child(2) {
    justify-content: center;
  }

  &:last-child {
    justify-content: flex-end;
  }
`

const SearchBox = styled.div`
  position: relative;
  width: min(280px, 100%);
`

const SearchInput = styled.input.attrs(chrome('field'))`
  width: 100%;
`

const SearchResults = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 18;
  display: grid;
  gap: 4px;
  width: min(360px, 88vw);
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--platform-colors-border);
  border-radius: var(--platform-radius-sm);
  background: var(--platform-colors-surface);
  box-shadow: 0 14px 34px rgb(0 0 0 / 0.14);
  padding: 6px;
`

const SearchResultButton = styled.button`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
  align-items: start;
  border: 0;
  border-radius: var(--platform-radius-sm);
  background: transparent;
  color: var(--platform-colors-text);
  padding: 8px;
  text-align: left;

  &:hover {
    background: color-mix(
      in srgb,
      var(--calendar-accent-fill) 12%,
      transparent
    );
  }

  span {
    min-width: 0;
  }

  strong,
  small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: var(--platform-colors-text-secondary);
    font-size: var(--platform-typography-font-size-xs);
  }
`

const SearchEmpty = styled.div`
  padding: 10px;
  color: var(--platform-colors-text-secondary);
  font-size: var(--platform-typography-font-size-sm);
`

const CalendarViewport = styled.div`
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  background: var(--calendar-bg);
`

const RangeControls = styled.div`
  display: inline-flex;
  flex-shrink: 0;
  align-items: stretch;
  gap: 0;
  padding: 0;
  min-height: var(--platform-button-height-sm, 28px);
  box-sizing: border-box;
  border: 1px solid var(--platform-colors-border);
  border-radius: var(--platform-radius-sm);
  background: var(--platform-colors-surface);

  > button {
    min-height: calc(var(--platform-button-height-sm, 28px) - 2px);
  }
`

/** Palette offered when recolouring a calendar (Google-ish hues). */
const CALENDAR_COLOR_CHOICES = [
  '#4285f4',
  '#16a765',
  '#fa573c',
  '#f6bf26',
  '#9fe1e7',
  '#7c6ff0',
  '#e67c73',
  '#8e24aa',
  '#616161',
] as const

/**
 * One calendar: toggle | edit | delete, on the platform row measure. A grid,
 * not a chrome row, because the edit panel opens inside it across all three
 * columns.
 */
const CalendarManageRow = styled.div`
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 2px;
  min-height: var(--pure-chrome-row-height);
  border-radius: var(--pure-chrome-radius);
  font-size: var(--pure-chrome-ui-size);

  &:hover {
    background: var(--pure-chrome-hover);
  }
`

const CalendarToggle = styled.button`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: var(--pure-chrome-row-height);
  padding: 0 4px 0 8px;
  border: 0;
  background: none;
  color: var(--platform-colors-text);
  font: inherit;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
`

const Checkbox = styled.span<{ $on: boolean; $color: string }>`
  display: grid;
  place-items: center;
  width: 15px;
  height: 15px;
  flex: none;
  border-radius: var(--pure-chrome-radius, 3px);
  border: 1.5px solid ${({ $color }) => $color};
  background: ${({ $on, $color }) => ($on ? $color : 'transparent')};
  color: #fff;
  font-size: 10px;
  line-height: 1;
`

const CalendarName = styled.span<{ $dim: boolean }>`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--pure-chrome-ui-size);
  opacity: ${({ $dim }) => ($dim ? 0.5 : 1)};
`

const ReadOnlyMark = styled.span.attrs(chrome('meta'))`
  margin-left: 6px;
`

const RowAction = styled.button<{ $danger?: boolean }>`
  padding: 4px 6px;
  border: 0;
  border-radius: var(--platform-radius-sm);
  background: none;
  color: ${({ $danger }) =>
    $danger
      ? 'var(--platform-colors-danger-text)'
      : 'var(--platform-colors-text-secondary)'};
  font: inherit;
  font-size: var(--pure-chrome-ui-size);
  cursor: pointer;
  opacity: ${({ $danger }) => ($danger ? 1 : 0)};

  ${CalendarManageRow}:hover &,
  ${CalendarManageRow}:focus-within &,
  &:focus-visible {
    opacity: 1;
  }

  &:hover {
    color: var(--platform-colors-text);
  }
`

const CalendarEditPanel = styled.div`
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
`

const EditField = styled.input`
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--platform-colors-border);
  border-radius: var(--platform-radius-sm);
  background: var(--platform-colors-surface);
  color: var(--platform-colors-text);
  font: inherit;
  font-size: var(--pure-chrome-ui-size);
`

const ColorSwatches = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const ColorSwatch = styled.button<{ $color: string; $selected: boolean }>`
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid
    ${({ $selected }) =>
      $selected ? 'var(--platform-colors-text)' : 'transparent'};
  background: ${({ $color }) => $color};
  cursor: pointer;
  padding: 0;
`

const AddRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px;
`

const LinkButton = styled.button`
  border: 0;
  background: none;
  padding: 0;
  color: var(--calendar-accent-fill);
  font: inherit;
  font-size: var(--pure-chrome-ui-size);
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  &:hover:not(:disabled) {
    text-decoration: underline;
  }
`

const HelpNote = styled.p`
  margin: 0;
  font-size: var(--pure-chrome-ui-size);
  line-height: 1.45;
  color: var(--platform-colors-text-secondary);
`

const ErrorNote = styled.p`
  margin: 0;
  font-size: var(--pure-chrome-ui-size);
  color: var(--platform-colors-danger-text);
`

/** One task in the details overlay's Tasks panel: a platform list row. */
const CalendarRow = styled.button.attrs(chrome('list-row'))<{ $active?: boolean }>`
  width: 100%;
  border: 0;
  font: inherit;
  text-align: left;
  cursor: pointer;

  && {
    background: ${({ $active }) =>
      $active ? 'var(--pure-chrome-selection)' : 'transparent'};
  }
`

/* $mobile: the phone layout fits every column into the window (390px holds seven), so nothing scrolls sideways. */
const TimeGrid = styled.div<{ $days: number; $timelineHeight: number; $gutterWidth?: number; $mobile?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $gutterWidth }) =>
      $gutterWidth ? `${$gutterWidth}px` : 'var(--calendar-time-gutter-width)'} repeat(
      ${({ $days }) => $days},
      minmax(${({ $mobile }) => ($mobile ? 0 : 156)}px, 1fr)
    );
  grid-template-rows: auto auto minmax(
      ${({ $timelineHeight }) => $timelineHeight}px,
      1fr
    );
  flex: 1;
  gap: 0;
  width: 100%;
  min-height: 100%;
  min-width: ${({ $mobile, $gutterWidth, $days }) =>
    $mobile
      ? '0'
      : `calc(${$gutterWidth ? `${$gutterWidth}px` : 'var(--calendar-time-gutter-width)'} + ${$days * 156}px)`};
`

const ProposedSlotBlock = styled.button`
  position: absolute;
  left: 4px;
  right: 4px;
  z-index: ${GRID_Z_EVENT + 2};
  display: grid;
  align-content: start;
  gap: 2px;
  padding: 4px 7px;
  border: 1.5px dashed var(--platform-colors-accent);
  border-radius: 2px;
  background: color-mix(in srgb, var(--platform-colors-accent) 12%, var(--calendar-page));
  color: var(--platform-colors-accent-text);
  font-family: var(--platform-typography-font-family-mono);
  font-size: 10.5px;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--platform-colors-accent) 20%, var(--calendar-page));
  }
`

/*
 * Phase 11 grid ghosts. Both are 0-radius, PureSans, with a straight 3px
 * leading edge like committed events, a 1px dashed frame (crisp at every
 * zoom), and backgrounds mixed from --calendar-page so they tint correctly
 * in Light, Dark and Sepia. Auto-timeblock proposals are striped; the live
 * Quick Add preview is a flat tint so the two never read as the same thing.
 */
const AutoTimeblockGhostBlock = styled.div`
  position: absolute;
  left: 6px;
  right: 6px;
  z-index: ${GRID_Z_EVENT + 2};
  box-sizing: border-box;
  display: grid;
  align-content: start;
  gap: 3px;
  min-width: 0;
  overflow: hidden;
  padding: 4px 7px 4px 8px;
  border: 1px dashed var(--p-text, var(--platform-colors-accent));
  border-left: 3px solid var(--p-text, var(--platform-colors-accent));
  border-radius: 0;
  background: repeating-linear-gradient(
    -45deg,
    color-mix(in srgb, var(--p-text, var(--platform-colors-accent)) 11%, var(--calendar-page)),
    color-mix(in srgb, var(--p-text, var(--platform-colors-accent)) 11%, var(--calendar-page)) 6px,
    color-mix(in srgb, var(--p-text, var(--platform-colors-accent)) 3%, var(--calendar-page)) 6px,
    color-mix(in srgb, var(--p-text, var(--platform-colors-accent)) 3%, var(--calendar-page)) 12px
  );
  color: var(--n-ink, var(--calendar-ink));
  font-family: var(--pure-font-ui, var(--platform-typography-font-family));
  font-size: 11.5px;
  text-align: left;

  &:hover,
  &:focus-within {
    border-style: solid;
    border-left-width: 3px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.12);
  }

  strong {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.2;
  }

  small {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--n-soft, var(--calendar-ink-faint));
    font-size: 10.5px;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }
`

const GhostActionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin-top: 2px;
`

const GhostMiniBtn = styled.button<{ $primary?: boolean }>`
  display: inline-flex;
  align-items: center;
  min-height: 18px;
  padding: 0 7px;
  border: 1px solid
    ${({ $primary }) =>
      $primary
        ? 'var(--p-text, var(--platform-colors-accent))'
        : 'var(--n-line, var(--platform-colors-border))'};
  border-radius: 0;
  background: ${({ $primary }) =>
    $primary
      ? 'var(--p-text, var(--platform-colors-accent))'
      : 'var(--n-sheet, var(--calendar-page))'};
  color: ${({ $primary }) =>
    $primary
      ? 'var(--p-on-text, #ffffff)'
      : 'var(--n-ink, var(--calendar-ink))'};
  font-family: var(--pure-font-ui, var(--platform-typography-font-family));
  font-size: 10.5px;
  font-weight: 700;
  line-height: 16px;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: ${({ $primary }) =>
      $primary
        ? 'var(--p-deep, var(--p-text, var(--platform-colors-accent)))'
        : 'var(--n-hover, var(--platform-colors-surface-hover))'};
    border-color: ${({ $primary }) =>
      $primary
        ? 'var(--p-deep, var(--p-text, var(--platform-colors-accent)))'
        : 'var(--n-strong, var(--platform-colors-border))'};
    color: ${({ $primary }) =>
      $primary ? 'var(--p-on-deep, var(--p-on-text, #ffffff))' : 'var(--n-ink, var(--calendar-ink))'};
  }

  &:focus-visible {
    outline: 2px solid var(--p-text, var(--platform-colors-accent));
    outline-offset: 1px;
  }
`

const NlpQuickAddGhostBlock = styled.div`
  position: absolute;
  left: 6px;
  right: 6px;
  z-index: ${GRID_Z_EVENT + 2};
  box-sizing: border-box;
  display: grid;
  align-content: start;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
  padding: 4px 7px 4px 8px;
  border: 1px dashed var(--p-text, var(--platform-colors-accent));
  border-left: 3px solid var(--p-text, var(--platform-colors-accent));
  border-radius: 0;
  background: color-mix(in srgb, var(--p-text, var(--platform-colors-accent)) 14%, var(--calendar-page));
  color: var(--n-ink, var(--calendar-ink));
  font-family: var(--pure-font-ui, var(--platform-typography-font-family));
  font-size: 11.5px;
  pointer-events: none;

  strong {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.2;
  }

  small {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--n-soft, var(--calendar-ink-faint));
    font-size: 10.5px;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
  }
`

const TravelBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 16px;
  border-bottom: 1px solid var(--platform-colors-accent);
  background: var(--platform-colors-surface-subtle);
  color: var(--platform-colors-text);
  font-size: 12.5px;
`

const MonthGrid = styled.div<{ $mobile?: boolean }>`
  display: grid;
  grid-template-columns: repeat(7, minmax(${({ $mobile }) => ($mobile ? 0 : 140)}px, 1fr));
  grid-template-rows: auto repeat(6, minmax(${({ $mobile }) => ($mobile ? 72 : 118)}px, 1fr));
  flex: 1;
  gap: 0;
  width: 100%;
  min-width: ${({ $mobile }) => ($mobile ? 0 : 980)}px;
  min-height: 100%;

  ${({ $mobile }) =>
    $mobile
      ? `
    > * { min-width: 0; overflow: hidden; }
    font-size: 11px;
  `
      : ''}
`

const MonthWeekday = styled.div`
  padding: 0 10px 8px;
  color: var(--platform-colors-text-secondary);
  font-size: var(--platform-typography-font-size-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: var(--calendar-surface);
`

const MonthCell = styled.div<{ $muted?: boolean; $today?: boolean }>`
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
  min-height: 118px;
  padding: 9px;
  border: 0;
  border-top: 1px solid var(--calendar-grid-line);
  border-left: 1px solid var(--calendar-grid-line);
  background: ${({ $today }) =>
    $today ? 'var(--calendar-today-bg)' : 'var(--calendar-bg)'};
  color: ${({ $muted }) =>
    $muted
      ? 'var(--platform-colors-text-secondary)'
      : 'var(--platform-colors-text)'};
  text-align: left;
  cursor: crosshair;

  &:nth-child(7n + 1) {
    border-left: 0;
  }

  &:hover {
    background: color-mix(
      in srgb,
      var(--calendar-accent-fill) 10%,
      var(--calendar-surface)
    );
  }
`

const MonthDate = styled.div<{ $today?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  justify-self: start;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border-radius: var(--platform-radius-sm);
  background: ${({ $today }) =>
    $today ? 'var(--calendar-today-bg)' : 'transparent'};
  border: 1px solid
    ${({ $today }) =>
      $today
        ? 'color-mix(in srgb, var(--calendar-accent-fill) 34%, transparent)'
        : 'transparent'};
  color: ${({ $today }) => ($today ? 'var(--calendar-today-text)' : 'inherit')};
  font-size: var(--platform-typography-font-size-sm);
  font-family: var(--platform-typography-font-family);
  font-weight: 700;
`

const MonthItem = styled.button<{ $color: string; $draft?: boolean }>`
  position: relative;
  min-width: 0;
  overflow: hidden;
  padding: 5px 8px 5px 9px;
  border: 1px solid var(--calendar-grid-line);
  border-radius: 0;
  border-style: ${({ $draft }) => ($draft ? 'dashed' : 'solid')};
  background: ${({ $draft }) =>
    $draft
      ? `repeating-linear-gradient(
          -45deg,
          var(--calendar-page),
          var(--calendar-page) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 14px
        )`
      : 'var(--calendar-page)'};
  color: var(--calendar-ink);
  text-align: left;
  cursor: pointer;

  &:hover {
    border-color: color-mix(
      in srgb,
      ${({ $color }) => $color} 34%,
      var(--calendar-grid-line)
    );
  }

  strong,
  div {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    font-size: var(--platform-typography-font-size-xs);
    line-height: 1.2;
  }

  strong::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    vertical-align: 1px;
    background: ${({ $color }) => $color};
  }

  div {
    color: var(--calendar-ink-faint);
    font-size: 10px;
    font-family: var(--platform-typography-font-family);
    line-height: 1.2;
  }
`

const TimeHeaderSpacer = styled.div`
  /* The corner above the time rail sticks with the day headers it is part
     of; left behind, it scrolled away and the hour labels rode up into
     the header row. */
  position: sticky;
  top: 0;
  z-index: ${GRID_Z_STICKY_HEADER};
  border-bottom: 1px solid var(--calendar-grid-line);
  background: var(--calendar-surface);
`

const AllDayRail = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 42px;
  padding: 8px 10px 8px 0;
  border-right: 1px solid var(--calendar-grid-line);
  border-bottom: 1px solid var(--calendar-grid-line);
  background: var(--calendar-surface);
  color: var(--calendar-ink-faint);
  font-size: var(--platform-typography-font-size-xs);
  font-family: var(--platform-typography-font-family);
  font-weight: 600;
  white-space: nowrap;
`

const AllDayCell = styled.div<{ $today?: boolean; $weekend?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 5px;
  min-width: 0;
  min-height: 42px;
  padding: 6px 8px;
  border-right: 1px solid var(--calendar-grid-line);
  border-bottom: 1px solid var(--calendar-grid-line);
  background: ${({ $today }) =>
    $today ? 'var(--calendar-today-bg)' : 'var(--calendar-surface)'};
  opacity: ${({ $weekend }) => ($weekend ? 0.82 : 1)};

  &:last-of-type {
    border-right: 0;
  }
`

const AllDayItem = styled.button<{ $color: string; $draft?: boolean }>`
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  padding: 4px 8px 4px 9px;
  border: 1px solid var(--calendar-grid-line);
  border-radius: 0;
  border-style: ${({ $draft }) => ($draft ? 'dashed' : 'solid')};
  background: ${({ $draft }) =>
    $draft
      ? `repeating-linear-gradient(
          -45deg,
          var(--calendar-page),
          var(--calendar-page) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 14px
        )`
      : 'var(--calendar-page)'};
  color: var(--calendar-ink);
  font-size: var(--platform-typography-font-size-xs);
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  &::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    vertical-align: 1px;
    background: ${({ $color }) => $color};
  }
`

const TimeRail = styled.div`
  position: relative;
  min-height: 100%;
  border-right: 1px solid var(--calendar-grid-line);
  background: var(--calendar-surface);
`

const TimeLabel = styled.div<{ $top: number }>`
  position: absolute;
  top: ${({ $top }) => $top}px;
  right: 0;
  transform: translateY(-50%);
  width: 100%;
  padding: 0 10px 0 0;
  box-sizing: border-box;
  color: var(--calendar-ink-faint);
  font-size: var(--platform-typography-font-size-xs);
  font-family: var(--platform-typography-font-family);
  line-height: 1;
  text-align: right;
`

const TimedDayColumn = styled.section<{ $today?: boolean; $weekend?: boolean }>`
  min-width: 0;
  border-right: 1px solid var(--calendar-grid-line);
  background: ${({ $today }) =>
    $today ? 'var(--calendar-today-bg)' : 'var(--calendar-bg)'};
  opacity: ${({ $weekend }) => ($weekend ? 0.82 : 1)};

  &:last-child {
    border-right: 0;
  }
`

const TimedDayHeader = styled.div`
  position: sticky;
  top: 0;
  z-index: ${GRID_Z_STICKY_HEADER};
  padding: 9px 12px;
  border-bottom: 1px solid var(--calendar-grid-line);
  background: var(--calendar-surface);
  color: var(--calendar-ink-faint);
  font-size: var(--platform-typography-font-size-sm);
  font-weight: 700;
`

const TimedDayHeaderInner = styled.div<{
  $today?: boolean
  $weekend?: boolean
}>`
  color: ${({ $today, $weekend }) =>
    $today
      ? 'var(--calendar-today-text)'
      : $weekend
      ? 'var(--platform-colors-text-secondary)'
      : 'var(--calendar-ink-faint)'};
`

const TimedDayBody = styled.div<{ $dropTarget?: boolean }>`
  position: relative;
  min-height: 100%;
  cursor: crosshair;
  touch-action: none;
  background: ${({ $dropTarget }) =>
      $dropTarget
        ? `linear-gradient(
        color-mix(in srgb, var(--calendar-accent-fill) 10%, transparent),
        color-mix(in srgb, var(--calendar-accent-fill) 10%, transparent)
      ),`
        : ''}
    repeating-linear-gradient(
      to bottom,
      transparent 0,
      transparent 27px,
      var(--calendar-time-rule-soft) 27px,
      var(--calendar-time-rule-soft) 28px,
      transparent 28px,
      transparent 55px,
      var(--calendar-time-rule) 55px,
      var(--calendar-time-rule) 56px
    );

  &:hover {
    background: linear-gradient(
        color-mix(in srgb, var(--calendar-accent-fill) 4%, transparent),
        color-mix(in srgb, var(--calendar-accent-fill) 4%, transparent)
      ),
      repeating-linear-gradient(
        to bottom,
        transparent 0,
        transparent 27px,
        var(--calendar-time-rule-soft) 27px,
        var(--calendar-time-rule-soft) 28px,
        transparent 28px,
        transparent 55px,
        var(--calendar-time-rule) 55px,
        var(--calendar-time-rule) 56px
      );
  }

  ${({ $dropTarget }) =>
    $dropTarget
      ? `
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--calendar-accent-fill) 28%, transparent);
  `
      : ''}
`

const NowMarker = styled.div<{ $top: number }>`
  position: absolute;
  right: 0;
  left: 0;
  top: ${({ $top }) => $top}px;
  /* The top property positions the row's TOP edge, but the 1px rule that
     reads as "now" is centred in it, and the row is as tall as the time
     pill. Without this the line drew half a pill below the true time:
     ~10px, which at 56px/hour is ~11 minutes, so 8:29 rendered where
     8:40 belongs. Pulling the row up by half its height puts the rule
     itself on the time, whatever the pill's font metrics do. */
  transform: translateY(-50%);
  z-index: ${GRID_Z_NOW_MARKER};
  display: flex;
  align-items: center;
  pointer-events: none;
`

const NowMarkerDot = styled.span`
  width: 8px;
  height: 8px;
  margin-left: -4px;
  border-radius: 50%;
  background: var(--calendar-danger);
  box-shadow: 0 0 0 2px var(--platform-colors-surface);
`

const NowMarkerLine = styled.span`
  flex: 1;
  height: 1px;
  background: var(--calendar-danger);
`

const NowMarkerLabel = styled.span`
  margin-right: 6px;
  padding: 1px 5px;
  border-radius: var(--platform-radius-sm);
  background: var(--calendar-danger);
  color: var(--platform-colors-text-on-danger, #fff);
  font-size: 10px;
  font-family: var(--platform-typography-font-family);
  font-weight: 600;
  letter-spacing: 0.01em;
`

const TimedEventBlock = styled.button<{
  $color: string
  $compact?: boolean
  $dragging?: boolean
  $landed?: boolean
  $draft?: boolean
}>`
  position: absolute;
  right: 8px;
  left: 8px;
  z-index: ${({ $dragging, $landed }) =>
    $dragging || $landed ? GRID_Z_DRAGGING_EVENT : GRID_Z_EVENT};
  display: grid;
  align-content: ${({ $compact }) => ($compact ? 'center' : 'start')};
  gap: ${({ $compact }) => ($compact ? 0 : 2)}px;
  overflow: hidden;
  min-width: 0;
  min-height: 24px;
  padding: ${({ $compact }) =>
    $compact ? '4px 8px 4px 9px' : '8px 9px 6px 9px'};
  border: 1px solid var(--calendar-grid-line);
  border-radius: 0;
  border-style: ${({ $draft }) => ($draft ? 'dashed' : 'solid')};
  background: ${({ $draft }) =>
    $draft
      ? `repeating-linear-gradient(
          -45deg,
          var(--calendar-page),
          var(--calendar-page) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 14px
        )`
      : 'var(--calendar-page)'};
  color: var(--calendar-ink);
  text-align: left;
  cursor: ${({ $dragging }) => ($dragging ? 'grabbing' : 'grab')};
  transform: ${({ $dragging, $landed }) =>
    $dragging ? 'scale(1.018)' : $landed ? 'scale(1.01)' : 'scale(1)'};
  transition: border-color 120ms ease, box-shadow 140ms ease,
    transform 140ms ease, background 140ms ease;
  box-shadow: ${({ $dragging, $landed, $color }) =>
    $dragging
      ? `0 9px 22px color-mix(in srgb, ${$color} 22%, transparent), 0 0 0 2px color-mix(in srgb, ${$color} 24%, transparent)`
      : $landed
      ? `0 0 0 3px color-mix(in srgb, ${$color} 24%, transparent)`
      : 'none'};

  strong,
  div {
    position: relative;
    z-index: 1;
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  strong {
    font-size: ${({ $compact }) => ($compact ? 12 : 13)}px;
    font-weight: 700;
    line-height: 1.15;
  }

  strong::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    vertical-align: 1px;
    background: ${({ $color }) => $color};
  }

  div {
    display: ${({ $compact }) => ($compact ? 'none' : 'block')};
    color: var(--calendar-ink-faint);
    font-size: 11px;
    font-family: var(--platform-typography-font-family);
    line-height: 1.15;
  }

  &:hover {
    border-color: color-mix(
      in srgb,
      ${({ $color }) => $color} 34%,
      var(--calendar-grid-line)
    );
  }

  ${({ $landed, $color }) =>
    $landed
      ? `
    animation: calendar-event-landed 420ms ease-out;

    @keyframes calendar-event-landed {
      0% {
        box-shadow:
          0 0 0 0 color-mix(in srgb, ${$color} 30%, transparent),
          0 8px 20px color-mix(in srgb, ${$color} 18%, transparent);
      }
      100% {
        box-shadow:
          0 0 0 8px color-mix(in srgb, ${$color} 0%, transparent),
          0 0 0 0 transparent;
      }
    }
  `
      : ''}

  &[aria-pressed='true'] {
    border-color: color-mix(
      in srgb,
      ${({ $color }) => $color} 52%,
      transparent
    );
    box-shadow: 0 0 0 1px
      color-mix(in srgb, ${({ $color }) => $color} 36%, transparent);
    outline-offset: 0;
  }
`

const TimedDraftBlock = styled.div`
  position: absolute;
  right: 8px;
  left: 8px;
  z-index: ${GRID_Z_EVENT};
  display: grid;
  align-content: center;
  min-height: 22px;
  padding: 6px 9px 6px 12px;
  border: 1px dashed var(--platform-colors-border);
  border-radius: var(--platform-radius-sm);
  background: repeating-linear-gradient(
    135deg,
    var(--platform-colors-bg),
    var(--platform-colors-bg) 7px,
    var(--calendar-draft-stripe) 7px,
    var(--calendar-draft-stripe) 14px
  );
  color: var(--platform-colors-text-secondary);
  font-size: var(--platform-typography-font-size-sm);
  font-weight: 700;
  pointer-events: none;

  &::before {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 0;
    width: 3px;
    border-radius: var(--platform-radius-sm);
    background: var(--platform-colors-text-secondary);
    content: '';
  }
`

const ResizeHandle = styled.span<{
  $edge: 'start' | 'end'
  $compact?: boolean
}>`
  position: absolute;
  display: block;
  right: 12px;
  left: 12px;
  ${({ $edge }) => ($edge === 'start' ? 'top: 1px;' : 'bottom: 1px;')}
  z-index: ${GRID_Z_RESIZE_HANDLE};
  height: 6px;
  opacity: ${({ $compact }) => ($compact ? 0 : 1)};
  cursor: ns-resize;

  &::after {
    position: absolute;
    top: 2px;
    right: 34%;
    left: 34%;
    height: 1px;
    border-radius: var(--platform-radius-sm);
    background: var(--calendar-ink-faint);
    content: '';
  }
`

const AvailabilityBand = styled.div<{ $available: boolean }>`
  position: absolute;
  right: 0;
  left: 0;
  background: ${({ $available }) =>
    $available ? 'transparent' : 'var(--calendar-unavailable-bg)'};
  pointer-events: none;
`

const EventBlock = styled.button<{ $color: string; $draft?: boolean }>`
  position: relative;
  display: block;
  width: calc(100% - 16px);
  min-width: 0;
  overflow: hidden;
  margin: 8px;
  padding: 10px 10px 10px 11px;
  border: 1px solid var(--calendar-grid-line);
  border-radius: 0;
  border-style: ${({ $draft }) => ($draft ? 'dashed' : 'solid')};
  background: ${({ $draft }) =>
    $draft
      ? `repeating-linear-gradient(
          -45deg,
          var(--calendar-page),
          var(--calendar-page) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 7px,
          color-mix(in srgb, var(--calendar-draft-stripe) 55%, var(--calendar-page)) 14px
        )`
      : 'var(--calendar-page)'};
  color: var(--calendar-ink);
  text-align: left;
  cursor: pointer;

  &:hover {
    border-color: color-mix(
      in srgb,
      ${({ $color }) => $color} 34%,
      var(--calendar-grid-line)
    );
  }

  strong,
  div {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  strong {
    white-space: nowrap;
  }
  strong::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    vertical-align: 1px;
    background: ${({ $color }) => $color};
  }

  div {
    color: var(--calendar-ink-faint);
    font-family: var(--platform-typography-font-family);
  }
`

const Agenda = styled.div`
  display: grid;
  gap: 10px;
  padding: 18px 24px;

  @media (max-width: 480px) {
    padding: 12px;
  }
`

const AgendaRow = styled(EventBlock)`
  width: 100%;
  margin: 0;
`

const FieldStack = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: 10px;
  margin: 14px 0;
`

const InlineError = styled.p`
  margin: -4px 0 8px;
  color: var(--platform-colors-danger-text);
  font-size: var(--platform-typography-font-size-sm);
`

const AvailabilityControls = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const WeekdayToggle = styled.button<{ $active: boolean }>`
  min-width: 44px;
  padding: 6px 8px;
  border: 1px solid
    ${({ $active }) =>
      $active
        ? 'var(--calendar-accent-fill)'
        : 'var(--platform-colors-border)'};
  border-radius: var(--platform-radius-sm);
  background: ${({ $active }) =>
    $active
      ? 'color-mix(in srgb, var(--calendar-accent-fill) 14%, var(--calendar-surface))'
      : 'var(--platform-colors-surface)'};
  color: var(--platform-colors-text);
  cursor: pointer;
`

const FieldLabel = styled.label`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
  gap: 5px;
  color: var(--platform-colors-text-secondary);
  font-size: var(--platform-typography-font-size-xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;

  input,
  textarea,
  select {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    padding: 8px 10px;
    border: 1px solid var(--platform-colors-border);
    border-radius: var(--platform-radius-sm);
    background: var(--platform-colors-surface);
    color: var(--platform-colors-text);
    font: inherit;
    font-weight: 500;
    letter-spacing: 0;
    text-transform: none;
  }

  textarea {
    min-height: 110px;
    resize: vertical;
  }

  input[type='checkbox'] {
    width: auto;
    justify-self: start;
  }
`

const StageRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  color: var(--platform-colors-text);
  font-size: var(--platform-typography-font-size-sm);
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
`

const ProviderPanel = styled.div`
  display: grid;
  gap: 12px;
  margin-top: 12px;
  padding: 14px;
  border: 1px solid var(--calendar-grid-line);
  border-radius: var(--platform-radius-sm);
  background: var(--platform-colors-bg);
`

const GoogleProviderPanel = styled(ProviderPanel)`
  gap: 14px;
  padding: 18px;
  border-color: transparent;
  border-radius: var(--platform-radius-sm);
  background: var(--calendar-surface-muted);
`

const ProviderRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
`

const GoogleProviderTitle = styled.strong`
  display: block;
  margin-bottom: 6px;
  color: var(--platform-colors-text);
  font-size: 18px;
`

const GoogleProviderDescription = styled.div`
  max-width: 760px;
  color: var(--platform-colors-text-secondary);
  font-size: 16px;
  line-height: 1.45;
`

const ProviderOptionGrid = styled.div`
  display: grid;
  gap: 10px;
  margin-top: 12px;
`

const ProviderOptionCard = styled.button<{ $active?: boolean }>`
  display: grid;
  gap: 8px;
  width: 100%;
  padding: 12px;
  border: 1px solid
    ${({ $active }) =>
      $active
        ? 'var(--calendar-accent-fill)'
        : 'var(--calendar-grid-line)'};
  border-radius: var(--platform-radius-sm);
  background: ${({ $active }) =>
    $active
      ? 'color-mix(in srgb, var(--calendar-accent-fill) 10%, var(--calendar-surface))'
      : 'var(--platform-colors-surface)'};
  color: var(--platform-colors-text);
  text-align: left;
  cursor: pointer;

  &:hover {
    border-color: var(--calendar-accent-fill);
  }
`

const ProviderOptionTitleRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
`

const ProviderOptionTitle = styled.strong`
  display: block;
  color: var(--platform-colors-text);
`

const ProviderOptionDescription = styled.div`
  color: var(--platform-colors-text-secondary);
  font-size: var(--platform-typography-font-size-sm);
  line-height: 1.4;
`

const ProviderOptionMeta = styled.div`
  color: var(--platform-colors-text);
  font-size: var(--platform-typography-font-size-xs);
  font-weight: 700;
`

const COMMON_TIME_ZONES = [
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'UTC',
  'Europe/London',
  'Europe/Paris',
  'Asia/Tokyo',
  'Australia/Sydney',
]

const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
]

function formatTime(iso: string, timeZone: string): string {
  return formatTimeInTimeZone(iso, timeZone)
}

function dayLabel(date: Date, timeZone: string): string {
  return formatDayInTimeZone(date, timeZone)
}

function hourLabel(hour: number, timeZone: string): string {
  return formatTimeInTimeZone(
    instantFromZonedWallTime('2026-01-01', hour, 0, timeZone),
    timeZone,
  )
}

function compactHourLabel(hour: number): string {
  const suffix = hour < 12 ? 'AM' : 'PM'
  const displayHour = hour % 12 === 0 ? 12 : hour % 12
  if (hour === DAY_START_HOUR || hour === 12 || hour === DAY_END_HOUR - 1) {
    return `${displayHour} ${suffix}`
  }
  return String(displayHour)
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays))
  return `${utc.getUTCFullYear().toString().padStart(4, '0')}-${(utc.getUTCMonth() + 1)
    .toString()
    .padStart(2, '0')}-${utc.getUTCDate().toString().padStart(2, '0')}`
}

function isWeekendDateKey(dateKey: string): boolean {
  const [year, month, day] = dateKey.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return weekday === 0 || weekday === 6
}

function formatEventWhen(event: CalendarEvent, timeZone: string): string {
  if (event.allDay) {
    const allDayZone = isValidTimeZone(event.timeZone)
      ? event.timeZone
      : timeZone
    const startKey = dateKeyInTimeZone(event.startsAt, allDayZone)
    const endKey = allDayInclusiveEndDateKey(event, allDayZone)
    const startDay = formatDayInTimeZone(startKey || event.startsAt, allDayZone)
    if (endKey && endKey > startKey) {
      const endDay = formatDayInTimeZone(endKey, allDayZone)
      return `${startDay} – ${endDay} · All day`
    }
    return `${startDay} · All day`
  }
  const startDay = formatDayInTimeZone(event.startsAt, timeZone)
  const endDay = formatDayInTimeZone(event.endsAt, timeZone)
  return startDay === endDay
    ? `${startDay} · ${formatTime(event.startsAt, timeZone)} – ${formatTime(event.endsAt, timeZone)}`
    : `${startDay} ${formatTime(event.startsAt, timeZone)} → ${endDay} ${formatTime(event.endsAt, timeZone)}`
}

function readOnlyReasonForEvent(
  calendar: Calendar | null | undefined,
  event: CalendarEvent | null | undefined,
): string | null {
  if (calendar?.id.startsWith('ics:') || calendar?.sourceId === 'ics-feeds') {
    return 'Subscribed feed'
  }
  if (calendar?.readOnly) {
    return 'Shared calendar (read-only)'
  }
  if (event?.team && event.team.mayEdit === false) {
    return 'Organized by teammate'
  }
  return null
}

function calendarRangeTitle(
  view: CalendarView,
  anchor: Date,
  days: Date[],
  timeZone: string,
): { title: string; year: string } {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : undefined
  if (view === 'month') {
    return {
      title: new Intl.DateTimeFormat(undefined, {
        month: 'long',
        ...(safeZone ? { timeZone: safeZone } : {}),
      }).format(anchor),
      year: new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        ...(safeZone ? { timeZone: safeZone } : {}),
      }).format(anchor),
    }
  }
  if (view === 'day') {
    return {
      title: new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        ...(safeZone ? { timeZone: safeZone } : {}),
      }).format(anchor),
      year: new Intl.DateTimeFormat(undefined, {
        year: 'numeric',
        ...(safeZone ? { timeZone: safeZone } : {}),
      }).format(anchor),
    }
  }
  const first = days[0] ?? anchor
  const last = days[days.length - 1] ?? anchor
  const firstLabel = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    ...(safeZone ? { timeZone: safeZone } : {}),
  }).format(first)
  const firstMonth = dateKeyInTimeZone(first, timeZone).slice(0, 7)
  const lastMonth = dateKeyInTimeZone(last, timeZone).slice(0, 7)
  const sameMonth = firstMonth === lastMonth
  const lastLabel = new Intl.DateTimeFormat(undefined, {
    month: sameMonth ? undefined : 'short',
    day: 'numeric',
    ...(safeZone ? { timeZone: safeZone } : {}),
  }).format(last)
  return {
    title: `${firstLabel} - ${lastLabel}`,
    year: new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      ...(safeZone ? { timeZone: safeZone } : {}),
    }).format(last),
  }
}

function availabilityLabel(
  days: number[],
  startHour: number,
  endHour: number,
  timeZone: string,
): string {
  const activeLabels = WEEKDAY_OPTIONS.filter(option =>
    days.includes(option.value),
  ).map(option => option.label)
  const dayLabelText =
    activeLabels.length === 5 &&
    days.every(day => [1, 2, 3, 4, 5].includes(day))
      ? 'Mon-Fri'
      : activeLabels.join(', ') || 'No days'
  return `Available ${dayLabelText}, ${hourLabel(
    startHour,
    timeZone,
  )} to ${hourLabel(endHour, timeZone)}`
}

function sameDate(left: Date, right: Date, timeZone: string): boolean {
  return (
    dateKeyInTimeZone(left, timeZone) === dateKeyInTimeZone(right, timeZone)
  )
}

function formatNowTime(date: Date, timeZone: string): string {
  return formatTimeInTimeZone(date.toISOString(), timeZone)
}

function monthGridDays(anchor: Date, timeZone: string): Date[] {
  const anchorKey = dateKeyInTimeZone(anchor, timeZone)
  const [year, month] = anchorKey.split('-').map(Number)
  const firstKey = `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-01`
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const mondayOffset = (firstWeekday + 6) % 7
  const firstCellKey = addDaysToDateKey(firstKey, -mondayOffset)
  return Array.from({ length: 42 }, (_, index) => {
    const key = addDaysToDateKey(firstCellKey, index)
    return new Date(instantFromZonedWallTime(key, 12, 0, timeZone))
  })
}

function startOfDayIso(day: Date, timeZone: string): string {
  return instantFromZonedWallTime(
    dateKeyInTimeZone(day, timeZone),
    0,
    0,
    timeZone,
  )
}

function endOfDayIso(day: Date, timeZone: string): string {
  const nextDayKey = addDaysToDateKey(dateKeyInTimeZone(day, timeZone), 1)
  return instantFromZonedWallTime(nextDayKey, 0, 0, timeZone)
}

function toDateTimeLocalValue(
  iso: string | undefined,
  timeZone: string,
): string {
  return dateTimeLocalValueInTimeZone(iso, timeZone)
}

function dateTimeLocalToIso(value: string, timeZone: string): string | null {
  return dateTimeLocalToIsoInTimeZone(value, timeZone)
}

function decimalHourInTimeZone(iso: string, timeZone: string): number {
  const local = dateTimeLocalValueInTimeZone(iso, timeZone)
  const match = local.match(/T(\d{2}):(\d{2})$/)
  if (!match) return 0
  return Number(match[1]) + Number(match[2]) / 60
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function snapMinutes(minutes: number): number {
  return clamp(
    Math.round(minutes / SNAP_MINUTES) * SNAP_MINUTES,
    0,
    DAY_END_HOUR * 60,
  )
}

function normalizedRange(
  startMinutes: number,
  endMinutes: number,
): { startMinutes: number; endMinutes: number } {
  const start = Math.min(startMinutes, endMinutes)
  const end = Math.max(startMinutes, endMinutes)
  if (end - start >= MIN_EVENT_MINUTES) {
    return { startMinutes: start, endMinutes: end }
  }
  const expandedEnd = Math.min(DAY_END_HOUR * 60, start + DEFAULT_CLICK_MINUTES)
  if (expandedEnd - start >= MIN_EVENT_MINUTES) {
    return { startMinutes: start, endMinutes: expandedEnd }
  }
  return {
    startMinutes: Math.max(0, expandedEnd - DEFAULT_CLICK_MINUTES),
    endMinutes: expandedEnd,
  }
}

function minutesFromIso(iso: string, timeZone: string): number {
  return snapMinutes(decimalHourInTimeZone(iso, timeZone) * 60)
}

function styleForMinuteRange(
  startMinutes: number,
  endMinutes: number,
): CSSProperties {
  const range = normalizedRange(startMinutes, endMinutes)
  return {
    top: (range.startMinutes / 60) * HOUR_HEIGHT,
    height: Math.max(
      22,
      ((range.endMinutes - range.startMinutes) / 60) * HOUR_HEIGHT,
    ),
  }
}

function layoutTimedItems(
  events: CalendarEvent[],
  tasks: CalendarTask[],
  dayKey: string,
  timeZone: string,
  fallbackHour: number,
): TimedItemLayout[] {
  const sorted = [
    ...events.map(event => {
      const startDayKey = dateKeyInTimeZone(event.startsAt, timeZone)
      const endDayKey = dateKeyInTimeZone(event.endsAt, timeZone)
      const startMinutes =
        startDayKey < dayKey ? 0 : minutesFromIso(event.startsAt, timeZone)
      const rawEndMinutes =
        endDayKey > dayKey
          ? DAY_END_HOUR * 60
          : minutesFromIso(event.endsAt, timeZone)
      const endMinutes = Math.min(
        DAY_END_HOUR * 60,
        Math.max(startMinutes + MIN_EVENT_MINUTES, rawEndMinutes),
      )
      return { type: 'event' as const, event, startMinutes, endMinutes }
    }),
    ...tasks.map(task => {
      const startsAt =
        task.scheduledStart ??
        task.dueAt ??
        instantFromZonedWallTime(dayKey, fallbackHour, 0, timeZone)
      const startMinutes = minutesFromIso(startsAt, timeZone)
      const endMinutes = task.scheduledEnd
        ? Math.max(
            startMinutes + MIN_EVENT_MINUTES,
            minutesFromIso(task.scheduledEnd, timeZone),
          )
        : startMinutes + 45
      return { type: 'task' as const, task, startMinutes, endMinutes }
    }),
  ].sort(
    (left, right) =>
      left.startMinutes - right.startMinutes ||
      left.endMinutes - right.endMinutes,
  )

  const layouts: TimedItemLayout[] = []

  for (let index = 0; index < sorted.length; ) {
    const cluster = [sorted[index]]
    let clusterEnd = sorted[index].endMinutes
    index += 1

    while (index < sorted.length && sorted[index].startMinutes < clusterEnd) {
      cluster.push(sorted[index])
      clusterEnd = Math.max(clusterEnd, sorted[index].endMinutes)
      index += 1
    }

    const laneEnds: number[] = []
    const assigned = cluster.map(item => {
      const lane = laneEnds.findIndex(end => end <= item.startMinutes)
      const assignedLane = lane === -1 ? laneEnds.length : lane
      laneEnds[assignedLane] = item.endMinutes
      return { ...item, lane: assignedLane }
    })
    const laneCount = Math.max(1, laneEnds.length)

    for (const item of assigned) {
      const duration = item.endMinutes - item.startMinutes
      layouts.push({
        compact: duration <= 45,
        event: item.type === 'event' ? item.event : undefined,
        style: {
          ...styleForMinuteRange(item.startMinutes, item.endMinutes),
          ...(item.type === 'task' ? { height: 36 } : {}),
          left:
            laneCount > 1
              ? `calc(8px + ((100% - 16px) / ${laneCount}) * ${item.lane})`
              : 8,
          right: 'auto',
          width:
            laneCount > 1
              ? `calc((100% - 16px) / ${laneCount} - 3px)`
              : 'calc(100% - 16px)',
        },
        task: item.type === 'task' ? item.task : undefined,
        type: item.type,
      })
    }
  }

  return layouts
}

/** "just now" for the first minute, then a clock time. */
function formatSavedAt(at: Date): string {
  const secondsAgo = Math.round((Date.now() - at.getTime()) / 1000)
  if (secondsAgo < 60) return 'just now'
  return `at ${at.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`
}

function selectedEventIdForRecurringScope(
  event: CalendarEvent,
  scope: RecurrenceEditScope,
): string {
  return recurringEditResultId(event.id, scope)
}

export function PureCalendarShell({
  initialStore,
  calendarProvider = null,
  bootNotice,
  resource,
  onResourceHandled = () => undefined,
}: {
  initialStore: CalendarStore
  calendarProvider?: CalendarProvider | null
  bootNotice?: string
  resource?: ResourceOpenEvent | null
  onResourceHandled?: () => void
}): React.ReactElement {
  // Held in a page only. Everything compact hangs off this: with it off the app
  // is unchanged, and it never touches settings.viewMode.
  const compact = useCompactInRoom()
  const hideInCompact = compact ? ({ display: 'none' } as const) : undefined
  // A copy held in a page runs beside any normal tab: only that tab syncs, reminds and takes in invites.
  // What is changed here reaches the file, and that tab sends it on.
  const background = useBackgroundWork()
  const [store, setStore] = useState(initialStore)
  const latestStoreRef = useRef(store)
  latestStoreRef.current = store
  // Always somewhere to put an event: with no calendar that can be written to (no account connected), the one on this
  // computer is made.
  const nothingEditable = editableCalendars(store).length === 0
  useEffect(() => {
    if (nothingEditable) setStore(current => ensureLocalCalendar(current).store)
  }, [nothingEditable])
  const [savedView, setSavedView] = useState<CalendarView>(
    initialStore.settings.viewMode ?? 'week',
  )
  // The phone layout (?embed=mobile, or 640px or narrower) opens on the agenda and keeps its own view: switching
  // there never rewrites the desk's saved Week/Month.
  const { embed: mobileEmbed, mobile } = useMobileLayout()
  const [mobileView, setMobileView] = useState<CalendarView>(MOBILE_DEFAULT_VIEW)
  const view = effectiveCalendarView(mobile, savedView, mobileView)
  const mobileAgenda = mobile && view === 'agenda'
  const hideOnMobile = mobile ? ({ display: 'none' } as const) : undefined
  const [anchorDate, setAnchorDate] = useState(new Date())
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    store.events[0]?.id ?? null,
  )
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [pendingDraft, setPendingDraft] = useState<PendingCalendarDraft | null>(
    null,
  )
  const [pendingInvite, setPendingInvite] =
    useState<PendingCalendarInvite | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [pendingEventDelete, setPendingEventDelete] = useState(false)
  // The overlay opens on a READ view for an existing event; Edit reveals
  // the form. A brand-new event (no title yet) opens straight into edit.
  const [eventEditing, setEventEditing] = useState(false)
  const [calendarPanelOpen, setCalendarPanelOpen] = useState(false)
  const hiddenCalendarCount = store.calendars.filter(calendar => !calendar.visible).length
  const appSettings = useAppSettings()
  const settingsOpen = appSettings.isOpen
  const setSettingsOpen = useCallback((open: boolean) => open ? appSettings.open() : appSettings.close(), [appSettings.open, appSettings.close])
  const [selectedCalendarProviderId, setSelectedCalendarProviderId] =
    useState('google')
  const [now, setNow] = useState(() => new Date())

  // PureMail mirrors IMAP-delivered invites into the shared intent file
  // WITHOUT opening this app (its Gmail accounts already reach Google
  // Calendar server-side, so mail only writes these for IMAP). Sweep the
  // file — at mount, on refocus, and on a slow interval — and add each
  // auto-create invite silently: no selection, no navigation, no dialog.
  // Include successfully sent responses if Mail could not open Calendar.
  // Intents younger than a few seconds are left alone; those belong to a
  // resource-open in flight (the manual RSVP flow), and consuming one here
  // would make that open report "payload was not found".
  const inviteSweepBusyRef = useRef(false)
  useEffect(() => {
    if (!background) return
    const sweep = async (): Promise<void> => {
      if (inviteSweepBusyRef.current) return
      inviteSweepBusyRef.current = true
      try {
        const result = (await bridge.call(
          PLATFORM_BRIDGE_METHODS.STORAGE_READ_JSON,
          [
            {
              appSlug: CALENDAR_INVITE_INTENT_STORAGE_SLUG,
              fileName: CALENDAR_INVITE_INTENT_STORAGE_FILE,
            },
          ],
        )) as { value?: unknown } | null
        const intentStore = normalizeCalendarInviteIntentStore(result?.value)
        const nowMs = Date.now()
        const ready = Object.entries(intentStore.intents).filter(
          ([, intent]) =>
            intent.autoCreate === true &&
            nowMs - Date.parse(intent.createdAt) > 15_000,
        )
        if (ready.length === 0) return
        setStore(current => {
          let next = current
          for (const [, intent] of ready) {
            next = upsertMirroredInviteEvent(next, intent).store
          }
          return next
        })
        for (const [resourceId] of ready) {
          await removeConsumedInviteIntent(resourceId)
        }
      } catch {
        // Best-effort: unconsumed intents are offered again next sweep, and
        // upsertInviteEvent dedups by UID if one is applied twice.
      } finally {
        inviteSweepBusyRef.current = false
      }
    }
    void sweep()
    const interval = window.setInterval(() => void sweep(), 120_000)
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') void sweep()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [background])

  const [gridDraft, setGridDraft] = useState<GridDraftSelection | null>(null)
  const [dragState, setDragState] = useState<EventDragState | null>(null)
  const [landedEventId, setLandedEventId] = useState<string | null>(null)
  const [resizeState, setResizeState] = useState<EventResizeState | null>(null)
  const [eventUndoStack, setEventUndoStack] = useState<CalendarEventUndo[]>([])
  const { saveState, lastSavedAt, persistFailure, persistDirtyRef, saveNow } =
    useCalendarStorePersistence(store, setStore)
  useTeamAvailabilityShare(store, background)
  useTeamDates(store, setStore, background)
  const [selectedRangeError, setSelectedRangeError] = useState<string | null>(
    null,
  )
  const [recurrenceEditScope, setRecurrenceEditScope] =
    useState<RecurrenceEditScope>('this')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const searchBoxRef = useRef<HTMLDivElement | null>(null)
  const detailsOverlayRef = useRef<HTMLDivElement | null>(null)
  const detailsTriggerRef = useRef<HTMLElement | null>(null)
  const wasDetailsOpenRef = useRef(false)
  const forceEditOnOpenRef = useRef<string | null>(null)
  const didDragRef = useRef(false)
  const [monthOverflowDayKey, setMonthOverflowDayKey] = useState<string | null>(null)
  const [icsImportSummary, setIcsImportSummary] = useState<IcsImportSummary | null>(null)
  const [icsExportError, setIcsExportError] = useState<string | null>(null)
  const [icsExportCalendarId, setIcsExportCalendarId] = useState<string>('all')
  const [icsExportFrom, setIcsExportFrom] = useState<string>('')
  const [icsExportTo, setIcsExportTo] = useState<string>('')
  const icsFileInputRef = useRef<HTMLInputElement | null>(null)
  const [copiedJoinLink, setCopiedJoinLink] = useState(false)
  const timedBodyRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const calendarViewportRef = useRef<HTMLDivElement | null>(null)
  const landedEventTimeoutRef = useRef<number | null>(null)
  const [googleStatus, setGoogleStatus] =
    useState<OAuthCredentialStatus | null>(null)
  useEffect(() => {
    let cancelled = false
    void fetchGoogleCredentialStatus()
      .then(status => {
        if (!cancelled) setGoogleStatus(status)
      })
      .catch((error: unknown) => {
        // Settings just render the "not connected" state without a status.
        console.warn(
          '[purecalendar] failed to read google credential status for the providers panel:',
          error,
        )
      })
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    syncAgentStore(store)
  }, [store])
  useEffect(() => {
    setAgentStoreDispatch(setStore)
    return () => {
      setAgentStoreDispatch(null)
    }
  }, [])
  const googleStateLabel = googleStatus?.connected
    ? 'connected'
    : googleStatus?.needsReconnect
      ? 'reconnect required'
      : googleStatus?.configured
        ? 'configured'
        : 'not configured'
  const selectedCalendarProvider =
    CALENDAR_PROVIDER_OPTIONS.find(
      option => option.id === selectedCalendarProviderId,
    ) ?? CALENDAR_PROVIDER_OPTIONS[0]
  const timeZoneConfig = useMemo(
    () => resolveCalendarTimeZone(store.settings),
    [store.settings],
  )
  const homeTimeZone = timeZoneConfig.timeZone
  const previewTimeZone = store.settings.previewTimeZone ?? null
  const displayTimeZone = previewTimeZone || homeTimeZone
  const secondaryTimeZone =
    store.settings.secondaryTimeZone &&
    isValidTimeZone(store.settings.secondaryTimeZone) &&
    store.settings.secondaryTimeZone !== displayTimeZone
      ? store.settings.secondaryTimeZone
      : null
  const timeFormat: '12h' | '24h' = store.settings.timeFormat === '24h' ? '24h' : '12h'
  const pinnedTimeZones = store.settings.pinnedTimeZones ?? []
  // On a phone the grid keeps only its primary hour axis: five desk-pinned rails would crush Week columns to slivers.
  const gridSecondaryZones = useMemo(
    () => (mobile ? [] : pinnedTimeZones.filter(z => z.showOnGrid && z.timeZone !== displayTimeZone)),
    [mobile, pinnedTimeZones, displayTimeZone],
  )
  const showLeftRail = store.settings.showLeftRail ?? false
  const [schedulingPanelOpen, setSchedulingPanelOpen] = useState(false)
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [shareMode, setShareMode] = useState(false)
  const [proposedSlots, setProposedSlots] = useState<ProposedSlot[]>([])
  const [sharePlaceHolds, setSharePlaceHolds] = useState(true)
  const [shareExtraZones, setShareExtraZones] = useState<string[]>([])
  const [shareHoldGroupId] = useState(() => `hold_${Date.now()}`)
  const scheduling = useSchedulingLinks({ store, displayTimeZone: homeTimeZone, setStore, background })

  const addPinnedTimeZone = useCallback((tz: string) => {
    setStore(current => {
      const existing = current.settings.pinnedTimeZones ?? []
      if (existing.some(p => p.timeZone === tz)) return current
      return {
        ...current,
        settings: {
          ...current.settings,
          pinnedTimeZones: [
            ...existing,
            { id: `tz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, timeZone: tz, label: timeZoneDisplayLabel(tz), showOnGrid: true },
          ],
        },
      }
    })
  }, [setStore])

  const removePinnedTimeZone = useCallback((id: string) => {
    setStore(current => ({
      ...current,
      settings: {
        ...current.settings,
        pinnedTimeZones: (current.settings.pinnedTimeZones ?? []).filter(p => p.id !== id),
      },
    }))
  }, [setStore])

  const togglePinnedOnGrid = useCallback((id: string) => {
    setStore(current => ({
      ...current,
      settings: {
        ...current.settings,
        pinnedTimeZones: (current.settings.pinnedTimeZones ?? []).map(p =>
          p.id === id ? { ...p, showOnGrid: !p.showOnGrid } : p,
        ),
      },
    }))
  }, [setStore])

  const setPreviewTimeZone = useCallback((tz: string | null) => {
    setStore(current => ({
      ...current,
      settings: {
        ...current.settings,
        previewTimeZone: tz && tz !== homeTimeZone ? tz : null,
      },
    }))
  }, [homeTimeZone, setStore])

  const toggleLeftRail = useCallback(() => {
    setStore(current => ({
      ...current,
      settings: {
        ...current.settings,
        showLeftRail: !(current.settings.showLeftRail ?? false),
      },
    }))
  }, [setStore])

  // Closing the navigator from inside it (its drawer's Close, backdrop or Escape) hands focus back to the Navigator toggle.
  const navigatorToggleRef = useRef<HTMLButtonElement>(null)
  const closeLeftRail = useCallback(() => {
    setStore(current => ({ ...current, settings: { ...current.settings, showLeftRail: false } }))
    window.requestAnimationFrame(() => navigatorToggleRef.current?.focus())
  }, [setStore])

  const toggleTimeFormat = useCallback(() => {
    setStore(current => ({
      ...current,
      settings: {
        ...current.settings,
        timeFormat: current.settings.timeFormat === '24h' ? '12h' : '24h',
      },
    }))
  }, [setStore])

  const addProposedSlotRange = useCallback(
    (dayKey: string, startMinutes: number, endMinutes: number) => {
      const rangeMin = normalizedRange(startMinutes, endMinutes)
      const startIso = instantFromZonedWallTime(dayKey, Math.floor(rangeMin.startMinutes / 60), rangeMin.startMinutes % 60, displayTimeZone)
      const endIso = instantFromZonedWallTime(dayKey, Math.floor(rangeMin.endMinutes / 60), rangeMin.endMinutes % 60, displayTimeZone)
      let holdEventId: string | undefined
      if (sharePlaceHolds) {
        const calId = firstEditableCalendarId(store)
        if (calId) {
          const hold: CalendarEvent = {
            ...createDraftEvent(calId, startIso, 'Hold · Proposed slot', displayTimeZone),
            endsAt: endIso,
            status: 'tentative',
            busyStatus: 'tentative',
            holdGroupId: shareHoldGroupId,
          }
          holdEventId = hold.id
          setStore(current => ({ ...current, events: [...current.events, hold] }))
        }
      }
      setProposedSlots(current => {
        if (current.some(s => s.start === startIso && s.end === endIso)) return current
        return [...current, { start: startIso, end: endIso, ...(holdEventId ? { holdEventId } : {}) }].sort((a, b) =>
          a.start.localeCompare(b.start),
        )
      })
    },
    [displayTimeZone, sharePlaceHolds, shareHoldGroupId, store, setStore],
  )

  const removeProposedSlot = useCallback(
    (startIso: string) => {
      setProposedSlots(current => {
        const target = current.find(s => s.start === startIso)
        if (target?.holdEventId) {
          setStore(s => ({ ...s, events: s.events.filter(e => e.id !== target.holdEventId) }))
        }
        return current.filter(s => s.start !== startIso)
      })
    },
    [setStore],
  )

  const clearProposedSlots = useCallback(() => {
    setProposedSlots(current => {
      const holdIds = new Set(current.map(s => s.holdEventId).filter((x): x is string => Boolean(x)))
      if (holdIds.size > 0) {
        setStore(s => ({ ...s, events: s.events.filter(e => !holdIds.has(e.id)) }))
      }
      return []
    })
  }, [setStore])

  const sendEventViaPureMail = useCallback(
    async (event: CalendarEvent) => {
      const zones = [
        { label: timeZoneShortCode(displayTimeZone), timeZone: displayTimeZone },
        ...pinnedTimeZones.map(p => ({ label: timeZoneShortCode(p.timeZone), timeZone: p.timeZone })),
      ]
      const summary = formatProposedSlotsText([{ start: event.startsAt, end: event.endsAt }], zones, {
        title: event.title,
        timeFormat,
        referenceTimeZone: displayTimeZone,
      })
      const bodyLines = [
        summary,
        ...(event.location ? ['', `Location: ${event.location}`] : []),
        ...(event.conferenceLink ? [`Join: ${event.conferenceLink}`] : []),
        ...(event.description ? ['', event.description] : []),
      ]
      const ics = generateIcsEventExport({
        uid: event.externalUid ?? `purecal-${event.id}@puredesktop`,
        timestamp: new Date().toISOString(),
        title: event.title,
        description: event.description,
        location: event.location,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        allDay: event.allDay,
        attendees: event.attendees,
      })
      await openPureMailCompose({
        to: event.attendees.map(a => ({ email: a.email, name: a.name })),
        subject: `Invite: ${event.title}`,
        body: bodyLines.join('\n'),
        attachments: [
          {
            id: `ics_${event.id}`,
            name: `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event'}.ics`,
            mimeType: 'text/calendar; method=REQUEST',
            sizeLabel: `${Math.max(1, Math.round(ics.length / 1024))} KB`,
            contentBase64: utf8ToBase64(ics),
          },
        ],
      })
    },
    [displayTimeZone, pinnedTimeZones, timeFormat],
  )

  const rememberContacts = useCallback(
    (contacts: Array<{ name: string; email?: string; timeZone: string }>) => {
      setStore(current => {
        const existing = current.settings.savedContacts ?? []
        const next = [...existing]
        let changed = false
        for (const c of contacts) {
          const idx = next.findIndex(
            item =>
              (c.email && item.email && item.email.toLowerCase() === c.email.toLowerCase()) ||
              (!c.email && item.name.toLowerCase() === c.name.toLowerCase()),
          )
          if (idx >= 0) {
            if (next[idx]!.timeZone !== c.timeZone || next[idx]!.name !== c.name) {
              next[idx] = { ...next[idx]!, name: c.name, ...(c.email ? { email: c.email } : {}), timeZone: c.timeZone }
              changed = true
            }
          } else {
            next.push({
              id: `contact_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: c.name,
              ...(c.email ? { email: c.email } : {}),
              timeZone: c.timeZone,
            })
            changed = true
          }
        }
        return changed ? { ...current, settings: { ...current.settings, savedContacts: next.slice(-50) } } : current
      })
    },
    [setStore],
  )

  const compactDays = useMemo(
    () =>
      compact
        ? compactAgendaDays(anchorDate, displayTimeZone)
        : mobileAgenda
          ? compactAgendaDays(anchorDate, displayTimeZone, MOBILE_AGENDA_DAYS)
          : [],
    [anchorDate, compact, displayTimeZone, mobileAgenda],
  )
  const threeDayDays = useMemo(() => {
    const startKey = dateKeyInTimeZone(anchorDate, displayTimeZone)
    return Array.from({ length: 3 }, (_, idx) => {
      const key = addDaysToDateKey(startKey, idx)
      return new Date(instantFromZonedWallTime(key, 12, 0, displayTimeZone))
    })
  }, [anchorDate, displayTimeZone])
  const range = useMemo(() => {
    if (compact || mobileAgenda) return compactAgendaRange(compactDays)
    const wk = weekRange(anchorDate, displayTimeZone)
    if (view !== 'threeDay') return wk
    const first = startOfDayIso(threeDayDays[0] ?? anchorDate, displayTimeZone)
    const last = endOfDayIso(threeDayDays[threeDayDays.length - 1] ?? anchorDate, displayTimeZone)
    return {
      start: first < wk.start ? first : wk.start,
      end: last > wk.end ? last : wk.end,
    }
  }, [anchorDate, compact, compactDays, displayTimeZone, mobileAgenda, threeDayDays, view])
  const visibleEvents = useMemo(
    () => visibleCalendarEvents(store, range.start, range.end),
    [range.end, range.start, store],
  )
  const selectedEvent =
    visibleEvents.find(event => event.id === selectedEventId) ??
    store.events.find(event => event.id === selectedEventId) ??
    null
  // Compact starts at today, and Expand puts the full app back where it was
  // (or on the event still open, whose recurring occurrence needs that week).
  const anchorAfterCompactRef = useRef<Date | null>(null)
  anchorAfterCompactRef.current =
    detailsOpen && selectedEvent ? new Date(selectedEvent.startsAt) : null
  useEffect(() => {
    if (!compact) return
    const anchorBefore = anchorDate
    setAnchorDate(new Date())
    return () => setAnchorDate(anchorAfterCompactRef.current ?? anchorBefore)
  }, [compact])
  const selectedTask =
    store.tasks.find(task => task.id === selectedTaskId) ?? null
  const selectedCalendar = selectedEvent
    ? store.calendars.find(calendar => calendar.id === selectedEvent.calendarId)
    : null
  const selectedEventReadOnly = selectedEvent
    ? !canEditCalendarEvent(store, selectedEvent)
    : false
  const writableCalendars = useMemo(() => editableCalendars(store), [store])
  const availability = useMemo(
    () => normalizeAvailabilitySettings(store.settings),
    [store.settings],
  )
  const selectedEventOutsideAvailability = selectedEvent
    ? !isAvailableWallTime(
        store.settings,
        selectedEvent.startsAt,
        decimalHourInTimeZone(selectedEvent.startsAt, displayTimeZone),
        displayTimeZone,
      ) ||
      !isAvailableWallTime(
        store.settings,
        selectedEvent.endsAt,
        Math.max(
          0,
          decimalHourInTimeZone(selectedEvent.endsAt, displayTimeZone) - 0.01,
        ),
        displayTimeZone,
      )
    : false
  const scheduledTasks = visibleScheduledTasks(
    store.tasks,
    range.start,
    range.end,
    store.calendars,
  )
  const rangeStartKey = dateKeyInTimeZone(range.start, displayTimeZone)
  const days = Array.from({ length: 7 }, (_, index) => {
    const key = addDaysToDateKey(rangeStartKey, index)
    return new Date(instantFromZonedWallTime(key, 12, 0, displayTimeZone))
  })
  const headerRange = compact || mobileAgenda
    ? compactAgendaTitle(compactDays, displayTimeZone)
    : calendarRangeTitle(view, anchorDate, view === 'threeDay' ? threeDayDays : days, displayTimeZone)
  const searchResults = useMemo(
    () => searchCalendarStore(store, searchQuery),
    [searchQuery, store],
  )
  const syncSummary = useMemo(() => calendarSyncSummary(store), [store])
  const needsSyncAttention = syncSummary.failed > 0 || syncSummary.conflict > 0
  // Offer to clear the first-run demo seed once a real account is connected
  // and sample events are still interleaved with real ones. Asked once.
  const showDemoExit =
    calendarProvider != null &&
    !store.settings.demoCleared &&
    store.events.some(event => event.source === 'demo')

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  // Clear transient UI states and manage dialog focus when the details overlay
  // opens or closes (restore focus to the triggering element on close).
  useEffect(() => {
    if (detailsOpen && !wasDetailsOpenRef.current) {
      detailsTriggerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      window.requestAnimationFrame(() => {
        detailsOverlayRef.current?.focus()
      })
    } else if (!detailsOpen && wasDetailsOpenRef.current) {
      setPendingEventDelete(false)
      setSelectedRangeError(null)
      setCopiedJoinLink(false)
      const trigger = detailsTriggerRef.current
      detailsTriggerRef.current = null
      if (trigger && trigger.isConnected) {
        trigger.focus()
      }
    }
    wasDetailsOpenRef.current = detailsOpen
  }, [detailsOpen])

  // Clear stale inline errors when switching to a different event.
  useEffect(() => {
    setSelectedRangeError(null)
    setCopiedJoinLink(false)
  }, [selectedEvent?.id])

  // On opening a different event: newly created events open straight into
  // edit mode; existing titled events open in read view first; read-only
  // events never edit.
  useEffect(() => {
    const forced =
      selectedEvent?.id != null &&
      forceEditOnOpenRef.current === selectedEvent.id
    if (forced) forceEditOnOpenRef.current = null
    setEventEditing(
      !selectedEventReadOnly &&
        (forced || !(selectedEvent?.title ?? '').trim().length),
    )
  }, [selectedEvent?.id, selectedEventReadOnly])

  // Close search dropdown when clicking outside the search box.
  useEffect(() => {
    if (!searchOpen) return
    const handleOutside = (event: PointerEvent): void => {
      if (
        searchBoxRef.current &&
        event.target instanceof Node &&
        !searchBoxRef.current.contains(event.target)
      ) {
        setSearchOpen(false)
      }
    }
    window.addEventListener('pointerdown', handleOutside)
    return () => window.removeEventListener('pointerdown', handleOutside)
  }, [searchOpen])

  // Close month overflow popover whenever view or anchor changes.
  useEffect(() => {
    setMonthOverflowDayKey(null)
  }, [view, anchorDate])

  // Push active pending edits; private drafts stay local until activation.
  const [pushRevision, setPushRevision] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const googleSyncInFlightRef = useRef(false)
  useEffect(() => {
    if (!background || !calendarProvider) return
    if (googleSyncInFlightRef.current) return
    const googleCalendarIds = new Set(
      store.calendars.filter(calendar => calendar.sourceId === 'google-source').map(calendar => calendar.id),
    )
    const hasPending = store.events.some(
      event =>
        event.source === 'provider' &&
        event.syncState === 'pending' &&
        event.lifecycle !== 'draft' &&
        (parseGoogleEventLocalId(event.id) !== null || googleCalendarIds.has(event.calendarId)),
    )
    // Deletions (tombstoned provider events) push through the same loop.
    const hasTombstones = (store.removedEventIds ?? []).some(id =>
      parseGoogleEventLocalId(id),
    )
    if (!hasPending && !hasTombstones) return
    const pushed = store
    const timeout = window.setTimeout(() => {
      if (googleSyncInFlightRef.current) return
      googleSyncInFlightRef.current = true
      void calendarProvider
        .sync(pushed)
        .then(result => {
          setStore(current => mergeCalendarPushResult(current, pushed, result))
        })
        .catch(error => {
          console.warn(
            '[purecalendar] google push failed; edits stay pending:',
            error instanceof Error ? error.message : error,
          )
        })
        .finally(() => {
          googleSyncInFlightRef.current = false
          if (latestStoreRef.current !== pushed) setPushRevision(value => value + 1)
        })
    }, 1200)
    return () => window.clearTimeout(timeout)
  }, [background, store, calendarProvider, refreshing, pushRevision])

  // Pull a fresh snapshot from Google and merge it into the current store;
  // without a periodic + manual refresh a day-long session silently drifts
  // stale. mergeGoogleSnapshot keeps pending local edits, so a refresh mid-
  // edit never clobbers unsynced work.
  const refreshFromProvider = useCallback(async (): Promise<void> => {
    if (!calendarProvider) return
    // Mutually exclusive with the debounced push so the two never race on
    // setStore; a skipped refresh is retried on the next interval/click.
    if (googleSyncInFlightRef.current) return
    googleSyncInFlightRef.current = true
    setRefreshing(true)
    setRefreshError(null)
    try {
      const remote = await calendarProvider.fetchStore()
      setStore(current => mergeGoogleSnapshot(current, remote))
      setLastSyncedAt(Date.now())
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.warn('[purecalendar] manual/interval refresh failed:', message)
      setRefreshError(message)
    } finally {
      googleSyncInFlightRef.current = false
      setRefreshing(false)
    }
  }, [calendarProvider])

  // Start the first pull only after the saved workspace has mounted. Slow
  // authentication/network requests never hold the calendar behind loading.
  useEffect(() => {
    if (background) void refreshFromProvider()
  }, [background, refreshFromProvider])

  // The team calendar (the organisation's, on its server): one more account,
  // looked at and sent to by its own hook.
  const [teamNotice, setTeamNotice] = useState<string | null>(null)
  const team = useTeamCalendar({
    store,
    setStore,
    timeZone: displayTimeZone,
    onRenamed: (from, to) => setSelectedEventId(current => (current === from ? to : current)),
    onNotice: setTeamNotice,
    holdId: detailsOpen && eventEditing ? selectedEventId : null,
    enabled: background,
  })

  // Find a time: the owner's calendar as it is now — every source behind a
  // visible calendar (Google, the team calendar, feeds) re-read, one that
  // cannot be read reported rather than taken as empty, and how far ahead
  // they were read — and teammates' team-calendar busy times while in an
  // organisation. The agent tools read through the same two.
  const [meetingFinderOpen, setMeetingFinderOpen] = useState(false)
  const readMeetingOwner = useCallback(
    (): Promise<OwnerCalendarRead> =>
      refreshOwnerCalendar(latestStoreRef.current, {
        google: calendarProvider
          ? { fetchStore: () => calendarProvider.fetchStore(), merge: mergeGoogleSnapshot, futureMs: GOOGLE_FUTURE_WINDOW_MS }
          : null,
        team: teamCalendarOffered() ? { list: range => teamCalendar.list(range) } : null,
        fetchFeed: url => networkFetch({ url }),
      }),
    [calendarProvider],
  )
  const teamBusy = team.busy
  const meetingBusyReader = useMemo<TeamBusyReader | null>(() => (team.meta ? teamBusy : null), [team.meta, teamBusy])
  useEffect(() => {
    setMeetingSources({ readOwner: readMeetingOwner, busyReader: meetingBusyReader })
    return () => setMeetingSources({ readOwner: null, busyReader: undefined })
  }, [readMeetingOwner, meetingBusyReader])
  const saveMeetingDraft = (event: CalendarEvent, refreshed: CalendarStore): void => {
    // The next choice reads latestStoreRef before React re-renders: it must already hold this draft. The refreshed
    // copy the choice was checked against supplies the draft's calendar when the app has not seen it yet.
    latestStoreRef.current = withMeetingDraft(latestStoreRef.current, event, refreshed)
    setStore(current => withMeetingDraft(current, event, refreshed))
    recordUserOperation('calendar.event.create', `Created draft event "${event.title}" starting ${event.startsAt}`)
  }

  // Fetch subscribed ICS feeds (holidays, team calendars) and mirror them as
  // read-only calendars. The setting existed but was never fetched. Feeds are
  // independent of the Google account. A ref keeps the callback stable while
  // still reading the latest subscription list.
  const feedsRef = useRef(store.settings.icsFeeds)
  feedsRef.current = store.settings.icsFeeds
  const refreshIcsFeeds = useCallback(async (): Promise<void> => {
    const feeds = (feedsRef.current ?? []).filter(
      feed => feed.url.trim().length > 0,
    )
    const keepIds = new Set(feeds.map(feed => feed.id))
    setStore(current => pruneIcsFeeds(current, keepIds))
    const now = Date.now()
    const windowStart = now - 30 * 24 * 60 * 60 * 1000
    const windowEnd = now + 180 * 24 * 60 * 60 * 1000
    for (const feed of feeds.filter(feed => feed.visible)) {
      try {
        const response = await networkFetch({ url: feed.url })
        if (!response.ok) {
          console.warn(
            `[purecalendar] ICS feed "${feed.label}" fetch failed: HTTP ${response.status}`,
          )
          continue
        }
        const events = parseIcsFeed(
          response.body,
          feed.id,
          windowStart,
          windowEnd,
        )
        if (!events) continue
        setStore(current => mergeIcsFeedEvents(current, feed, events))
      } catch (error) {
        console.warn(
          `[purecalendar] ICS feed "${feed.label}" refresh failed:`,
          error instanceof Error ? error.message : error,
        )
      }
    }
  }, [])

  // Refresh feeds on mount and whenever the subscription list changes.
  const feedsKey = JSON.stringify(
    (store.settings.icsFeeds ?? []).map(feed => [
      feed.id,
      feed.url,
      feed.visible,
      feed.label,
    ]),
  )
  useEffect(() => {
    if (background) void refreshIcsFeeds()
  }, [background, feedsKey, refreshIcsFeeds])

  // Periodic background refresh (every 5 min): the Google account when
  // connected, and the ICS feeds always. Without this a day-long session
  // silently drifts stale.
  useEffect(() => {
    if (!background) return
    const hasFeeds = (store.settings.icsFeeds ?? []).some(feed =>
      feed.url.trim(),
    )
    if (!calendarProvider && !hasFeeds) return
    const interval = window.setInterval(
      () => {
        if (calendarProvider) void refreshFromProvider()
        void refreshIcsFeeds()
      },
      5 * 60 * 1000,
    )
    return () => window.clearInterval(interval)
  }, [background, calendarProvider, refreshFromProvider, refreshIcsFeeds, feedsKey])

  // Schedule OS notifications for event reminders through the shell (which
  // owns the timers). Reminders while the app is CLOSED are out of scope.
  // Only ids no longer wanted are cancelled — cancelAll would clobber other
  // apps' notifications since the shell scheduler is process-wide.
  const scheduledReminderIdsRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!background || isStandaloneDevMode()) return
    const timeout = window.setTimeout(() => {
      const desired = computeEventReminders(
        store.events,
        Date.now(),
        30 * 24 * 60 * 60 * 1000,
      )
      const desiredIds = new Set(desired.map(reminder => reminder.id))
      for (const id of scheduledReminderIdsRef.current) {
        if (!desiredIds.has(id)) {
          void cancelNotification({ id }).catch(() => undefined)
        }
      }
      for (const reminder of desired) {
        void scheduleNotification(reminder).catch(() => undefined)
      }
      scheduledReminderIdsRef.current = desiredIds
    }, 1000)
    return () => window.clearTimeout(timeout)
  }, [background, store.events])

  // Warn before closing while a save is pending or failed; the debounce above
  // means the last edit can be up to ~800ms behind the disk.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!persistDirtyRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  useEffect(() => {
    if (compact) return
    if (view !== 'day' && view !== 'week') return
    const viewport = calendarViewportRef.current
    if (!viewport) return
    viewport.scrollTop = Math.max(
      0,
      (availability.availableStartHour - 1) * HOUR_HEIGHT,
    )
  }, [availability.availableStartHour, compact, view])

  const compactFirstDay = compactDays[0]?.key
  useEffect(() => {
    if (!compact && !mobileAgenda) return
    const viewport = calendarViewportRef.current
    if (viewport) viewport.scrollTop = 0
  }, [compact, compactFirstDay, mobileAgenda])

  // Today on the phone: back to now and to the top of the agenda, even when the first day shown is already today.
  const goToToday = (): void => {
    setAnchorDate(new Date())
    if (!mobileAgenda && !compact) return
    const viewport = calendarViewportRef.current
    if (viewport) viewport.scrollTop = 0
  }

  // Reset armed calendar removal state whenever the calendars drawer closes.
  useEffect(() => {
    if (!calendarPanelOpen) {
      setCalendarRemoveArmedId(null)
      setCalendarEditId(null)
    }
  }, [calendarPanelOpen])

  useEffect(
    () => () => {
      if (landedEventTimeoutRef.current !== null) {
        window.clearTimeout(landedEventTimeoutRef.current)
      }
    },
    [],
  )

  useEffect(() => {
    if (!resource?.path) return
    const resourcePath = calendarResourcePath(resource.path)
    let cancelled = false
    // the event itself, opened from where it was agreed, so it can be checked
    if (resourcePath.startsWith('event/')) {
      const event = store.events.find(item => item.id === decodeURIComponent(resourcePath.slice('event/'.length)))
      if (event) {
        setSelectedEventId(event.id)
        setSelectedTaskId(null)
        setAnchorDate(new Date(event.startsAt))
        setDetailsOpen(true)
        setDraftError(null)
      } else setDraftError('That event is not on this calendar any more.')
      onResourceHandled()
      return
    }
    if (isCalendarDraftResourceId(resourcePath)) {
      bridge
        .call(PLATFORM_BRIDGE_METHODS.STORAGE_READ_JSON, [
          {
            appSlug: CALENDAR_DRAFT_INTENT_STORAGE_SLUG,
            fileName: CALENDAR_DRAFT_INTENT_STORAGE_FILE,
          },
        ])
        .then(result => {
          if (cancelled) return
          const intentStore = normalizeCalendarDraftIntentStore(
            (result as { value?: unknown } | null)?.value,
          )
          const intent = intentStore.intents[resourcePath]
          if (!intent) {
            setDraftError('Calendar draft payload was not found.')
            return
          }
          const calendarId = firstEditableCalendarId(store)
          if (!calendarId) {
            setDraftError('No editable calendar is available for this draft.')
            return
          }
          setPendingInvite(null)
          setDetailsOpen(true)
          setPendingDraft({
            intent,
            title: intent.title,
            description: intent.description,
            calendarId,
            startsAt: toDateTimeLocalValue(intent.startsAt, displayTimeZone),
            endsAt: toDateTimeLocalValue(intent.endsAt, displayTimeZone),
          })
          setDraftError(null)
        })
        .catch(error => {
          if (cancelled) return
          setDraftError(calendarHandoffErrorMessage(error))
        })
        .finally(() => {
          if (!cancelled) onResourceHandled()
        })
    } else if (isCalendarInviteResourceId(resourcePath)) {
      bridge
        .call(PLATFORM_BRIDGE_METHODS.STORAGE_READ_JSON, [
          {
            appSlug: CALENDAR_INVITE_INTENT_STORAGE_SLUG,
            fileName: CALENDAR_INVITE_INTENT_STORAGE_FILE,
          },
        ])
        .then(result => {
          if (cancelled) return
          const intentStore = normalizeCalendarInviteIntentStore(
            (result as { value?: unknown } | null)?.value,
          )
          const intent = intentStore.intents[resourcePath]
          if (!intent) {
            setDraftError('Calendar invite payload was not found.')
            return
          }
          const calendarId = firstEditableCalendarId(store)
          if (!calendarId && !intent.autoCreate) {
            setDraftError('No editable calendar is available for this invite.')
            return
          }
          if (intent.autoCreate) {
            setPendingDraft(null)
            setPendingInvite(null)
            setStore(current => {
              const result = upsertMirroredInviteEvent(current, intent)
              setSelectedEventId(result.event.id)
              setSelectedTaskId(null)
              setAnchorDate(new Date(result.event.startsAt))
              setDetailsOpen(true)
              return result.store
            })
            setDraftError(null)
            void removeConsumedInviteIntent(resourcePath)
            return
          }
          setPendingDraft(null)
          setDetailsOpen(true)
          setPendingInvite({
            intent,
            title: intent.title,
            description: intent.description,
            calendarId,
            response: intent.response ?? 'needsAction',
          })
          setDraftError(null)
          // The intent now lives in pendingInvite state; delete it from the
          // shared file right away so it is not replayed forever.
          void removeConsumedInviteIntent(resourcePath)
        })
        .catch(error => {
          if (cancelled) return
          setDraftError(calendarHandoffErrorMessage(error))
        })
        .finally(() => {
          if (!cancelled) onResourceHandled()
        })
    } else if (isIcsFilePath(resourcePath)) {
      bridge
        .call<string>(PLATFORM_BRIDGE_METHODS.FS_READ, [resource.path])
        .then(content => {
          if (cancelled) return
          const invite = parseIcsFileInvite(String(content ?? ''))
          if (!invite) {
            setDraftError(
              'This .ics file could not be read as a calendar invite. Nothing was added.',
            )
            return
          }
          const calendarId = firstEditableCalendarId(store)
          if (!calendarId) {
            setDraftError('No editable calendar is available for this invite.')
            return
          }
          const intent = calendarInviteIntentFromIcsFile(invite, {
            path: resource.path,
            ...(resource.name ? { name: resource.name } : {}),
          })
          setPendingDraft(null)
          setDetailsOpen(true)
          setPendingInvite({
            intent,
            title: intent.title,
            description: intent.description,
            calendarId,
            response: intent.response ?? 'needsAction',
          })
          setDraftError(null)
        })
        .catch(error => {
          if (cancelled) return
          setDraftError(calendarHandoffErrorMessage(error))
        })
        .finally(() => {
          if (!cancelled) onResourceHandled()
        })
    }
    return () => {
      cancelled = true
    }
  }, [displayTimeZone, onResourceHandled, resource, store.calendars])

  // Operations-ledger convention (see AGENTS.md): record every meaningful
  // user interaction. Fire-and-forget — the ledger never blocks the UI.
  const recordUserOperation = (kind: string, summary: string): void => {
    void recordOperation({
      lane: 'user',
      kind,
      appSlug: 'calendar',
      summary,
    }).catch(() => undefined)
  }

  const shiftRange = (direction: number): void => {
    // Previous/Next should step by the unit the current view shows: a day in
    // day view, a month in month view, otherwise a week. Previously it always
    // moved 7 days, so Day view jumped a week and Month view only advanced a
    // month after crossing a week boundary.
    // The agendas step whole display-zone days, so a device DST change never skips or repeats one.
    if (compact || mobileAgenda) {
      setAnchorDate(current => shiftAgendaAnchor(current, direction, displayTimeZone))
      return
    }
    setAnchorDate(current => {
      const next = new Date(current)
      if (view === 'day') {
        next.setDate(next.getDate() + direction)
      } else if (view === 'threeDay') {
        next.setDate(next.getDate() + direction * 3)
      } else if (view === 'month') {
        // Normalize to the 1st first so month-length differences can't skip a
        // month (e.g. Jan 31 → Mar 3).
        next.setDate(1)
        next.setMonth(next.getMonth() + direction)
      } else {
        next.setDate(next.getDate() + direction * 7)
      }
      return next
    })
  }

  const createEvent = (): void => {
    const calendarId = firstEditableCalendarId(store)
    if (!calendarId) {
      setDraftError('No editable calendar is available.')
      return
    }
    const event = createDraftEvent(
      calendarId,
      instantFromZonedWallTime(
        dateKeyInTimeZone(anchorDate, displayTimeZone),
        availability.availableStartHour,
        0,
        displayTimeZone,
      ),
      'Draft event',
      displayTimeZone,
    )
    setStore(current => ({ ...current, events: [...current.events, event] }))
    recordUserOperation(
      'calendar.event.create',
      `Created draft event starting ${event.startsAt}`,
    )
    forceEditOnOpenRef.current = event.id
    setSelectedEventId(event.id)
    setSelectedTaskId(null)
    setDetailsOpen(true)
  }

  /**
   * Quick-add: "tomorrow 2:30pm Planning review" → a draft event at the
   * parsed time. The parser is forgiving; anything unparseable as a time
   * still becomes a titled draft at the default hour.
   */
  const [quickAddValue, setQuickAddValue] = useState('')
  const quickAddInputRef = useRef<HTMLInputElement>(null)
  const [nlpParsedPreview, setNlpParsedPreview] = useState<ParsedNlpEvent | null>(null)
  const quickAdd = (input: string): CalendarEvent | null => {
    const event = quickAddCalendarEvent(store, input, {
      timeZone: displayTimeZone,
    })
    if (!event) {
      setDraftError('No editable calendar is available.')
      return null
    }
    setStore(current => ({ ...current, events: [...current.events, event] }))
    recordUserOperation(
      'calendar.event.create',
      `Created draft event "${event.title}" via quick add`,
    )
    // The compact agenda stays on today; the full app goes to the day.
    if (!compact) setAnchorDate(new Date(event.startsAt))
    setSelectedEventId(event.id)
    setSelectedTaskId(null)
    setDraftError(null)
    setDetailsOpen(true)
    return event
  }

  const commitParsedNlpEvent = useCallback(
    (parsed: ParsedNlpEvent, lifecycle: 'active' | 'draft'): void => {
      const baseStore =
        resolveTimeblockCalendarId(latestStoreRef.current)
          ? latestStoreRef.current
          : ensureLocalCalendar(latestStoreRef.current).store
      const event = buildEventFromParsedNlp(baseStore, parsed, displayTimeZone, lifecycle)
      if (!event) {
        setDraftError('No editable calendar is available.')
        return
      }
      setStore(current => {
        const ensured = resolveTimeblockCalendarId(current)
          ? current
          : ensureLocalCalendar(current).store
        return { ...ensured, events: [...ensured.events, event] }
      })
      recordUserOperation(
        'calendar.event.create',
        lifecycle === 'draft'
          ? `Staged draft event "${event.title}" via NLP quick add`
          : `Added event "${event.title}" via NLP quick add`,
      )
      setQuickAddValue('')
      setNlpParsedPreview(null)
      if (!compact) setAnchorDate(new Date(event.startsAt))
      setSelectedEventId(event.id)
      setSelectedTaskId(null)
      setDraftError(null)
      if (lifecycle === 'draft') {
        setDetailsOpen(true)
      }
    },
    [compact, displayTimeZone],
  )

  // Proposal-First Auto-Timeblocking (Reclaim Killer) state
  const [autoTimeblockOpen, setAutoTimeblockOpen] = useState(false)
  const [autoTimeblockOverrides, setAutoTimeblockOverrides] = useState<
    Partial<AutoTimeblockConfig>
  >({
    horizonDays: 5,
    lunchBufferEnabled: true,
    focusDefenseHoursPerDay: 1.5,
    focusDefenseWindow: 'morning',
  })
  const [customTimeblockRequests, setCustomTimeblockRequests] = useState<
    TimeblockRequest[]
  >(() => {
    if (typeof window === 'undefined') return []
    const bus = getSharedProposalBus()
    return bus
      .list({ targetApp: 'purecalendar', status: 'pending' })
      .map(envelopeToTimeblockRequest)
      .filter((req): req is TimeblockRequest => req !== null)
  })
  const [dismissedTaskRequestIds, setDismissedTaskRequestIds] = useState<
    string[]
  >([])
  const [autoTimeblockPlan, setAutoTimeblockPlan] =
    useState<AutoTimeblockPlan | null>(null)
  const [lastAcceptedBatch, setLastAcceptedBatch] =
    useState<AcceptedTimeblockBatch | null>(null)
  const [liveBusRevision, setLiveBusRevision] = useState(0)

  const crossAppCandidates = useMemo<CrossAppProposalItem[]>(() => {
    if (!autoTimeblockOpen || typeof window === 'undefined') return []
    const keys = [
      'puretasks.calendarProposals',
      'puremail.calendarProposals',
      'purescience.calendarProposals',
    ]
    const collected: CrossAppProposalItem[] = []
    for (const key of keys) {
      try {
        const raw = window.localStorage?.getItem(key)
        if (!raw) continue
        const parsed = JSON.parse(raw) as unknown
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && typeof item === 'object' && typeof (item as { title?: unknown }).title === 'string') {
              collected.push(item as CrossAppProposalItem)
            }
          }
        }
      } catch {
        // Ignore malformed local outbox entries.
      }
    }
    return collected
  }, [autoTimeblockOpen, liveBusRevision])

  const effectiveTimeblockConfig = useMemo<AutoTimeblockConfig>(() => {
    const startKey = dateKeyInTimeZone(anchorDate, displayTimeZone)
    return DEFAULT_AUTO_TIMEBLOCK_CONFIG(displayTimeZone, startKey, {
      workingDays: availability.availableDays,
      workStartMinutes: (availability.availableStartHour ?? 9) * 60,
      workEndMinutes: (availability.availableEndHour ?? 17) * 60,
      ...autoTimeblockOverrides,
    })
  }, [
    anchorDate,
    availability.availableDays,
    availability.availableStartHour,
    availability.availableEndHour,
    autoTimeblockOverrides,
    displayTimeZone,
  ])

  const combinedTimeblockRequests = useMemo<TimeblockRequest[]>(() => {
    const dismissed = new Set(dismissedTaskRequestIds)
    const fromStore = openStoreTasksToRequests(store.tasks, store.events).filter(
      req => !dismissed.has(req.id),
    )
    const seen = new Set(fromStore.map(r => r.id))
    const extras = customTimeblockRequests.filter(req => !seen.has(req.id))
    return [...fromStore, ...extras]
  }, [store.tasks, store.events, dismissedTaskRequestIds, customTimeblockRequests])

  const runTimeblockProposalEngine = useCallback(
    (
      nextRequests: readonly TimeblockRequest[],
      nextConfig: AutoTimeblockConfig,
    ) => {
      const visibleCalIds = new Set(
        latestStoreRef.current.calendars.filter(c => c.visible).map(c => c.id),
      )
      const visibleEvs = latestStoreRef.current.events.filter(e =>
        visibleCalIds.has(e.calendarId),
      )
      // Proposal-First invariant: generateAutoTimeblockPlan NEVER mutates store.events!
      const plan = generateAutoTimeblockPlan(
        nextRequests,
        visibleEvs,
        { ...nextConfig, nowMs: Date.now() },
        { includeFocusDefense: nextConfig.focusDefenseHoursPerDay > 0 },
      )
      setAutoTimeblockPlan(plan)
    },
    [],
  )

  const handleGenerateTimeblockPlan = useCallback(() => {
    runTimeblockProposalEngine(combinedTimeblockRequests, effectiveTimeblockConfig)
  }, [
    combinedTimeblockRequests,
    effectiveTimeblockConfig,
    runTimeblockProposalEngine,
  ])

  const effectiveTimeblockConfigRef = useRef(effectiveTimeblockConfig)
  effectiveTimeblockConfigRef.current = effectiveTimeblockConfig
  const dismissedTaskRequestIdsRef = useRef(dismissedTaskRequestIds)
  dismissedTaskRequestIdsRef.current = dismissedTaskRequestIds
  const autoTimeblockPlanRef = useRef(autoTimeblockPlan)
  autoTimeblockPlanRef.current = autoTimeblockPlan
  const customTimeblockRequestsRef = useRef(customTimeblockRequests)
  customTimeblockRequestsRef.current = customTimeblockRequests

  // Live Cross-App Proposal Bus subscription: incoming PureMail / PureTasks calendar
  // proposals appear automatically as staged candidate timeblocks (Proposal-First)
  // WITHOUT resetting existing user Accept/Reject decisions on other candidates.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const bus = getSharedProposalBus()

    const stageNewLiveCandidate = (req: TimeblockRequest) => {
      const existingPlan = autoTimeblockPlanRef.current
      const visibleCalIds = new Set(
        latestStoreRef.current.calendars.filter(c => c.visible).map(c => c.id),
      )
      const visibleEvs = latestStoreRef.current.events.filter(e =>
        visibleCalIds.has(e.calendarId),
      )
      if (!existingPlan) {
        const dismissed = new Set(dismissedTaskRequestIdsRef.current)
        const fromStore = openStoreTasksToRequests(
          latestStoreRef.current.tasks,
          latestStoreRef.current.events,
        ).filter(r => !dismissed.has(r.id))
        const seen = new Set(fromStore.map(r => r.id))
        const nextCustom = customTimeblockRequestsRef.current.some(r => r.id === req.id)
          ? customTimeblockRequestsRef.current
          : [req, ...customTimeblockRequestsRef.current]
        const merged = [...fromStore, ...nextCustom.filter(r => !seen.has(r.id))]
        runTimeblockProposalEngine(merged, effectiveTimeblockConfigRef.current)
        return
      }
      // Preserve existing decisions & slots: plan ONLY the newly arrived request against busy + existing staged blocks.
      const syntheticBusy: CalendarEvent[] = existingPlan.proposals
        .filter(p => p.status === 'proposed' || p.status === 'accepted')
        .map(p => ({
          ...proposedTimeblockToDraftEvent(
            p,
            p.calendarId ?? 'personal',
            existingPlan.config.timeZone,
          ),
          id: `staged_busy_${p.id}`,
          lifecycle: 'active' as const,
        }))
      const deltaPlan = generateAutoTimeblockPlan(
        [req],
        [...visibleEvs, ...syntheticBusy],
        { ...effectiveTimeblockConfigRef.current, nowMs: Date.now() },
        { includeFocusDefense: false },
      )
      setAutoTimeblockPlan(prev => {
        if (!prev) return deltaPlan
        const alreadyHasProposal = prev.proposals.some(
          p => p.busEnvelopeId === req.busEnvelopeId || p.requestId === req.id,
        )
        const alreadyHasUnsched = prev.unschedulable.some(
          u => u.request.busEnvelopeId === req.busEnvelopeId || u.request.id === req.id,
        )
        return {
          ...prev,
          proposals: alreadyHasProposal ? prev.proposals : [...deltaPlan.proposals, ...prev.proposals],
          unschedulable: alreadyHasUnsched
            ? prev.unschedulable
            : [...deltaPlan.unschedulable, ...prev.unschedulable],
        }
      })
    }

    const unsubscribe = bus.subscribe(
      event => {
        const env = event.envelope
        if (env.targetApp !== 'purecalendar') return
        setLiveBusRevision(r => r + 1)

        if (env.status === 'pending') {
          const req = envelopeToTimeblockRequest(env)
          if (!req) return
          setCustomTimeblockRequests(prev => {
            if (prev.some(r => r.id === req.id)) return prev
            return [req, ...prev]
          })
          stageNewLiveCandidate(req)
          return
        }

        // Revoked (sender Undo) or decided on another device -> remove pending candidate & unschedulable entry cleanly
        const busReqId = `bus_${env.id}`
        setCustomTimeblockRequests(prev => prev.filter(r => r.id !== busReqId))
        setAutoTimeblockPlan(prev =>
          prev
            ? {
                ...prev,
                proposals: prev.proposals.filter(
                  p => !(p.busEnvelopeId === env.id && p.status === 'proposed'),
                ),
                unschedulable: prev.unschedulable.filter(
                  u => u.request.busEnvelopeId !== env.id && u.request.id !== busReqId,
                ),
              }
            : prev,
        )
      },
      { targetApp: 'purecalendar', status: 'all' },
    )

    void bus.syncFromCloud({ targetApp: 'purecalendar', status: 'all' })
    return unsubscribe
  }, [runTimeblockProposalEngine])

  // When Auto-Timeblock opens, refresh cloud proposals and auto-stage any live pending bus items
  useEffect(() => {
    if (!autoTimeblockOpen) return
    void getSharedProposalBus().syncFromCloud({ targetApp: 'purecalendar', status: 'all' })
    if (!autoTimeblockPlan && customTimeblockRequests.some(req => Boolean(req.busEnvelopeId))) {
      runTimeblockProposalEngine(combinedTimeblockRequests, effectiveTimeblockConfig)
    }
  }, [
    autoTimeblockOpen,
    autoTimeblockPlan,
    combinedTimeblockRequests,
    customTimeblockRequests,
    effectiveTimeblockConfig,
    runTimeblockProposalEngine,
  ])

  const handleAddTimeblockRequest = useCallback((req: TimeblockRequest) => {
    setCustomTimeblockRequests(prev => [...prev, req])
  }, [])

  const handleRemoveTimeblockRequest = useCallback((requestId: string) => {
    const removed = customTimeblockRequestsRef.current.find(r => r.id === requestId)
    setCustomTimeblockRequests(prev => prev.filter(r => r.id !== requestId))
    setDismissedTaskRequestIds(prev =>
      prev.includes(requestId) ? prev : [...prev, requestId],
    )
    if (removed?.busEnvelopeId) {
      void getSharedProposalBus().decide(removed.busEnvelopeId, 'dismiss')
      recordUserOperation(
        'calendar.proposal.dismiss',
        `Dismissed cross-app calendar proposal “${removed.title}”`,
      )
    }
  }, [])

  const handleImportCrossAppProposals = useCallback(
    (items?: CrossAppProposalItem[]) => {
      const source = items && items.length > 0 ? items : crossAppCandidates
      if (source.length === 0) return
      const normalized = normalizeCrossAppProposals(source)
      setCustomTimeblockRequests(prev => {
        const existingIds = new Set(prev.map(r => r.id))
        const added = normalized.filter(r => !existingIds.has(r.id))
        const next = [...prev, ...added]
        const dismissed = new Set(dismissedTaskRequestIds)
        const fromStore = openStoreTasksToRequests(
          latestStoreRef.current.tasks,
          latestStoreRef.current.events,
        ).filter(req => !dismissed.has(req.id))
        const seen = new Set(fromStore.map(r => r.id))
        const merged = [...fromStore, ...next.filter(r => !seen.has(r.id))]
        runTimeblockProposalEngine(merged, effectiveTimeblockConfig)
        return next
      })
    },
    [
      crossAppCandidates,
      dismissedTaskRequestIds,
      effectiveTimeblockConfig,
      runTimeblockProposalEngine,
    ],
  )

  const handleCommitProposals = useCallback(
    (proposalIds: string[], mode: 'active' | 'draft') => {
      if (!autoTimeblockPlan || proposalIds.length === 0) return
      const bus = getSharedProposalBus()
      // Claim/verify bus-backed proposals are still pending before creating calendar events.
      const eligibleIds = proposalIds.filter(id => {
        const prop = autoTimeblockPlan.proposals.find(p => p.id === id)
        if (!prop) return false
        if (!prop.busEnvelopeId) return true
        const latestEnv = bus.getById(prop.busEnvelopeId)
        return !latestEnv || latestEnv.status === 'pending'
      })
      if (eligibleIds.length === 0) {
        setDraftError('Selected cross-app proposal was already revoked or handled on another device.')
        return
      }
      // Never auto-publish private tasks/notes to a shared team calendar:
      // ensure a personal/local writable calendar exists before committing.
      const baseStore = resolveTimeblockCalendarId(latestStoreRef.current)
        ? latestStoreRef.current
        : ensureLocalCalendar(latestStoreRef.current).store
      const result = commitApprovedTimeblocks(
        baseStore,
        autoTimeblockPlan.proposals,
        eligibleIds,
        displayTimeZone,
        mode,
      )
      if (result.undoBatch) {
        setStore(result.store)
        setAutoTimeblockPlan(prev =>
          prev ? { ...prev, proposals: result.proposals } : prev,
        )
        setLastAcceptedBatch(result.undoBatch)
        // Propagate acceptance back to the Cross-App Proposal Bus for any live bus candidates
        const committedSet = new Set(result.undoBatch.proposalIds)
        for (const proposal of autoTimeblockPlan.proposals) {
          if (committedSet.has(proposal.id) && proposal.busEnvelopeId) {
            void bus.decide(proposal.busEnvelopeId, 'accept')
          }
        }
        recordUserOperation(
          'calendar.event.create',
          `Accepted ${result.undoBatch.createdEventIds.length} auto-timeblock proposal(s)`,
        )
      }
      if (result.conflictedIds.length > 0) {
        setDraftError(
          `${result.conflictedIds.length} proposed slot(s) conflicted with a newer calendar event and were skipped — click Propose Plan to refresh open slots.`,
        )
      }
    },
    [autoTimeblockPlan, displayTimeZone],
  )

  const handleAcceptTimeblock = useCallback(
    (proposalId: string) => {
      handleCommitProposals([proposalId], 'active')
    },
    [handleCommitProposals],
  )

  const handleAcceptAllTimeblocks = useCallback(() => {
    if (!autoTimeblockPlan) return
    const pendingIds = autoTimeblockPlan.proposals
      .filter(p => p.status === 'proposed')
      .map(p => p.id)
    handleCommitProposals(pendingIds, 'active')
  }, [autoTimeblockPlan, handleCommitProposals])

  const handleStageAllTimeblocksAsDrafts = useCallback(() => {
    if (!autoTimeblockPlan) return
    const pendingIds = autoTimeblockPlan.proposals
      .filter(p => p.status === 'proposed')
      .map(p => p.id)
    handleCommitProposals(pendingIds, 'draft')
  }, [autoTimeblockPlan, handleCommitProposals])

  const handleRejectTimeblock = useCallback((proposalId: string) => {
    const currentPlan = autoTimeblockPlanRef.current
    const target = currentPlan?.proposals.find(p => p.id === proposalId && p.status === 'proposed')
    setAutoTimeblockPlan(prev =>
      prev
        ? {
            ...prev,
            proposals: rejectProposedTimeblock(prev.proposals, proposalId),
          }
        : prev,
    )
    if (target?.busEnvelopeId) {
      void getSharedProposalBus().decide(target.busEnvelopeId, 'dismiss')
      recordUserOperation(
        'calendar.proposal.dismiss',
        `Dismissed cross-app calendar proposal “${target.title}”`,
      )
    }
  }, [])

  const handleRejectAllTimeblocks = useCallback(() => {
    const currentPlan = autoTimeblockPlanRef.current
    const busTargets = (currentPlan?.proposals ?? []).filter(
      p => p.status === 'proposed' && Boolean(p.busEnvelopeId),
    )
    setAutoTimeblockPlan(prev =>
      prev
        ? {
            ...prev,
            proposals: prev.proposals.map(p =>
              p.status === 'proposed' ? { ...p, status: 'rejected' as const } : p,
            ),
          }
        : prev,
    )
    if (busTargets.length > 0) {
      const bus = getSharedProposalBus()
      for (const target of busTargets) {
        if (target.busEnvelopeId) void bus.decide(target.busEnvelopeId, 'dismiss')
      }
      recordUserOperation(
        'calendar.proposal.dismiss',
        `Dismissed ${busTargets.length} cross-app calendar proposal(s)`,
      )
    }
  }, [])

  const handleUndoLastTimeblockAccept = useCallback(() => {
    if (!lastAcceptedBatch) return
    const result = undoAcceptedTimeblockBatch(
      latestStoreRef.current,
      autoTimeblockPlan?.proposals ?? [],
      lastAcceptedBatch,
    )
    setStore(result.store)
    setAutoTimeblockPlan(prev =>
      prev ? { ...prev, proposals: result.proposals } : prev,
    )
    // Reopen bus-backed proposals so the shared bus reflects that the acceptance was undone
    const undoneIds = new Set(lastAcceptedBatch.proposalIds)
    const bus = getSharedProposalBus()
    for (const prop of autoTimeblockPlan?.proposals ?? []) {
      if (undoneIds.has(prop.id) && prop.busEnvelopeId) {
        void bus.reopen(prop.busEnvelopeId)
      }
    }
    setLastAcceptedBatch(null)
    recordUserOperation(
      'calendar.event.undo',
      `Undid ${lastAcceptedBatch.createdEventIds.length} accepted timeblock(s)`,
    )
  }, [autoTimeblockPlan, lastAcceptedBatch])

  const handleApplyUnschedulableAction = useCallback(
    (requestId: string, action: UnschedulableQuickAction) => {
      let nextOverrides = autoTimeblockOverrides
      let nextCustom = customTimeblockRequests

      if (action.kind === 'shorten') {
        const existsCustom = customTimeblockRequests.some(r => r.id === requestId)
        if (existsCustom) {
          nextCustom = customTimeblockRequests.map(r =>
            r.id === requestId
              ? { ...r, durationMinutes: action.suggestedDurationMinutes }
              : r,
          )
        } else {
          const fromStore = combinedTimeblockRequests.find(r => r.id === requestId)
          if (fromStore) {
            setDismissedTaskRequestIds(prev =>
              prev.includes(requestId) ? prev : [...prev, requestId],
            )
            nextCustom = [
              ...customTimeblockRequests,
              {
                ...fromStore,
                id: `${requestId}_adj`,
                durationMinutes: action.suggestedDurationMinutes,
              },
            ]
          }
        }
        setCustomTimeblockRequests(nextCustom)
      } else if (action.kind === 'clear-deadline') {
        const existsCustom = customTimeblockRequests.some(r => r.id === requestId)
        if (existsCustom) {
          nextCustom = customTimeblockRequests.map(r =>
            r.id === requestId ? { ...r, deadline: undefined } : r,
          )
        } else {
          const fromStore = combinedTimeblockRequests.find(r => r.id === requestId)
          if (fromStore) {
            setDismissedTaskRequestIds(prev =>
              prev.includes(requestId) ? prev : [...prev, requestId],
            )
            nextCustom = [
              ...customTimeblockRequests,
              { ...fromStore, id: `${requestId}_adj`, deadline: undefined },
            ]
          }
        }
        setCustomTimeblockRequests(nextCustom)
      } else if (action.kind === 'extend-horizon') {
        nextOverrides = {
          ...autoTimeblockOverrides,
          horizonDays: action.suggestedHorizonDays,
        }
        setAutoTimeblockOverrides(nextOverrides)
      } else if (action.kind === 'disable-lunch') {
        nextOverrides = {
          ...autoTimeblockOverrides,
          lunchBufferEnabled: false,
        }
        setAutoTimeblockOverrides(nextOverrides)
      }

      const startKey = dateKeyInTimeZone(anchorDate, displayTimeZone)
      const recomputedConfig = DEFAULT_AUTO_TIMEBLOCK_CONFIG(
        displayTimeZone,
        startKey,
        {
          workingDays: availability.availableDays,
          workStartMinutes: (availability.availableStartHour ?? 9) * 60,
          workEndMinutes: (availability.availableEndHour ?? 17) * 60,
          ...nextOverrides,
        },
      )
      const dismissed = new Set(dismissedTaskRequestIds)
      if (action.kind === 'shorten' || action.kind === 'clear-deadline') {
        if (!customTimeblockRequests.some(r => r.id === requestId)) {
          dismissed.add(requestId)
        }
      }
      const fromStore = openStoreTasksToRequests(
        latestStoreRef.current.tasks,
        latestStoreRef.current.events,
      ).filter(req => !dismissed.has(req.id))
      const seen = new Set(fromStore.map(r => r.id))
      const recomputedRequests = [
        ...fromStore,
        ...nextCustom.filter(r => !seen.has(r.id)),
      ]
      runTimeblockProposalEngine(recomputedRequests, recomputedConfig)
    },
    [
      anchorDate,
      autoTimeblockOverrides,
      availability.availableDays,
      combinedTimeblockRequests,
      customTimeblockRequests,
      dismissedTaskRequestIds,
      displayTimeZone,
      runTimeblockProposalEngine,
    ],
  )

  const pendingTimeblockProposals = useMemo(
    () => (autoTimeblockPlan?.proposals ?? []).filter(p => p.status === 'proposed'),
    [autoTimeblockPlan],
  )

  // Told by the page holding this copy: what the person typed in its box. Each does what the matching button does.
  useHeldCommand((command, text) => {
    if (command === 'view') {
      const wanted = readHeldView(text)
      if (!wanted) return { ok: false, say: 'Say today or week.' }
      setDetailsOpen(false)
      setAnchorDate(new Date())
      calendarViewportRef.current?.scrollTo?.({ top: 0 })
      if (compact) return { ok: true, say: wanted === 'today' ? 'Today is at the top of your calendar.' : 'Showing the next seven days.' }
      changeView(wanted === 'today' ? 'day' : 'week')
      return { ok: true, say: wanted === 'today' ? 'Showing today.' : 'Showing this week.' }
    }
    if (command === 'event') {
      const input = text.trim()
      if (!input) return { ok: false, say: 'Say when and what, like: tomorrow 2:30pm Planning review.' }
      const event = quickAdd(input)
      if (!event) return { ok: false, say: 'There is no calendar here that can take an event.' }
      return { ok: true, say: describeQuickEvent(event, displayTimeZone) }
    }
    if (command === 'join') {
      const join = readJoin(store, Date.now(), text.trim() || undefined)
      const at = (startsAt: string): string => `${formatDayInTimeZone(startsAt, displayTimeZone)}, ${formatTimeInTimeZone(startsAt, displayTimeZone)}`
      if (join.kind === 'open') {
        void openExternalUrl(join.url)
        return { ok: true, say: `Opening the call for ${join.title}.` }
      }
      if (join.kind === 'no-link') return { ok: false, say: `${join.title} has no call link.` }
      if (join.kind === 'choose') return { ok: true, say: 'Which one?', choices: join.events.map(event => ({ label: event.title, detail: `${at(event.startsAt)}${event.hasLink ? '' : ', no call link'}`, text: event.key })) }
      return { ok: true, say: join.next ? `Nothing’s about to start. Next is ${join.next.title}, ${at(join.next.startsAt)}.` : 'Nothing’s about to start, and there’s nothing in the next 30 days.' }
    }
    return { ok: false, say: 'Calendar can’t do that.' }
  })

  const createEventOnDay = (
    day: Date,
    hour = availability.availableStartHour,
    minute = 0,
  ): void => {
    const dayKey = dateKeyInTimeZone(day, displayTimeZone)
    createEventOnDayRange(
      dayKey,
      hour * 60 + minute,
      hour * 60 + minute + DEFAULT_CLICK_MINUTES,
    )
  }

  const createEventOnDayRange = (
    dayKey: string,
    startMinutes: number,
    endMinutes: number,
  ): void => {
    const calendarId = firstEditableCalendarId(store)
    if (!calendarId) {
      setSelectedRangeError('No editable calendar is available.')
      return
    }
    const range = normalizedRange(startMinutes, endMinutes)
    const startsAt = instantFromZonedWallTime(
      dayKey,
      Math.floor(range.startMinutes / 60),
      range.startMinutes % 60,
      displayTimeZone,
    )
    const event = createDraftEvent(
      calendarId,
      startsAt,
      'New event',
      displayTimeZone,
    )
    event.endsAt = instantFromZonedWallTime(
      dayKey,
      Math.floor(range.endMinutes / 60),
      range.endMinutes % 60,
      displayTimeZone,
    )
    setStore(current => ({ ...current, events: [...current.events, event] }))
    recordUserOperation(
      'calendar.event.create',
      `Created draft event starting ${startsAt}`,
    )
    if (!compact) setAnchorDate(new Date(startsAt))
    forceEditOnOpenRef.current = event.id
    setSelectedEventId(event.id)
    setSelectedTaskId(null)
    setSelectedRangeError(null)
    setDetailsOpen(true)
  }

  const updateSelectedEvent = (patch: Partial<CalendarEvent>): void => {
    if (!selectedEvent) return
    if (!canEditCalendarEvent(store, selectedEvent)) {
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    if (
      patch.calendarId &&
      !store.calendars.some(
        calendar => calendar.id === patch.calendarId && !calendar.readOnly,
      )
    ) {
      setSelectedRangeError('Choose an editable calendar.')
      return
    }
    if (selectedEvent.recurrenceRule) {
      const nextSelectedEventId = selectedEventIdForRecurringScope(
        selectedEvent,
        recurrenceEditScope,
      )
      if (eventEditing) {
        forceEditOnOpenRef.current = nextSelectedEventId
      }
      setStore(current => ({
        ...current,
        events: applyRecurringEventEdit(
          current.events,
          selectedEvent,
          patch,
          recurrenceEditScope,
        ),
      }))
      setSelectedEventId(nextSelectedEventId)
      return
    }
    setStore(current => ({
      ...current,
      events: current.events.map(event =>
        event.id === selectedEvent.id
          ? { ...event, ...patch, syncState: 'pending' }
          : event,
      ),
    }))
  }

  const updateSelectedEventAttendees = (input: string): void => {
    if (!selectedEvent) return
    if (!canEditCalendarEvent(store, selectedEvent)) return
    const existingResponses = new Map(
      selectedEvent.attendees.map(attendee => [
        attendee.email.toLowerCase(),
        attendee.response,
      ]),
    )
    updateSelectedEvent({
      attendees: parseEventAttendeesText(input).map(attendee => ({
        ...attendee,
        response:
          existingResponses.get(attendee.email.toLowerCase()) ??
          attendee.response,
      })),
    })
  }

  const [findingTime, setFindingTime] = useState(false)
  const findTeamTime = async (): Promise<void> => {
    if (!selectedEvent || !team.meta) return
    const people = selectedEvent.attendees
      .map(attendee => teammateId(attendee.email))
      .filter((id): id is string => !!id)
    const minutes = Math.max(15, Math.round((Date.parse(selectedEvent.endsAt) - Date.parse(selectedEvent.startsAt)) / 60_000) || 30)
    const from = new Date(Math.max(Date.now(), Date.parse(selectedEvent.startsAt) || Date.now()))
    const to = new Date(from.getTime() + 15 * 86_400_000)
    setFindingTime(true)
    setSelectedRangeError(null)
    try {
      const busy = await team.busy(people, from.toISOString(), to.toISOString())
      const own = [Date.parse(selectedEvent.startsAt), Date.parse(selectedEvent.endsAt)]
      const times = busy
        .flatMap(person => person.times)
        // This meeting, already booked, does not keep anyone from itself.
        .filter(time => !(teamServerId(selectedEvent.id) && Date.parse(time.start) === own[0] && Date.parse(time.end) === own[1]))
      const slot = firstFreeTime(times, {
        from,
        minutes,
        workStart: availability.availableStartHour,
        workEnd: availability.availableEndHour,
        days: availability.availableDays,
        timeZone: displayTimeZone,
      })
      if (!slot) {
        setSelectedRangeError('No time in the next fortnight, within your available hours, suits everyone.')
        return
      }
      updateSelectedEvent({ startsAt: slot.start, endsAt: slot.end, timeZone: displayTimeZone })
    } catch (error) {
      setSelectedRangeError(`Could not see when people are free. (${error instanceof Error ? error.message : String(error)})`)
    } finally {
      setFindingTime(false)
    }
  }

  const [rsvpBusy, setRsvpBusy] = useState(false)
  const rsvpInFlight = useRef(false)
  // Only a connected identity may respond.
  const accountEmails = useMemo(
    () =>
      [
        ...store.accounts.map(account => account.email),
        ...(googleStatus?.email ? [googleStatus.email] : []),
      ].filter(Boolean),
    [store.accounts, googleStatus?.email],
  )
  const selectedEventRsvpAttendee = selectedEvent
    ? resolveRsvpAttendee(selectedEvent, accountEmails)
    : undefined

  const rsvpSelectedEvent = (
    response: EventAttendee['response'],
    attendeeEmail?: string,
  ): void => {
    if (!selectedEvent) return
    if (isTeamEvent(selectedEvent)) {
      const answer = teamResponse(response)
      if (!answer || rsvpInFlight.current) return
      const eventId = selectedEvent.id
      rsvpInFlight.current = true
      setRsvpBusy(true)
      setSelectedRangeError(null)
      void team
        .respond(eventId, answer)
        .then(() => recordUserOperation('calendar.event.rsvp', `Answered ${answer} to ${selectedEvent.title}`))
        .catch((error: unknown) => {
          setSelectedRangeError(`Your answer was not sent. (${error instanceof Error ? error.message : String(error)})`)
        })
        .finally(() => { rsvpInFlight.current = false; setRsvpBusy(false) })
      return
    }
    if (!canEditCalendarEvent(store, selectedEvent)) {
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    const selfEmail = resolveRsvpAttendee(selectedEvent, accountEmails)?.email
    if (attendeeEmail && attendeeEmail !== selfEmail) return
    if (!selfEmail || rsvpInFlight.current || selectedEvent.status === 'cancelled') return
    // A Google-backed event routes through provider.rsvp, which resolves the
    // account's own attendee copy and deliberately avoids sendUpdates — a
    // full PATCH with sendUpdates=all would email every guest about our own
    // response. The local copy is updated optimistically WITHOUT marking it
    // pending, so the generic push loop does not also send that PATCH.
    const eventId = selectedEvent.id
    const providerEligible =
      calendarProvider !== null &&
      parseGoogleEventLocalId(eventId) !== null &&
      !eventId.includes('#')
    if (providerEligible && calendarProvider) {
      rsvpInFlight.current = true
      setRsvpBusy(true)
      setSelectedRangeError(null)
      void calendarProvider
        .rsvp(eventId, response)
        .then(remote => {
          recordUserOperation('calendar.event.rsvp', `Sent ${response} response`)
          setStore(current => ({
            ...current,
            events: current.events.map(event =>
              event.id === eventId
                ? {
                    ...remote,
                    // Keep local-only enrichments Google does not round-trip.
                    reminders: event.reminders,
                    linkedItems: event.linkedItems,
                  }
                : event,
            ),
          }))
        })
        .catch((error: unknown) => {
          const message =
            error instanceof Error ? error.message : String(error)
          console.warn('[purecalendar] provider RSVP failed:', message)
          setSelectedRangeError(`Could not send the RSVP to Google. (${message})`)
        })
        .finally(() => { rsvpInFlight.current = false; setRsvpBusy(false) })
      return
    }

    setSelectedRangeError('Respond from the original invitation in Mail so the organizer receives your reply.')
  }

  const commitRecurringEventEdit = (
    event: CalendarEvent,
    patch: Partial<CalendarEvent>,
  ): void => {
    if (!canEditCalendarEvent(store, event)) {
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    const nextSelectedEventId = selectedEventIdForRecurringScope(
      event,
      recurrenceEditScope,
    )
    setStore(current => ({
      ...current,
      events: applyRecurringEventEdit(
        current.events,
        event,
        patch,
        recurrenceEditScope,
      ),
    }))
    setSelectedEventId(nextSelectedEventId)
    setSelectedTaskId(null)
    setDetailsOpen(true)
  }

  const openTaskDetail = (task: CalendarTask): void => {
    const startsAt = task.scheduledStart ?? task.dueAt
    if (startsAt && !compact) setAnchorDate(new Date(startsAt))
    setSelectedEventId(null)
    setSelectedTaskId(task.id)
    setDetailsOpen(true)
  }

  const updateSelectedTask = (
    task: CalendarTask,
    patch: Partial<
      Pick<
        CalendarTask,
        | 'title'
        | 'dueAt'
        | 'scheduledStart'
        | 'scheduledEnd'
        | 'sourceLabel'
        | 'status'
      >
    >,
  ): void => {
    setStore(current => ({
      ...current,
      tasks: current.tasks.map(item =>
        item.id === task.id ? updateCalendarTask(item, patch) : item,
      ),
    }))
    setSelectedTaskId(task.id)
  }

  const retrySelectedEventSync = (): void => {
    if (!selectedEvent) return
    setStore(current =>
      recoverCalendarEventSync(current, selectedEvent.id, 'retry'),
    )
  }

  const resolveSelectedEventSync = (): void => {
    if (!selectedEvent) return
    setStore(current =>
      recoverCalendarEventSync(current, selectedEvent.id, 'resolve'),
    )
  }

  const retrySelectedTaskSync = (): void => {
    if (!selectedTask) return
    setStore(current =>
      recoverCalendarTaskSync(current, selectedTask.id, 'retry'),
    )
  }

  const resolveSelectedTaskSync = (): void => {
    if (!selectedTask) return
    setStore(current =>
      recoverCalendarTaskSync(current, selectedTask.id, 'resolve'),
    )
  }

  const createPendingDraftEvent = (): void => {
    if (!pendingDraft) return
    if (
      !writableCalendars.some(
        calendar => calendar.id === pendingDraft.calendarId,
      )
    ) {
      setDraftError('Choose an editable calendar before creating the event.')
      return
    }
    const startsAt = dateTimeLocalToIso(pendingDraft.startsAt, displayTimeZone)
    const endsAt = dateTimeLocalToIso(pendingDraft.endsAt, displayTimeZone)
    if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) {
      setDraftError(
        'Choose a valid start and end time before creating the event.',
      )
      return
    }
    const event = createEventFromCalendarDraftIntent(
      {
        ...pendingDraft.intent,
        title: pendingDraft.title,
        description: pendingDraft.description,
      },
      pendingDraft.calendarId,
      startsAt,
      endsAt,
      Date.now(),
      displayTimeZone,
    )
    setStore(current => ({ ...current, events: [...current.events, event] }))
    recordUserOperation(
      'calendar.event.create',
      `Created event "${event.title}" from a mail draft handoff`,
    )
    setSelectedEventId(event.id)
    setSelectedTaskId(null)
    setAnchorDate(new Date(startsAt))
    setPendingDraft(null)
    setDraftError(null)
    setDetailsOpen(true)
  }

  const createPendingInviteEvent = (): void => {
    if (!pendingInvite) return
    if (
      !writableCalendars.some(
        calendar => calendar.id === pendingInvite.calendarId,
      )
    ) {
      setDraftError('Choose an editable calendar before confirming the invite.')
      return
    }
    const intent: CalendarInviteIntent = {
      ...pendingInvite.intent,
      title: pendingInvite.title,
      description: pendingInvite.description,
      response: pendingInvite.response,
    }
    setStore(current => {
      const result = upsertInviteEvent(
        current,
        intent,
        pendingInvite.calendarId,
        pendingInvite.response,
      )
      setSelectedEventId(result.event.id)
      setSelectedTaskId(null)
      setAnchorDate(new Date(result.event.startsAt))
      setDetailsOpen(true)
      return result.store
    })
    recordUserOperation(
      'calendar.event.create',
      `Applied mail invite "${intent.title}"`,
    )
    setPendingInvite(null)
    setDraftError(null)
  }

  const moveSelectedTomorrow = (): void => {
    if (!selectedEvent) return
    if (!canEditCalendarEvent(store, selectedEvent)) {
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    const moved = moveEvent(
      selectedEvent,
      new Date(
        Date.parse(selectedEvent.startsAt) + 24 * 60 * 60 * 1000,
      ).toISOString(),
    )
    if (selectedEvent.recurrenceRule) {
      updateSelectedEvent({
        startsAt: moved.startsAt,
        endsAt: moved.endsAt,
        timeZone: moved.timeZone,
      })
      return
    }
    rememberGestureUndo('move', selectedEvent, moved)
    setStore(current => ({
      ...current,
      events: current.events.map(event =>
        event.id === selectedEvent.id ? moved : event,
      ),
    }))
  }

  const duplicateSelectedEvent = (): void => {
    if (!selectedEvent) return
    const calendarId = firstEditableCalendarId(store)
    if (!calendarId) {
      setSelectedRangeError('No editable calendar is available.')
      return
    }
    const duplicated = duplicateEvent(
      selectedEvent,
      new Date(
        Date.parse(selectedEvent.startsAt) + 60 * 60 * 1000,
      ).toISOString(),
    )
    setStore(current => ({
      ...current,
      events: [...current.events, { ...duplicated, calendarId }],
    }))
    setSelectedEventId(duplicated.id)
    setSelectedTaskId(null)
    setDetailsOpen(true)
  }

  const downloadSelectedEvent = (): void => {
    if (!selectedEvent) return
    // Exports the event as a single VEVENT (its base occurrence). A recurring
    // series' RRULE is intentionally not written — "download this event to
    // share" targets the occurrence, and a mis-serialized rule is worse than
    // none.
    const ics = generateIcsEventExport({
      uid: selectedEvent.externalUid || selectedEvent.id,
      timestamp: new Date().toISOString(),
      title: selectedEvent.title,
      ...(selectedEvent.description
        ? { description: selectedEvent.description }
        : {}),
      ...(selectedEvent.location ? { location: selectedEvent.location } : {}),
      startsAt: selectedEvent.startsAt,
      endsAt: selectedEvent.endsAt,
      ...(selectedEvent.allDay ? { allDay: true } : {}),
    })
    const slug =
      selectedEvent.title
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'event'
    void saveTextFile(ics, {
      defaultName: `${slug}.ics`,
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    }).then(saved => {
      if (saved) {
        recordUserOperation(
          'calendar.event.export',
          `Exported "${selectedEvent.title}" as .ics`,
        )
      }
    }).catch(error => {
      setSelectedRangeError(
        error instanceof Error
          ? `Could not save the .ics file: ${error.message}`
          : 'Could not save the .ics file.',
      )
    })
  }

  const handleImportIcsFile = async (file: File): Promise<void> => {
    try {
      const text = await file.text()
      const currentStore = latestStoreRef.current
      const existingEditable = firstEditableCalendarId(currentStore)
      const target = existingEditable
        ? { store: currentStore, calendarId: existingEditable }
        : ensureLocalCalendar(currentStore)
      const { store: nextStore, summary } = importIcsIntoStore(
        target.store,
        text,
        target.calendarId,
        displayTimeZone,
      )
      setStore(nextStore)
      setIcsImportSummary(summary)
      if (summary.added > 0 || summary.updated > 0) {
        recordUserOperation(
          'calendar.ics.import',
          `Imported ${summary.added} added, ${summary.updated} updated from "${file.name}"`,
        )
      }
    } catch (error) {
      setIcsImportSummary({
        added: 0,
        updated: 0,
        skipped: 0,
        failed: 1,
        errors: [
          error instanceof Error ? error.message : 'Could not read .ics file.',
        ],
      })
    }
  }

  const handleExportScopedIcs = (): void => {
    setIcsExportError(null)
    const exported = exportStoreToIcs(store, {
      calendarId: icsExportCalendarId,
      ...(icsExportFrom ? { startDate: icsExportFrom } : {}),
      ...(icsExportTo ? { endDate: icsExportTo } : {}),
      timeZone: displayTimeZone,
    })
    void saveTextFile(exported.ics, {
      defaultName: exported.fileName,
      filters: [{ name: 'iCalendar', extensions: ['ics'] }],
    })
      .then(saved => {
        if (saved) {
          recordUserOperation(
            'calendar.ics.export',
            `Exported ${exported.count} event(s) as .ics`,
          )
        }
      })
      .catch(error => {
        setIcsExportError(
          error instanceof Error
            ? `Could not export .ics: ${error.message}`
            : 'Could not export .ics.',
        )
      })
  }

  const deleteSelectedEvent = (): void => {
    if (!selectedEvent) return
    if (!canEditCalendarEvent(store, selectedEvent)) {
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    // For recurring series, honour recurrenceEditScope ('this' excludes one
    // occurrence, 'following' truncates, 'all' removes the base event with a
    // provider tombstone).
    setStore(current =>
      selectedEvent.recurrenceRule
        ? removeRecurringEventOccurrence(
            current,
            selectedEvent,
            recurrenceEditScope,
          )
        : removeEventWithTombstone(current, selectedEvent.id),
    )
    recordUserOperation(
      'calendar.event.delete',
      `Deleted event "${selectedEvent.title}"`,
    )
    setPendingEventDelete(false)
    setSelectedEventId(null)
    setDetailsOpen(false)
  }

  const changeView = (nextView: CalendarView): void => {
    if (mobile) {
      // The phone's own choice: the desk's saved view stays as it was.
      setMobileView(nextView)
      return
    }
    setSavedView(nextView)
    // Persistence rides on the store.settings effect — no per-handler merge.
    setStore(current => ({
      ...current,
      settings: {
        ...current.settings,
        viewMode: nextView,
      },
    }))
  }

  const showDropConnected = (eventId: string): void => {
    if (landedEventTimeoutRef.current !== null) {
      window.clearTimeout(landedEventTimeoutRef.current)
    }
    setLandedEventId(eventId)
    landedEventTimeoutRef.current = window.setTimeout(() => {
      setLandedEventId(null)
      landedEventTimeoutRef.current = null
    }, 520)
  }

  // The provider reads these at fetch time (it is built once at boot).
  useEffect(() => {
    setGoogleCalendarPreferences({
      ...(store.settings.googleExtraCalendarIds
        ? { extraCalendarIds: store.settings.googleExtraCalendarIds }
        : {}),
      ...(store.settings.removedCalendarIds
        ? { removedCalendarIds: store.settings.removedCalendarIds }
        : {}),
    })
  }, [store.settings.googleExtraCalendarIds, store.settings.removedCalendarIds])

  const [calendarEditId, setCalendarEditId] = useState<string | null>(null)
  const [calendarRemoveArmedId, setCalendarRemoveArmedId] = useState<
    string | null
  >(null)
  const [addCalendarMode, setAddCalendarMode] = useState<
    null | 'local' | 'google' | 'ics'
  >(null)
  const [addCalendarDraft, setAddCalendarDraft] = useState('')
  const [addCalendarBusy, setAddCalendarBusy] = useState(false)
  const [addCalendarError, setAddCalendarError] = useState<string | null>(null)

  // Settings keeps its own draft. Sharing the drawer's would mean typing in
  // one place quietly arms the other, and adding from here would leave the
  // drawer sitting open mid-add.
  const [settingsCalendarDraft, setSettingsCalendarDraft] = useState('')

  const submitSettingsCalendar = (): void => {
    const value = settingsCalendarDraft.trim()
    if (!value) return
    if (selectedCalendarProviderId === 'ics') {
      addIcsFeedFromUrl(value)
    } else if (selectedCalendarProviderId === 'local') {
      addLocalCalendarNamed(value)
    }
    setSettingsCalendarDraft('')
  }

  const closeAddCalendar = (): void => {
    setAddCalendarMode(null)
    setAddCalendarDraft('')
    setAddCalendarError(null)
    setAddCalendarBusy(false)
  }

  const addIcsFeedFromUrl = (raw: string): void => {
    const url = parseIcsFeedUrl(raw)
    if (!url) {
      setAddCalendarError(
        'That needs to be an https .ics address or a webcal:// link.',
      )
      return
    }
    setStore(current => {
      const feeds = current.settings.icsFeeds ?? []
      if (feeds.some(feed => feed.url === url)) return current
      return {
        ...current,
        settings: {
          ...current.settings,
          icsFeeds: [
            ...feeds,
            {
              id: `ics_${Date.now().toString(36)}`,
              label: labelForIcsFeedUrl(url),
              url,
              visible: true,
            },
          ],
        },
      }
    })
    recordUserOperation(
      'calendar.calendar.add',
      `Subscribed to ICS feed ${labelForIcsFeedUrl(url)}`,
    )
    closeAddCalendar()
  }

  const addLocalCalendarNamed = (name: string): void => {
    if (!name.trim()) return
    setStore(current => {
      const used = new Set(current.calendars.map(calendar => calendar.color))
      const color =
        FALLBACK_EVENT_CATEGORY_SEQUENCE.find(item => !used.has(item)) ??
        FALLBACK_EVENT_CATEGORY_SEQUENCE[
          current.calendars.length % FALLBACK_EVENT_CATEGORY_SEQUENCE.length
        ]!
      return addLocalCalendar(current, { name, color }).store
    })
    recordUserOperation(
      'calendar.calendar.add',
      `Created local calendar "${name.trim()}"`,
    )
    closeAddCalendar()
  }

  /**
   * Add a shared Google calendar by address. It is fetched by id rather
   * than subscribed in Google, so no extra OAuth scope is needed: the
   * events scope already reads any calendar this account can see.
   */
  const addGoogleCalendarById = async (raw: string): Promise<void> => {
    // Accepts the calendar id, or the share link Google actually hands
    // people (the id is base64 inside its `cid`).
    const calendarId = parseCalendarAddress(raw)
    if (!calendarId) {
      if (raw.trim()) {
        setAddCalendarError(
          'That does not look like a calendar address or Google calendar link.',
        )
      }
      return
    }
    const googleProvider = calendarProvider as
      | { describeCalendar?: (id: string) => Promise<{
          id: string
          name: string
          color?: string
        }> }
      | null
    if (!googleProvider?.describeCalendar) {
      setAddCalendarError('Connect Google Calendar first.')
      return
    }
    setAddCalendarBusy(true)
    setAddCalendarError(null)
    try {
      const described = await googleProvider.describeCalendar(calendarId)
      setStore(current => {
        if (current.calendars.some(item => item.id === described.id)) {
          return current
        }
        const extras = new Set(
          current.settings.googleExtraCalendarIds ?? [],
        )
        extras.add(described.id)
        return {
          ...current,
          calendars: [
            ...current.calendars,
            {
              id: described.id,
              sourceId: current.calendars[0]?.sourceId ?? 'src_google',
              name: described.name,
              color: described.color ?? EVENT_CATEGORY_COLORS.fallback,
              visible: true,
              readOnly: true,
            },
          ],
          settings: {
            ...current.settings,
            googleExtraCalendarIds: [...extras],
            removedCalendarIds: (
              current.settings.removedCalendarIds ?? []
            ).filter(id => id !== described.id),
          },
        }
      })
      recordUserOperation(
        'calendar.calendar.add',
        `Added shared Google calendar "${described.name}"`,
      )
      closeAddCalendar()
      void refreshFromProvider()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setAddCalendarError(
        /404|not found/i.test(message)
          ? 'No calendar at that address, or it is not shared with this account.'
          : message,
      )
    } finally {
      setAddCalendarBusy(false)
    }
  }

  const openSearchResult = (
    result: ReturnType<typeof searchCalendarStore>[number],
  ): void => {
    if (result.startsAt) setAnchorDate(new Date(result.startsAt))
    if (result.eventId) {
      setSelectedEventId(result.eventId)
      setSelectedTaskId(null)
      setDetailsOpen(true)
    }
    if (result.taskId) {
      const task = store.tasks.find(item => item.id === result.taskId)
      if (task) openTaskDetail(task)
      else setSelectedEventId(null)
      setDetailsOpen(true)
    }
    setSearchOpen(false)
  }

  const rememberEventUndo = (undo: CalendarEventUndo | null): void => {
    if (!undo) return
    setEventUndoStack(current => [...current.slice(-19), undo])
  }

  const rememberGestureUndo = (
    action: CalendarEventUndo['action'],
    before: CalendarEvent,
    after: CalendarEvent | undefined,
  ): void => {
    if (!after) return
    if (before.startsAt === after.startsAt && before.endsAt === after.endsAt)
      return
    rememberEventUndo({
      id: `calendar_undo_${before.id}_${Date.now()}`,
      eventId: before.id,
      action,
      before,
      after,
      createdAt: new Date().toISOString(),
    })
  }

  const undoLastEventChange = (): void => {
    // State updaters must stay pure — the previous version called setStore
    // and three other setters INSIDE the setEventUndoStack updater, which
    // StrictMode double-invokes: one Ctrl-Z could apply the undo delta twice.
    const undo = eventUndoStack[eventUndoStack.length - 1]
    if (!undo) return
    setEventUndoStack(current => current.slice(0, -1))
    setStore(storeCurrent => undoCalendarEventChange(storeCurrent, undo))
    setSelectedEventId(undo.eventId)
    setSelectedTaskId(null)
    setDetailsOpen(true)
  }

  const updateEventById = (
    eventId: string,
    patch: Partial<CalendarEvent>,
  ): void => {
    setStore(current => ({
      ...current,
      events: current.events.map(event =>
        event.id === eventId && canEditCalendarEvent(current, event)
          ? { ...event, ...patch, syncState: 'pending' }
          : event,
      ),
    }))
  }

  const moveEventById = (eventId: string, startsAt: string): void => {
    setStore(current => {
      return {
        ...current,
        events: current.events.map(event =>
          event.id === eventId && canEditCalendarEvent(current, event)
            ? moveEvent(event, startsAt)
            : event,
        ),
      }
    })
  }

  const pointerMinutesForDay = (
    dayKey: string,
    clientY: number,
  ): number | null => {
    const body = timedBodyRefs.current[dayKey]
    if (!body) return null
    const bounds = body.getBoundingClientRect()
    return snapMinutes(((clientY - bounds.top) / HOUR_HEIGHT) * 60)
  }

  const pointerDayPosition = (
    clientX: number,
    clientY: number,
  ): { dayKey: string; minutes: number } | null => {
    for (const [dayKey, body] of Object.entries(timedBodyRefs.current)) {
      if (!body) continue
      const bounds = body.getBoundingClientRect()
      if (clientX < bounds.left || clientX > bounds.right) continue
      return {
        dayKey,
        minutes: snapMinutes(((clientY - bounds.top) / HOUR_HEIGHT) * 60),
      }
    }
    return null
  }

  const handleGridPointerDown = (
    dayKey: string,
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if (
      (event.target as HTMLElement).closest(
        '[data-calendar-event], [data-resize-handle]',
      )
    )
      return
    const minutes = pointerMinutesForDay(dayKey, event.clientY)
    if (minutes === null) return
    event.currentTarget.setPointerCapture(event.pointerId)
    event.preventDefault()
    setGridDraft({
      dayKey,
      pointerId: event.pointerId,
      startMinutes: minutes,
      endMinutes: Math.min(DAY_END_HOUR * 60, minutes + DEFAULT_CLICK_MINUTES),
    })
  }

  const handleGridPointerMove = (
    dayKey: string,
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if (
      !gridDraft ||
      gridDraft.pointerId !== event.pointerId ||
      gridDraft.dayKey !== dayKey
    )
      return
    const minutes = pointerMinutesForDay(dayKey, event.clientY)
    if (minutes === null) return
    event.preventDefault()
    setGridDraft(current =>
      current ? { ...current, endMinutes: minutes } : current,
    )
  }

  const handleGridPointerUp = (
    dayKey: string,
    event: React.PointerEvent<HTMLDivElement>,
  ): void => {
    if (
      !gridDraft ||
      gridDraft.pointerId !== event.pointerId ||
      gridDraft.dayKey !== dayKey
    )
      return
    event.preventDefault()
    const latestEnd =
      pointerMinutesForDay(dayKey, event.clientY) ?? gridDraft.endMinutes
    if (shareMode) {
      addProposedSlotRange(dayKey, gridDraft.startMinutes, latestEnd)
    } else {
      createEventOnDayRange(dayKey, gridDraft.startMinutes, latestEnd)
    }
    setGridDraft(null)
  }

  const beginEventDrag = (
    eventItem: CalendarEvent,
    dayKey: string,
    pointerEvent: React.PointerEvent<HTMLElement>,
  ): void => {
    if ((pointerEvent.target as HTMLElement).closest('[data-resize-handle]'))
      return
    pointerEvent.stopPropagation()
    pointerEvent.preventDefault()
    if (!canEditCalendarEvent(store, eventItem)) {
      setSelectedEventId(eventItem.id)
      setSelectedTaskId(null)
      setDetailsOpen(true)
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId)
    const minutes = pointerMinutesForDay(dayKey, pointerEvent.clientY)
    if (minutes === null) return
    setSelectedEventId(eventItem.id)
    setSelectedTaskId(null)
    setSelectedRangeError(null)
    setDragState({
      dayKey,
      eventId: eventItem.id,
      moved: false,
      originalEvent: eventItem,
      pointerId: pointerEvent.pointerId,
      startClientX: pointerEvent.clientX,
      startClientY: pointerEvent.clientY,
      targetDayKey: dayKey,
      pointerOffsetMinutes: Math.max(
        0,
        minutes - minutesFromIso(eventItem.startsAt, displayTimeZone),
      ),
    })
  }

  const beginEventResize = (
    eventItem: CalendarEvent,
    dayKey: string,
    edge: 'start' | 'end',
    pointerEvent: React.PointerEvent<HTMLSpanElement>,
  ): void => {
    pointerEvent.stopPropagation()
    pointerEvent.preventDefault()
    if (!canEditCalendarEvent(store, eventItem)) {
      setSelectedEventId(eventItem.id)
      setSelectedTaskId(null)
      setDetailsOpen(true)
      setSelectedRangeError('This calendar is read-only.')
      return
    }
    pointerEvent.currentTarget.setPointerCapture(pointerEvent.pointerId)
    setSelectedEventId(eventItem.id)
    setSelectedTaskId(null)
    setSelectedRangeError(null)
    setResizeState({
      dayKey,
      edge,
      eventId: eventItem.id,
      originalEvent: eventItem,
      originalStartMinutes: minutesFromIso(eventItem.startsAt, displayTimeZone),
      originalEndMinutes: minutesFromIso(eventItem.endsAt, displayTimeZone),
      pointerId: pointerEvent.pointerId,
    })
  }

  useEffect(() => {
    if (!dragState) return

    const onPointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== dragState.pointerId) return
      const movedEnough =
        dragState.moved ||
        Math.hypot(
          event.clientX - dragState.startClientX,
          event.clientY - dragState.startClientY,
        ) >= 4
      if (!movedEnough) return
      const position = pointerDayPosition(event.clientX, event.clientY)
      if (!position) return
      setDragState(current =>
        current && current.pointerId === event.pointerId
          ? { ...current, moved: true, targetDayKey: position.dayKey }
          : current,
      )
      if (dragState.originalEvent.recurrenceRule) return
      const eventItem = latestStoreRef.current.events.find(
        item => item.id === dragState.eventId,
      )
      if (!eventItem) return
      const durationMinutes = Math.max(
        MIN_EVENT_MINUTES,
        Math.round(
          (Date.parse(eventItem.endsAt) - Date.parse(eventItem.startsAt)) /
            60_000,
        ),
      )
      const startMinutes = Math.max(
        DAY_START_HOUR * 60,
        Math.min(
          DAY_END_HOUR * 60 - durationMinutes,
          position.minutes - dragState.pointerOffsetMinutes,
        ),
      )
      const startsAt = instantFromZonedWallTime(
        position.dayKey,
        Math.floor(startMinutes / 60),
        startMinutes % 60,
        displayTimeZone,
      )
      moveEventById(dragState.eventId, startsAt)
    }

    const onPointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== dragState.pointerId) return
      const movedEnough =
        dragState.moved ||
        Math.hypot(
          event.clientX - dragState.startClientX,
          event.clientY - dragState.startClientY,
        ) >= 4
      if (dragState.originalEvent.recurrenceRule) {
        if (movedEnough) {
          const position = pointerDayPosition(event.clientX, event.clientY)
          if (position) {
            const durationMinutes = Math.max(
              MIN_EVENT_MINUTES,
              Math.round(
                (Date.parse(dragState.originalEvent.endsAt) -
                  Date.parse(dragState.originalEvent.startsAt)) /
                  60_000,
              ),
            )
            const startMinutes = Math.max(
              DAY_START_HOUR * 60,
              Math.min(
                DAY_END_HOUR * 60 - durationMinutes,
                position.minutes - dragState.pointerOffsetMinutes,
              ),
            )
            const startsAt = instantFromZonedWallTime(
              position.dayKey,
              Math.floor(startMinutes / 60),
              startMinutes % 60,
              displayTimeZone,
            )
            if (startsAt !== dragState.originalEvent.startsAt) {
              didDragRef.current = true
              window.requestAnimationFrame(() => {
                didDragRef.current = false
              })
              commitRecurringEventEdit(dragState.originalEvent, {
                startsAt,
                endsAt: new Date(
                  Date.parse(startsAt) + durationMinutes * 60_000,
                ).toISOString(),
                timeZone: displayTimeZone,
              })
              showDropConnected(dragState.eventId)
            }
          }
        }
        setDragState(null)
        return
      }
      const eventItem = latestStoreRef.current.events.find(
        item => item.id === dragState.eventId,
      )
      rememberGestureUndo('move', dragState.originalEvent, eventItem)
      if (
        eventItem &&
        eventItem.startsAt !== dragState.originalEvent.startsAt
      ) {
        didDragRef.current = true
        window.requestAnimationFrame(() => {
          didDragRef.current = false
        })
        showDropConnected(dragState.eventId)
      }
      setDragState(null)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
    }
  }, [displayTimeZone, dragState, recurrenceEditScope])

  useEffect(() => {
    if (!resizeState) return

    const onPointerMove = (event: PointerEvent): void => {
      if (event.pointerId !== resizeState.pointerId) return
      if (resizeState.originalEvent.recurrenceRule) return
      const minutes = pointerMinutesForDay(resizeState.dayKey, event.clientY)
      if (minutes === null) return
      if (resizeState.edge === 'start') {
        const startMinutes = Math.min(
          minutes,
          resizeState.originalEndMinutes - MIN_EVENT_MINUTES,
        )
        updateEventById(resizeState.eventId, {
          startsAt: instantFromZonedWallTime(
            resizeState.dayKey,
            Math.floor(startMinutes / 60),
            startMinutes % 60,
            displayTimeZone,
          ),
          endsAt: instantFromZonedWallTime(
            resizeState.dayKey,
            Math.floor(resizeState.originalEndMinutes / 60),
            resizeState.originalEndMinutes % 60,
            displayTimeZone,
          ),
          timeZone: displayTimeZone,
        })
        return
      }
      const endMinutes = Math.max(
        minutes,
        resizeState.originalStartMinutes + MIN_EVENT_MINUTES,
      )
      updateEventById(resizeState.eventId, {
        startsAt: instantFromZonedWallTime(
          resizeState.dayKey,
          Math.floor(resizeState.originalStartMinutes / 60),
          resizeState.originalStartMinutes % 60,
          displayTimeZone,
        ),
        endsAt: instantFromZonedWallTime(
          resizeState.dayKey,
          Math.floor(endMinutes / 60),
          endMinutes % 60,
          displayTimeZone,
        ),
        timeZone: displayTimeZone,
      })
    }

    const onPointerUp = (event: PointerEvent): void => {
      if (event.pointerId !== resizeState.pointerId) return
      if (resizeState.originalEvent.recurrenceRule) {
        const minutes = pointerMinutesForDay(resizeState.dayKey, event.clientY)
        if (minutes !== null) {
          if (resizeState.edge === 'start') {
            const startMinutes = Math.min(
              minutes,
              resizeState.originalEndMinutes - MIN_EVENT_MINUTES,
            )
            commitRecurringEventEdit(resizeState.originalEvent, {
              startsAt: instantFromZonedWallTime(
                resizeState.dayKey,
                Math.floor(startMinutes / 60),
                startMinutes % 60,
                displayTimeZone,
              ),
              endsAt: instantFromZonedWallTime(
                resizeState.dayKey,
                Math.floor(resizeState.originalEndMinutes / 60),
                resizeState.originalEndMinutes % 60,
                displayTimeZone,
              ),
              timeZone: displayTimeZone,
            })
          } else {
            const endMinutes = Math.max(
              minutes,
              resizeState.originalStartMinutes + MIN_EVENT_MINUTES,
            )
            commitRecurringEventEdit(resizeState.originalEvent, {
              startsAt: instantFromZonedWallTime(
                resizeState.dayKey,
                Math.floor(resizeState.originalStartMinutes / 60),
                resizeState.originalStartMinutes % 60,
                displayTimeZone,
              ),
              endsAt: instantFromZonedWallTime(
                resizeState.dayKey,
                Math.floor(endMinutes / 60),
                endMinutes % 60,
                displayTimeZone,
              ),
              timeZone: displayTimeZone,
            })
          }
        }
        setResizeState(null)
        return
      }
      rememberGestureUndo(
        'resize',
        resizeState.originalEvent,
        latestStoreRef.current.events.find(
          item => item.id === resizeState.eventId,
        ),
      )
      setResizeState(null)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
    }
  }, [displayTimeZone, recurrenceEditScope, resizeState])

  // Registered once; the handler body lives in a ref refreshed each render.
  // The previous version had NO dependency array, so the window listener was
  // torn down and re-added on every render (including each drag frame and the
  // 60-second clock tick), and a keypress could be handled by a listener from
  // a stale render acting on an outdated selected event.
  const keydownHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})
  keydownHandlerRef.current = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null
    const inEditableField =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      Boolean(target?.isContentEditable)

    // Allow Escape to close dialogs even when focus is inside a field inside
    // the dialog — unless the field itself already handled Escape (defaultPrevented).
    if (event.key === 'Escape') {
      if (event.defaultPrevented) return
      if (
        !gridDraft &&
        !dragState &&
        !resizeState &&
        !monthOverflowDayKey &&
        !searchOpen &&
        !detailsOpen &&
        !meetingFinderOpen &&
        !calendarPanelOpen &&
        !settingsOpen
      ) {
        return
      }
      event.preventDefault()
      if (gridDraft || dragState || resizeState) {
        if (dragState && !dragState.originalEvent.recurrenceRule) {
          const orig = dragState.originalEvent
          setStore(current => ({
            ...current,
            events: current.events.map(e => (e.id === orig.id ? orig : e)),
          }))
        }
        if (resizeState && !resizeState.originalEvent.recurrenceRule) {
          const orig = resizeState.originalEvent
          setStore(current => ({
            ...current,
            events: current.events.map(e => (e.id === orig.id ? orig : e)),
          }))
        }
        setGridDraft(null)
        setDragState(null)
        setResizeState(null)
        return
      }
      if (monthOverflowDayKey) {
        setMonthOverflowDayKey(null)
        return
      }
      if (searchOpen) {
        setSearchOpen(false)
        return
      }
      if (detailsOpen) {
        void saveNow()
        setDetailsOpen(false)
        return
      }
      if (meetingFinderOpen) {
        setMeetingFinderOpen(false)
        return
      }
      if (autoTimeblockOpen) {
        setAutoTimeblockOpen(false)
        return
      }
      if (calendarPanelOpen) {
        setCalendarPanelOpen(false)
        return
      }
      if (settingsOpen) {
        setSettingsOpen(false)
      }
      return
    }

    if (inEditableField) {
      return
    }

    const command = calendarCommandForKey(event.key, {
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
    })
    if (!command) return
    if (compact && compactIgnoresCommand(command, detailsOpen)) return

    // Do not let background grid/navigation shortcuts fire behind an open modal/panel.
    const modalOpen =
      detailsOpen ||
      settingsOpen ||
      meetingFinderOpen ||
      schedulingPanelOpen ||
      commandPaletteOpen ||
      autoTimeblockOpen
    if (
      modalOpen &&
      command !== 'close-inspector' &&
      command !== 'undo-last-change' &&
      command !== 'command-palette' &&
      !(command === 'delete-selected-event' && detailsOpen)
    ) {
      return
    }

    if (command === 'delete-selected-event') {
      if (
        settingsOpen ||
        meetingFinderOpen ||
        autoTimeblockOpen ||
        calendarPanelOpen ||
        pendingInvite ||
        pendingDraft ||
        selectedTask ||
        !selectedEvent ||
        selectedEventReadOnly ||
        (mobileAgenda && !detailsOpen)
      ) {
        return
      }
      event.preventDefault()
      if (detailsOpen && !pendingEventDelete) {
        setPendingEventDelete(true)
        return
      }
      deleteSelectedEvent()
      return
    }

    event.preventDefault()

    if (command === 'new-event') createEvent()
    if (command === 'quick-add' && !mobile) {
      quickAddInputRef.current?.focus()
    }
    if (command === 'auto-timeblock') {
      setAutoTimeblockOpen(v => !v)
    }
    if (command === 'search') {
      setSearchOpen(true)
      searchInputRef.current?.focus()
    }
    if (command === 'today') setAnchorDate(new Date())
    if (command === 'previous-range') shiftRange(-1)
    if (command === 'next-range') shiftRange(1)
    if (command === 'undo-last-change') undoLastEventChange()
    if (command === 'view-day') changeView('day')
    if (command === 'view-three-day') changeView('threeDay')
    if (command === 'view-week') changeView('week')
    if (command === 'view-month') changeView('month')
    if (command === 'view-agenda') changeView('agenda')
    if (command === 'share-availability') setShareMode(v => !v)
    if (command === 'find-time') setMeetingFinderOpen(v => !v)
    if (command === 'booking-links') setSchedulingPanelOpen(v => !v)
    if (command === 'toggle-left-rail') toggleLeftRail()
    if (command === 'command-palette') setCommandPaletteOpen(v => !v)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void =>
      keydownHandlerRef.current(event)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const renderEvents = (): React.ReactElement => {
    if (view === 'agenda') {
      return (
        <Agenda>
          {visibleEvents.map(event => {
            const calendar = store.calendars.find(
              item => item.id === event.calendarId,
            )
            return (
              <AgendaRow
                key={event.id}
                {...eventRefs(event)}
                $color={calendarCategoryColor(calendar)}
                $draft={isDraftEvent(event)}
                onClick={() => {
                  setSelectedEventId(event.id)
                  setSelectedTaskId(null)
                  setDetailsOpen(true)
                }}
              >
                <EventSurfaceTitle event={event} local={isLocalCalendar(store, event.calendarId)} />
                <div>
                  {isDraftEvent(event) ? 'Draft · ' : ''}
                  {formatEventWhen(event, displayTimeZone)}
                </div>
              </AgendaRow>
            )
          })}
        </Agenda>
      )
    }
    if (view === 'month') {
      const monthDays = monthGridDays(anchorDate, displayTimeZone)
      const monthStart = startOfDayIso(
        monthDays[0] ?? anchorDate,
        displayTimeZone,
      )
      const monthEnd = endOfDayIso(
        monthDays[monthDays.length - 1] ?? anchorDate,
        displayTimeZone,
      )
      const monthEvents = visibleCalendarEvents(store, monthStart, monthEnd)
      const monthTasks = visibleScheduledTasks(
        store.tasks,
        monthStart,
        monthEnd,
        store.calendars,
      )
      const safeZone = isValidTimeZone(displayTimeZone)
        ? displayTimeZone
        : undefined
      const weekdayLabels = monthDays.slice(0, 7).map(day =>
        new Intl.DateTimeFormat(undefined, {
          weekday: 'short',
          ...(safeZone ? { timeZone: safeZone } : {}),
        }).format(day),
      )
      const anchorMonthKey = dateKeyInTimeZone(anchorDate, displayTimeZone).slice(
        0,
        7,
      )
      const today = new Date()
      const MONTH_CELL_LIMIT = 3
      return (
        <MonthGrid $mobile={mobile}>
          {weekdayLabels.map((label, idx) => (
            <MonthWeekday key={`${idx}-${label}`}>{label}</MonthWeekday>
          ))}
          {monthDays.map(day => {
            const key = dateKeyInTimeZone(day, displayTimeZone)
            const dayStartMs = Date.parse(startOfDayIso(day, displayTimeZone))
            const dayEndMs = Date.parse(endOfDayIso(day, displayTimeZone))
            const muted = key.slice(0, 7) !== anchorMonthKey
            const isToday = sameDate(day, today, displayTimeZone)
            const dayEvents = monthEvents.filter(event => {
              const startMs = parseEventBoundMs(event.startsAt, displayTimeZone)
              const endMs = parseEventBoundMs(event.endsAt, displayTimeZone)
              if (Number.isNaN(startMs)) return false
              if (Number.isNaN(endMs) || endMs <= startMs) {
                return startMs >= dayStartMs && startMs < dayEndMs
              }
              return startMs < dayEndMs && endMs > dayStartMs
            })
            const dayTasks = monthTasks.filter(task => {
              const startsAt = task.scheduledStart ?? task.dueAt
              return startsAt
                ? dateKeyInTimeZone(startsAt, displayTimeZone) === key
                : false
            })
            const totalItems = dayEvents.length + dayTasks.length
            const visibleDayEvents = dayEvents.slice(0, MONTH_CELL_LIMIT)
            const remainingSlots = Math.max(
              0,
              MONTH_CELL_LIMIT - visibleDayEvents.length,
            )
            const visibleDayTasks = dayTasks.slice(0, remainingSlots)
            const overflowCount = Math.max(0, totalItems - MONTH_CELL_LIMIT)
            return (
              <MonthCell
                key={key}
                role="button"
                tabIndex={0}
                $muted={muted}
                $today={isToday}
                aria-label={`Create an event on ${dayLabel(day, displayTimeZone)}`}
                style={{ position: 'relative' }}
                onClick={() => createEventOnDay(day)}
                onKeyDown={keyEvent => {
                  if (keyEvent.target !== keyEvent.currentTarget) return
                  if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                    keyEvent.preventDefault()
                    createEventOnDay(day)
                  }
                }}
              >
                <MonthDate $today={isToday}>
                  {Number(key.slice(8, 10))}
                </MonthDate>
                {visibleDayEvents.map(event => {
                  const calendar = store.calendars.find(
                    item => item.id === event.calendarId,
                  )
                  const tooltip = `${event.title || 'Untitled event'} · ${formatEventWhen(event, displayTimeZone)}${calendar ? ` · ${calendar.name}` : ''}`
                  return (
                    <MonthItem
                      key={event.id}
                      {...eventRefs(event)}
                      $color={calendarCategoryColor(calendar)}
                      $draft={isDraftEvent(event)}
                      title={tooltip}
                      onClick={click => {
                        click.stopPropagation()
                        setSelectedEventId(event.id)
                        setSelectedTaskId(null)
                        setDetailsOpen(true)
                      }}
                    >
                      <EventSurfaceTitle
                        event={event}
                        local={isLocalCalendar(store, event.calendarId)}
                      />
                      <div>
                        {isDraftEvent(event) ? 'Draft · ' : ''}
                        {event.allDay
                          ? 'All day'
                          : `${formatTime(event.startsAt, displayTimeZone)} to ${formatTime(event.endsAt, displayTimeZone)}`}
                      </div>
                    </MonthItem>
                  )
                })}
                {visibleDayTasks.map(task => (
                  <MonthItem
                    key={task.id}
                    $color={EVENT_CATEGORY_COLORS.tasks}
                    title={`${task.title} · Task (${task.sourceLabel})`}
                    onClick={click => {
                      click.stopPropagation()
                      openTaskDetail(task)
                    }}
                  >
                    <strong>{task.title}</strong>
                    <div>Task · {task.sourceLabel}</div>
                  </MonthItem>
                ))}
                {overflowCount > 0 && (
                  <LinkButton
                    type="button"
                    aria-expanded={monthOverflowDayKey === key}
                    onClick={click => {
                      click.stopPropagation()
                      setMonthOverflowDayKey(current =>
                        current === key ? null : key,
                      )
                    }}
                  >
                    +{overflowCount} more
                  </LinkButton>
                )}
                {monthOverflowDayKey === key && (
                  <div
                    role="dialog"
                    aria-label={`All items on ${dayLabel(day, displayTimeZone)}`}
                    onClick={click => click.stopPropagation()}
                    // On a phone the day cell clips (overflow: hidden), so the list rises as a fixed bottom sheet
                    // above the view switch where every item is readable and tappable.
                    {...(mobile ? { 'data-mobile-overflow-sheet': '' } : {})}
                    style={{
                      ...(mobile
                        ? {
                            position: 'fixed' as const,
                            left: 12,
                            right: 12,
                            bottom: 68,
                            zIndex: 60,
                            maxHeight: '55dvh',
                            fontSize: 13,
                          }
                        : {
                            position: 'absolute' as const,
                            top: 28,
                            left: 4,
                            right: 4,
                            zIndex: 30,
                            maxHeight: 240,
                          }),
                      overflowY: 'auto',
                      padding: 8,
                      borderRadius: 'var(--platform-radius-sm)',
                      border: '1px solid var(--platform-colors-border)',
                      background: 'var(--platform-colors-surface)',
                      boxShadow: '0 8px 24px rgb(0 0 0 / 0.16)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 4,
                      }}
                    >
                      <strong>{dayLabel(day, displayTimeZone)}</strong>
                      <LinkButton
                        type="button"
                        onClick={() => setMonthOverflowDayKey(null)}
                      >
                        Close
                      </LinkButton>
                    </div>
                    {dayEvents.map(event => {
                      const calendar = store.calendars.find(
                        item => item.id === event.calendarId,
                      )
                      return (
                        <MonthItem
                          key={`pop-${event.id}`}
                          $color={calendarCategoryColor(calendar)}
                          $draft={isDraftEvent(event)}
                          onClick={() => {
                            setMonthOverflowDayKey(null)
                            setSelectedEventId(event.id)
                            setSelectedTaskId(null)
                            setDetailsOpen(true)
                          }}
                        >
                          <EventSurfaceTitle
                            event={event}
                            local={isLocalCalendar(store, event.calendarId)}
                          />
                          <div>
                            {event.allDay
                              ? 'All day'
                              : `${formatTime(event.startsAt, displayTimeZone)} – ${formatTime(event.endsAt, displayTimeZone)}`}
                          </div>
                        </MonthItem>
                      )
                    })}
                    {dayTasks.map(task => (
                      <MonthItem
                        key={`pop-${task.id}`}
                        $color={EVENT_CATEGORY_COLORS.tasks}
                        onClick={() => {
                          setMonthOverflowDayKey(null)
                          openTaskDetail(task)
                        }}
                      >
                        <strong>{task.title}</strong>
                        <div>Task · {task.sourceLabel}</div>
                      </MonthItem>
                    ))}
                  </div>
                )}
              </MonthCell>
            )
          })}
        </MonthGrid>
      )
    }

    const hours = Array.from(
      { length: DAY_END_HOUR - DAY_START_HOUR },
      (_, index) => DAY_START_HOUR + index,
    )
    const timelineHeight = hours.length * HOUR_HEIGHT
    const displayDays =
      view === 'day' ? [anchorDate] : view === 'threeDay' ? threeDayDays : days
    const allDayEvents = allDayEventsInRange(
      visibleEvents,
      range.start,
      range.end,
    )
    const nowHour = decimalHourInTimeZone(now.toISOString(), displayTimeZone)
    const nowTop = nowHour * HOUR_HEIGHT
    const showNowMarker = nowHour >= DAY_START_HOUR && nowHour <= DAY_END_HOUR
    const firstDayKey = dateKeyInTimeZone(displayDays[0] ?? anchorDate, displayTimeZone)
    const gutterWidth = gridSecondaryZones.length > 0 ? totalTimeRailWidth(gridSecondaryZones.length) : undefined

    return (
      <TimeGrid $days={displayDays.length} $timelineHeight={timelineHeight} $gutterWidth={gutterWidth} $mobile={mobile}>
        {gridSecondaryZones.length > 0 ? (
          <MultiZoneHeaderSpacer
            primaryTimeZone={displayTimeZone}
            secondaryZones={gridSecondaryZones}
            anchorDate={displayDays[0] ?? anchorDate}
            onSelectPreviewZone={tz => setPreviewTimeZone(tz)}
          />
        ) : (
          <TimeHeaderSpacer
            title={
              secondaryTimeZone
                ? `Primary: ${displayTimeZone} · Secondary: ${secondaryTimeZone}`
                : undefined
            }
          >
            {secondaryTimeZone ? (
              <span
                style={{
                  fontSize: 10,
                  color: 'var(--platform-colors-text-secondary)',
                  padding: '0 4px',
                }}
              >
                {secondaryTimeZone.split('/').pop()?.replace(/_/g, ' ')}
              </span>
            ) : null}
          </TimeHeaderSpacer>
        )}
        {displayDays.map(day => {
          const dayKey = dateKeyInTimeZone(day, displayTimeZone)
          const isToday = sameDate(day, now, displayTimeZone)
          const isWeekend = isWeekendDateKey(dayKey)
          return (
            <TimedDayHeader key={`${dayKey}-header`}>
              <TimedDayHeaderInner $today={isToday} $weekend={isWeekend}>
                {dayLabel(day, displayTimeZone)}
              </TimedDayHeaderInner>
            </TimedDayHeader>
          )
        })}
        <AllDayRail>All day</AllDayRail>
        {displayDays.map(day => {
          const key = dateKeyInTimeZone(day, displayTimeZone)
          const isToday = sameDate(day, now, displayTimeZone)
          const isWeekend = isWeekendDateKey(key)
          const dayAllDayEvents = allDayEventsInRange(
            allDayEvents,
            startOfDayIso(day, displayTimeZone),
            endOfDayIso(day, displayTimeZone),
          )
          return (
            <AllDayCell
              key={`${key}-all-day`}
              $today={isToday}
              $weekend={isWeekend}
            >
              {dayAllDayEvents.map(event => {
                const calendar = store.calendars.find(
                  item => item.id === event.calendarId,
                )
                return (
                  <AllDayItem
                    key={event.id}
                    {...eventRefs(event)}
                    $color={calendarCategoryColor(calendar)}
                    $draft={isDraftEvent(event)}
                    title={`${event.title || 'Untitled event'} · ${formatEventWhen(event, displayTimeZone)}${calendar ? ` · ${calendar.name}` : ''}`}
                    onClick={() => {
                      setSelectedRangeError(null)
                      setSelectedEventId(event.id)
                      setSelectedTaskId(null)
                      setDetailsOpen(true)
                    }}
                  >
                    <EventSurfaceTitle event={event} draftPrefix={isDraftEvent(event)} local={isLocalCalendar(store, event.calendarId)} />
                  </AllDayItem>
                )
              })}
            </AllDayCell>
          )
        })}
        {gridSecondaryZones.length > 0 ? (
          <MultiZoneTimeRail
            dayKey={firstDayKey}
            hours={hours}
            hourHeight={HOUR_HEIGHT}
            primaryTimeZone={displayTimeZone}
            secondaryZones={gridSecondaryZones}
            timeFormat={timeFormat}
            formatPrimaryHour={hour => (timeFormat === '24h' ? `${String(hour).padStart(2, '0')}:00` : compactHourLabel(hour))}
          />
        ) : (
          <TimeRail>
            {hours.map(hour => {
              const secondaryLabel = secondaryTimeZone
                ? formatTimeInTimeZone(
                    instantFromZonedWallTime(
                      dateKeyInTimeZone(displayDays[0] ?? anchorDate, displayTimeZone),
                      hour,
                      0,
                      displayTimeZone,
                    ),
                    secondaryTimeZone,
                  )
                : null
              return (
                <TimeLabel key={hour} $top={hour * HOUR_HEIGHT}>
                  {timeFormat === '24h' ? (hour === 0 ? '' : `${String(hour).padStart(2, '0')}:00`) : compactHourLabel(hour)}
                  {secondaryLabel ? (
                    <span
                      style={{
                        display: 'block',
                        fontSize: 9,
                        opacity: 0.72,
                        lineHeight: 1.1,
                      }}
                    >
                      {secondaryLabel}
                    </span>
                  ) : null}
                </TimeLabel>
              )
            })}
          </TimeRail>
        )}
        {displayDays.map(day => {
          const key = dateKeyInTimeZone(day, displayTimeZone)
          const dayStartMs = Date.parse(startOfDayIso(day, displayTimeZone))
          const dayEndMs = Date.parse(endOfDayIso(day, displayTimeZone))
          const isToday = sameDate(day, now, displayTimeZone)
          const isWeekend = isWeekendDateKey(key)
          const [keyYear, keyMonth, keyDay] = key.split('-').map(Number)
          const dayWeekday = new Date(
            Date.UTC(keyYear, keyMonth - 1, keyDay),
          ).getUTCDay()
          const dayIsAvailable = availability.availableDays.includes(dayWeekday)
          return (
            <TimedDayColumn
              key={key}
              $today={isToday}
              $weekend={isWeekend}
              aria-label={`Schedule for ${dayLabel(day, displayTimeZone)}`}
            >
              <TimedDayBody
                ref={element => {
                  timedBodyRefs.current[key] = element
                }}
                $dropTarget={dragState?.targetDayKey === key}
                onPointerDown={event => handleGridPointerDown(key, event)}
                onPointerMove={event => handleGridPointerMove(key, event)}
                onPointerUp={event => handleGridPointerUp(key, event)}
                onPointerCancel={() => setGridDraft(null)}
              >
                {hours.map(hour => (
                  <AvailabilityBand
                    key={`${key}-${hour}`}
                    $available={
                      dayIsAvailable &&
                      hour >= availability.availableStartHour &&
                      hour < availability.availableEndHour
                    }
                    style={{ top: hour * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                    aria-hidden="true"
                  />
                ))}
                {isToday && showNowMarker && (
                  <NowMarker $top={nowTop} aria-hidden="true">
                    <NowMarkerDot />
                    <NowMarkerLine />
                    <NowMarkerLabel>
                      Now {formatNowTime(now, displayTimeZone)}
                    </NowMarkerLabel>
                  </NowMarker>
                )}
                {gridDraft?.dayKey === key && (
                  <TimedDraftBlock
                    style={styleForMinuteRange(
                      gridDraft.startMinutes,
                      gridDraft.endMinutes,
                    )}
                  >
                    {shareMode ? 'Propose slot' : 'New event'}
                  </TimedDraftBlock>
                )}
                {proposedSlots
                  .filter(slot => dateKeyInTimeZone(slot.start, displayTimeZone) === key)
                  .map(slot => {
                    const startMin = minutesFromIso(slot.start, displayTimeZone)
                    const endMin = Math.max(startMin + MIN_EVENT_MINUTES, minutesFromIso(slot.end, displayTimeZone))
                    return (
                      <ProposedSlotBlock
                        key={`proposed-${slot.start}`}
                        type="button"
                        data-calendar-event
                        style={styleForMinuteRange(startMin, endMin)}
                        title="Proposed availability slot — click to remove"
                        onClick={click => {
                          click.stopPropagation()
                          removeProposedSlot(slot.start)
                        }}
                      >
                        <strong>Proposed slot</strong>
                        <span>
                          {formatTime(slot.start, displayTimeZone)} – {formatTime(slot.end, displayTimeZone)}
                        </span>
                      </ProposedSlotBlock>
                    )
                  })}
                {!mobile &&
                  pendingTimeblockProposals
                    .filter(
                      proposal =>
                        proposal.dateKey === key &&
                        !proposalOverlapsLiveEvents(proposal, store, displayTimeZone),
                    )
                    .map(proposal => {
                    const startMin = minutesFromIso(proposal.startsAt, displayTimeZone)
                    const endMin = Math.max(
                      startMin + MIN_EVENT_MINUTES,
                      minutesFromIso(proposal.endsAt, displayTimeZone),
                    )
                    return (
                      <AutoTimeblockGhostBlock
                        key={`atb-ghost-${proposal.id}`}
                        data-calendar-event
                        data-auto-timeblock-ghost={proposal.id}
                        style={styleForMinuteRange(startMin, endMin)}
                        title={`Proposed timeblock (${proposal.priority}) — ${proposal.rationale}`}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => e.stopPropagation()}
                      >
                        <strong>Draft · {proposal.title}</strong>
                        <small>
                          {formatTime(proposal.startsAt, displayTimeZone)} –{' '}
                          {formatTime(proposal.endsAt, displayTimeZone)} ·{' '}
                          {proposal.durationMinutes}m
                        </small>
                        {proposal.durationMinutes >= 60 && (
                          <GhostActionRow>
                            <GhostMiniBtn
                              type="button"
                              $primary
                              aria-label={`Accept proposed timeblock ${proposal.title}`}
                              onClick={() => handleAcceptTimeblock(proposal.id)}
                            >
                              Accept
                            </GhostMiniBtn>
                            <GhostMiniBtn
                              type="button"
                              aria-label={`Reject proposed timeblock ${proposal.title}`}
                              onClick={() => handleRejectTimeblock(proposal.id)}
                            >
                              Reject
                            </GhostMiniBtn>
                          </GhostActionRow>
                        )}
                      </AutoTimeblockGhostBlock>
                    )
                  })}
                {!mobile &&
                  nlpParsedPreview &&
                  nlpParsedPreview.date === key &&
                  (() => {
                    const startMin = minutesFromIso(
                      nlpParsedPreview.startsAt,
                      displayTimeZone,
                    )
                    const endMin = Math.max(
                      startMin + MIN_EVENT_MINUTES,
                      startMin + nlpParsedPreview.durationMinutes,
                    )
                    return (
                      <NlpQuickAddGhostBlock
                        data-nlp-grid-ghost
                        style={styleForMinuteRange(startMin, endMin)}
                      >
                        <strong>
                          {nlpParsedPreview.isFocusBlock ? 'Focus · ' : ''}
                          {nlpParsedPreview.title}
                        </strong>
                        <small>
                          {formatTime(nlpParsedPreview.startsAt, displayTimeZone)}{' '}
                          – {formatTime(nlpParsedPreview.endsAt, displayTimeZone)}
                        </small>
                      </NlpQuickAddGhostBlock>
                    )
                  })()}
                {layoutTimedItems(
                  visibleEvents.filter(event => {
                    if (event.allDay) return false
                    const startMs = parseEventBoundMs(
                      event.startsAt,
                      displayTimeZone,
                    )
                    const endMs = parseEventBoundMs(
                      event.endsAt,
                      displayTimeZone,
                    )
                    if (Number.isNaN(startMs)) return false
                    if (Number.isNaN(endMs) || endMs <= startMs) {
                      return startMs >= dayStartMs && startMs < dayEndMs
                    }
                    return startMs < dayEndMs && endMs > dayStartMs
                  }),
                  scheduledTasks.filter(task => {
                    const startsAt = task.scheduledStart ?? task.dueAt
                    return startsAt
                      ? dateKeyInTimeZone(startsAt, displayTimeZone) === key
                      : false
                  }),
                  key,
                  displayTimeZone,
                  availability.availableStartHour,
                ).map(({ compact, event, style, task, type }) => {
                  if (type === 'task' && task) {
                    return (
                      <TimedEventBlock
                        key={task.id}
                        data-calendar-event
                        $color={EVENT_CATEGORY_COLORS.tasks}
                        $compact={compact}
                        title={`${task.title} · Task (${task.sourceLabel})`}
                        style={style}
                        onClick={click => {
                          click.stopPropagation()
                          openTaskDetail(task)
                        }}
                      >
                        <strong>{task.title}</strong>
                        <div>Task · {task.sourceLabel}</div>
                      </TimedEventBlock>
                    )
                  }
                  if (!event) return null
                  const calendar = store.calendars.find(
                    item => item.id === event.calendarId,
                  )
                  const selected = event.id === selectedEventId
                  const dragging = dragState?.eventId === event.id
                  const landed = landedEventId === event.id
                  const isSingleDay =
                    dateKeyInTimeZone(event.startsAt, displayTimeZone) ===
                    dateKeyInTimeZone(event.endsAt, displayTimeZone)
                  const tooltip = `${event.title || 'Untitled event'} · ${formatEventWhen(event, displayTimeZone)}${calendar ? ` · ${calendar.name}` : ''}`
                  return (
                    <TimedEventBlock
                      key={event.id}
                      {...eventRefs(event)}
                      data-calendar-event
                      aria-pressed={selected}
                      $color={calendarCategoryColor(calendar)}
                      $compact={compact}
                      $dragging={dragging}
                      $landed={landed}
                      $draft={isDraftEvent(event)}
                      title={tooltip}
                      style={style}
                      onPointerDown={pointerEvent =>
                        beginEventDrag(event, key, pointerEvent)
                      }
                      onClick={click => {
                        click.stopPropagation()
                        if (didDragRef.current) return
                        setSelectedRangeError(null)
                        setSelectedEventId(event.id)
                        setSelectedTaskId(null)
                        setDetailsOpen(true)
                      }}
                    >
                      {selected && isSingleDay && (
                        <ResizeHandle
                          data-resize-handle
                          $edge="start"
                          $compact={compact}
                          aria-label="Resize event start"
                          onPointerDown={pointerEvent =>
                            beginEventResize(event, key, 'start', pointerEvent)
                          }
                        />
                      )}
                      <EventSurfaceTitle event={event} local={isLocalCalendar(store, event.calendarId)} />
                      <div>
                        {isDraftEvent(event) ? 'Draft · ' : ''}
                        {formatTime(event.startsAt, displayTimeZone)} to{' '}
                        {formatTime(event.endsAt, displayTimeZone)}
                      </div>
                      {selected && isSingleDay && (
                        <ResizeHandle
                          data-resize-handle
                          $edge="end"
                          $compact={compact}
                          aria-label="Resize event end"
                          onPointerDown={pointerEvent =>
                            beginEventResize(event, key, 'end', pointerEvent)
                          }
                        />
                      )}
                    </TimedEventBlock>
                  )
                })}
              </TimedDayBody>
            </TimedDayColumn>
          )
        })}
      </TimeGrid>
    )
  }

  return (
    <Root
      data-app="calendar"
      {...(compact ? { 'data-compact-in-room': '' } : {})}
      {...(mobile ? { 'data-mobile-layout': '' } : {})}
      {...(mobileEmbed ? { 'data-embed': 'mobile' } : {})}
    >
      {!compact && !mobile && showLeftRail && (
        <DeskLeftRail
          anchorDate={anchorDate}
          now={now}
          homeTimeZone={homeTimeZone}
          activeTimeZone={displayTimeZone}
          previewTimeZone={previewTimeZone}
          timeFormat={timeFormat}
          pinnedTimeZones={pinnedTimeZones}
          calendars={store.calendars}
          events={store.events}
          schedulingLinks={scheduling.links}
          cloudConnected={scheduling.status.connected}
          onSelectDate={date => setAnchorDate(date)}
          onToggleCalendar={calendarId =>
            setStore(current => {
              const target = current.calendars.find(c => c.id === calendarId)
              return target ? setCalendarVisibility(current, calendarId, !target.visible) : current
            })
          }
          onOpenCalendarsManager={() => setCalendarPanelOpen(true)}
          onAddPinnedTimeZone={addPinnedTimeZone}
          onRemovePinnedTimeZone={removePinnedTimeZone}
          onTogglePinnedOnGrid={togglePinnedOnGrid}
          onPreviewTimeZone={setPreviewTimeZone}
          onOpenSchedulingStudio={() => setSchedulingPanelOpen(true)}
          onCopyLink={url => void navigator.clipboard?.writeText(url).catch(() => undefined)}
          onClose={closeLeftRail}
        />
      )}
      <Main>
        {mobile && (
          <MobileBar aria-label="Calendar">
            <MobileBarTitle title={`${headerRange.title} ${headerRange.year}`}>
              {headerRange.title} <span>{headerRange.year}</span>
            </MobileBarTitle>
            <MobileBarButton
              type="button"
              aria-label="Previous"
              title="Previous"
              onClick={() => shiftRange(-1)}
            >
              <PlatformIcon icon={ChevronLeft} size={20} strokeWidth={1.75} />
            </MobileBarButton>
            <MobileBarButton type="button" onClick={goToToday}>
              Today
            </MobileBarButton>
            <MobileBarButton
              type="button"
              aria-label="Next"
              title="Next"
              onClick={() => shiftRange(1)}
            >
              <PlatformIcon icon={ChevronRight} size={20} strokeWidth={1.75} />
            </MobileBarButton>
            <MobileBarButton
              type="button"
              aria-label="Calendars"
              aria-expanded={calendarPanelOpen}
              title={
                hiddenCalendarCount > 0 ? `Calendars (${hiddenCalendarCount} hidden)` : 'Calendars'
              }
              data-mobile-calendars
              onClick={() => setCalendarPanelOpen(open => !open)}
            >
              <PlatformIcon icon={Layers} size={20} strokeWidth={1.75} />
            </MobileBarButton>
            <MobileNewButton type="button" aria-label="New event" title="New event" onClick={createEvent}>
              <PlatformIcon icon={Plus} size={18} strokeWidth={2} />
              <span>New</span>
            </MobileNewButton>
          </MobileBar>
        )}
        <Header
          style={
            mobile
              ? { display: 'none' }
              : compact
                ? { alignItems: 'center', flexWrap: 'wrap' }
                : undefined
          }
        >
          <div>
            <HeaderTitleRow>
              <Title>{headerRange.title}</Title>
              <HeaderYear>{headerRange.year}</HeaderYear>
              {!compact && <Kicker>{view}</Kicker>}
            </HeaderTitleRow>
          </div>
          <ToolbarGroup>
            {compact && (
              <RangeControls aria-label="Calendar range controls">
                <Button size="sm" aria-label="Previous week" title="Previous week" onClick={() => shiftRange(-1)}>
                  <PlatformIcon icon={ChevronLeft} size={14} strokeWidth={1.75} />
                </Button>
                <Button size="sm" onClick={() => setAnchorDate(new Date())}>
                  Today
                </Button>
                <Button size="sm" aria-label="Next week" title="Next week" onClick={() => shiftRange(1)}>
                  <PlatformIcon icon={ChevronRight} size={14} strokeWidth={1.75} />
                </Button>
              </RangeControls>
            )}
            <NlpQuickAddBar
              value={quickAddValue}
              onChange={setQuickAddValue}
              store={store}
              timeZone={displayTimeZone}
              inputRef={quickAddInputRef}
              inputStyle={hideInCompact}
              hidePreview={compact || mobile}
              onParsedChange={setNlpParsedPreview}
              onAddEvent={commitParsedNlpEvent}
            />
            {!compact && (
              <>
                <Button
                  size="sm"
                  variant={autoTimeblockOpen ? 'primary' : 'subtle'}
                  onClick={() => {
                    const opening = !autoTimeblockOpen
                    setAutoTimeblockOpen(opening)
                    if (opening && !autoTimeblockPlan) {
                      runTimeblockProposalEngine(
                        combinedTimeblockRequests,
                        effectiveTimeblockConfig,
                      )
                    }
                  }}
                  title="Proposal-first Auto-Timeblocking & Focus Defense (B)"
                  data-auto-timeblock-trigger
                >
                  Auto-Timeblock
                  {pendingTimeblockProposals.length > 0
                    ? ` (${pendingTimeblockProposals.length})`
                    : ''}
                </Button>
                <Button
                  size="sm"
                  variant={shareMode ? 'primary' : 'subtle'}
                  onClick={() => setShareMode(v => !v)}
                  title="Drag slots on the grid to propose times, create a one-off link, or email via PureMail (S)"
                >
                  {shareMode ? 'Sharing times…' : 'Share times'}
                </Button>
                <Button
                  size="sm"
                  variant={meetingFinderOpen ? 'primary' : 'subtle'}
                  onClick={() => setMeetingFinderOpen(open => !open)}
                >
                  Find a time
                </Button>
                <Button
                  size="sm"
                  variant={schedulingPanelOpen ? 'primary' : 'subtle'}
                  onClick={() => setSchedulingPanelOpen(open => !open)}
                  title="Manage PureCloud booking pages, one-off invite links, and group polls (L)"
                >
                  Booking links
                </Button>
              </>
            )}
            <Button size="sm" variant="primary" onClick={createEvent}>
              New event
            </Button>
          </ToolbarGroup>
        </Header>
        <Toolbar style={hideInCompact ?? hideOnMobile}>
          <ToolbarGroup>
            <Button
              ref={navigatorToggleRef}
              size="sm"
              variant={showLeftRail ? 'primary' : 'subtle'}
              aria-expanded={showLeftRail}
              onClick={toggleLeftRail}
              title="Toggle navigator rail with mini-month, world clocks, calendars, and links ([)"
            >
              Navigator
            </Button>
            <Button
              size="sm"
              variant="subtle"
              onClick={() => setCalendarPanelOpen(true)}
            >
              Calendars
              {store.calendars.filter(c => !c.visible).length > 0
                ? ` (${store.calendars.filter(c => !c.visible).length} hidden)`
                : ''}
            </Button>
            <RangeControls aria-label="Calendar range controls">
              <Button size="sm" onClick={() => shiftRange(-1)}>
                Previous
              </Button>
              <Button size="sm" onClick={() => setAnchorDate(new Date())}>
                Today
              </Button>
              <Button size="sm" onClick={() => shiftRange(1)}>
                Next
              </Button>
            </RangeControls>
            {(calendarProvider ||
              (store.settings.icsFeeds?.length ?? 0) > 0) && (
              <Button
                size="sm"
                variant="subtle"
                disabled={refreshing}
                onClick={() => {
                  if (calendarProvider) void refreshFromProvider()
                  void refreshIcsFeeds()
                }}
                title={
                  lastSyncedAt
                    ? `Last synced ${formatTimeInTimeZone(
                        new Date(lastSyncedAt).toISOString(),
                        displayTimeZone,
                      )}`
                    : calendarProvider
                      ? 'Sync with Google Calendar'
                      : 'Refresh subscribed calendar feeds'
                }
              >
                {refreshing ? 'Syncing…' : 'Refresh'}
              </Button>
            )}
          </ToolbarGroup>
          <ToolbarGroup>
            <SegmentedControl
              value={view}
              onValueChange={changeView}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'threeDay', label: '3-Day' },
                { value: 'week', label: 'Week' },
                { value: 'month', label: 'Month' },
                { value: 'agenda', label: 'Agenda' },
              ]}
              aria-label="Calendar view"
            />
          </ToolbarGroup>
          <ToolbarGroup>
            <Button
              size="sm"
              variant="subtle"
              onClick={() => setCommandPaletteOpen(true)}
              title="Open command palette (⌘K / Ctrl+K)"
            >
              ⌘K
            </Button>
            <SearchBox ref={searchBoxRef}>
              <SearchInput
                ref={searchInputRef}
                value={searchQuery}
                onChange={event => {
                  setSearchQuery(event.target.value)
                  setSearchOpen(true)
                }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={event => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    setSearchOpen(false)
                    event.currentTarget.blur()
                  }
                  if (event.key === 'Enter' && searchResults[0]) {
                    openSearchResult(searchResults[0])
                  }
                }}
                placeholder="Search events, people, tasks"
                aria-label="Search calendar"
              />
              {searchOpen && searchQuery.trim() && (
                <SearchResults
                  role="listbox"
                  aria-label="Calendar search results"
                >
                  {searchResults.length > 0 ? (
                    searchResults.map(result => (
                      <SearchResultButton
                        key={`${result.type}:${result.id}`}
                        type="button"
                        onClick={() => openSearchResult(result)}
                      >
                        <Badge
                          tone={result.type === 'event' ? 'accent' : 'neutral'}
                        >
                          {result.type}
                        </Badge>
                        <span>
                          <strong>{result.title}</strong>
                          <small>{result.subtitle}</small>
                        </span>
                      </SearchResultButton>
                    ))
                  ) : (
                    <SearchEmpty>No results</SearchEmpty>
                  )}
                </SearchResults>
              )}
            </SearchBox>
          </ToolbarGroup>
        </Toolbar>
        {!compact && previewTimeZone && (
          <TravelBanner role="status">
            <span>
              Viewing calendar in <strong>{timeZoneDisplayLabel(previewTimeZone)}</strong> ({previewTimeZone}) — Home is {timeZoneDisplayLabel(homeTimeZone)}.
            </span>
            <Button size="sm" variant="primary" onClick={() => setPreviewTimeZone(null)}>
              Return to {timeZoneShortCode(homeTimeZone)}
            </Button>
          </TravelBanner>
        )}
        {!compact && shareMode && (
          <ShareAvailabilityBar
            slots={proposedSlots}
            primaryTimeZone={displayTimeZone}
            extraTimeZones={shareExtraZones.length > 0 ? shareExtraZones : pinnedTimeZones.map(z => z.timeZone)}
            timeFormat={timeFormat}
            placeHolds={sharePlaceHolds}
            cloudConnected={scheduling.status.connected}
            onTogglePlaceHolds={setSharePlaceHolds}
            onAddExtraTimeZone={tz => setShareExtraZones(prev => (prev.includes(tz) ? prev : [...prev, tz]))}
            onRemoveExtraTimeZone={tz => setShareExtraZones(prev => prev.filter(x => x !== tz))}
            onRemoveSlot={removeProposedSlot}
            onClearSlots={clearProposedSlots}
            onCreateLink={async (kind, linkTitle) => {
              const link = await scheduling.createLink({
                kind,
                title: linkTitle,
                candidateSlots: proposedSlots.map(s => ({ start: s.start, end: s.end })),
              })
              return link.url
            }}
            onSendViaPureMail={async (linkTitle, body) => {
              await openPureMailCompose({ subject: `Proposed times: ${linkTitle}`, body })
            }}
            onClose={() => setShareMode(false)}
          />
        )}
        {persistFailure && (
          <Section aria-live="assertive">
            <Kicker>Changes are not being saved</Kicker>
            <span style={{ color: 'var(--platform-colors-danger-text)' }}>
              {persistFailure} New events and edits will be lost if the app
              closes before saving succeeds.
            </span>
          </Section>
        )}
        {teamNotice && (
          <Section aria-live="polite">
            <Kicker>{team.meta?.organisation ?? 'Team'} calendar</Kicker>
            <span style={{ color: 'var(--platform-colors-text-secondary)' }}>
              {teamNotice}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setTeamNotice(null)}>
              OK
            </Button>
          </Section>
        )}
        {bootNotice && (
          <Section aria-live="polite">
            <Kicker>Google Calendar</Kicker>
            <span style={{ color: 'var(--platform-colors-text-secondary)' }}>
              {bootNotice}
            </span>
          </Section>
        )}
        {refreshError && (
          <Section aria-live="polite">
            <Kicker>Sync failed</Kicker>
            <span style={{ color: 'var(--platform-colors-text-secondary)' }}>
              Could not refresh from Google Calendar; showing the last synced
              events. ({refreshError})
            </span>
          </Section>
        )}
        {showDemoExit && (
          <Section aria-live="polite">
            <Kicker>Sample events</Kicker>
            <div
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <span>
                Your Google Calendar is connected. Remove the sample events
                PureCalendar started with?
              </span>
              <Button
                size="sm"
                onClick={() => setStore(current => clearDemoData(current))}
              >
                Remove samples
              </Button>
              <Button
                size="sm"
                variant="subtle"
                onClick={() => setStore(current => keepDemoData(current))}
              >
                Keep them
              </Button>
            </div>
          </Section>
        )}
        {needsSyncAttention && (
          <Section aria-live="polite">
            <Kicker>Sync needs attention</Kicker>
            <div
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <span>
                {syncSummary.conflict} conflict
                {syncSummary.conflict === 1 ? '' : 's'} and {syncSummary.failed}{' '}
                failed item{syncSummary.failed === 1 ? '' : 's'} need review.
              </span>
              <Button
                size="sm"
                variant="subtle"
                onClick={() =>
                  setStore(current => retryCalendarSyncFailures(current))
                }
              >
                Retry all
              </Button>
            </div>
          </Section>
        )}
        {draftError && !pendingDraft && !pendingInvite && (
          <Section aria-live="assertive">
            <Kicker>Calendar handoff</Kicker>
            <span style={{ color: 'var(--platform-colors-danger-text)' }}>
              {draftError}
            </span>
          </Section>
        )}
        {pendingDraft && (
          <Section>
            <Kicker>Draft event from email</Kicker>
            <strong>{pendingDraft.intent.source.label}</strong>
            <div
              style={{
                color: 'var(--platform-colors-text-secondary)',
                marginTop: 4,
              }}
            >
              Review the details, choose a time, then create the event. Nothing
              is added to the calendar until you confirm.
            </div>
          </Section>
        )}
        {pendingInvite && (
          <Section>
            <Kicker>Calendar invite from email</Kicker>
            <strong>{pendingInvite.intent.title}</strong>
            <div
              style={{
                color: 'var(--platform-colors-text-secondary)',
                marginTop: 4,
              }}
            >
              {pendingInvite.intent.method} · sequence{' '}
              {pendingInvite.intent.sequence} ·{' '}
              {pendingInvite.intent.source.label}
            </div>
            <div
              style={{
                color: 'var(--platform-colors-text-secondary)',
                marginTop: 4,
              }}
            >
              Review the invite and response. PureCalendar will add, update, or
              cancel the matching event only after you confirm.
            </div>
          </Section>
        )}
        <CalendarViewport
          ref={calendarViewportRef}
          data-agent-ref="@open"
          data-agent-label="Calendar"
        >
          {compact ? (
            <CompactAgenda
              days={compactDays}
              events={visibleEvents}
              tasks={scheduledTasks}
              timeZone={displayTimeZone}
              now={now}
              isLocal={event => isLocalCalendar(store, event.calendarId)}
              eventColor={event =>
                calendarCategoryColor(
                  store.calendars.find(item => item.id === event.calendarId),
                )
              }
              taskColor={EVENT_CATEGORY_COLORS.tasks}
              onOpenEvent={event => {
                setSelectedRangeError(null)
                setSelectedEventId(event.id)
                setSelectedTaskId(null)
                setDetailsOpen(true)
              }}
              onOpenTask={openTaskDetail}
              onAddOnDay={day => createEventOnDay(day)}
            />
          ) : mobileAgenda ? (
            <MobileAgenda
              days={compactDays}
              events={visibleEvents}
              tasks={scheduledTasks}
              timeZone={displayTimeZone}
              now={now}
              isLocal={event => isLocalCalendar(store, event.calendarId)}
              eventColor={event =>
                calendarCategoryColor(
                  store.calendars.find(item => item.id === event.calendarId),
                )
              }
              taskColor={EVENT_CATEGORY_COLORS.tasks}
              onOpenEvent={event => {
                setSelectedRangeError(null)
                setSelectedEventId(event.id)
                setSelectedTaskId(null)
                setDetailsOpen(true)
              }}
              onOpenTask={openTaskDetail}
            />
          ) : (
            renderEvents()
          )}
        </CalendarViewport>
        {mobile && (
          <MobileViewSwitch role="group" aria-label="Switch calendar view">
            {MOBILE_VIEWS.map(option => (
              <MobileViewOption
                key={option.value}
                type="button"
                aria-pressed={view === option.value}
                onClick={() => changeView(option.value)}
              >
                {option.label}
              </MobileViewOption>
            ))}
          </MobileViewSwitch>
        )}
        <StatusBand aria-live="polite" style={hideInCompact ?? hideOnMobile}>
          <StatusBandItem
            $tone={
              persistFailure || saveState === 'dirty' ? 'pending' : 'rest'
            }
          >
            {persistFailure
              ? 'Changes are not being saved'
              : saveState === 'saving'
              ? 'Saving…'
              : saveState === 'dirty'
              ? 'Unsaved changes'
              : lastSavedAt
              ? `Saved ${formatSavedAt(lastSavedAt)}`
              : 'Saved · edits apply as you make them'}
          </StatusBandItem>
          {lastSyncedAt != null && (
            <StatusBandItem $tone="rest">
              Synced{' '}
              {formatTimeInTimeZone(
                new Date(lastSyncedAt).toISOString(),
                displayTimeZone,
              )}
            </StatusBandItem>
          )}
          <StatusBandItem $tone="rest">
            {(() => {
              let count = visibleEvents.length
              let label = 'this week'
              if (view === 'day') {
                const dayStart = startOfDayIso(anchorDate, displayTimeZone)
                const dayEnd = endOfDayIso(anchorDate, displayTimeZone)
                count = visibleCalendarEvents(store, dayStart, dayEnd).length
                label = sameDate(anchorDate, now, displayTimeZone)
                  ? 'today'
                  : `on ${dayLabel(anchorDate, displayTimeZone)}`
              } else if (view === 'month') {
                const mDays = monthGridDays(anchorDate, displayTimeZone)
                const mStart = startOfDayIso(mDays[0] ?? anchorDate, displayTimeZone)
                const mEnd = endOfDayIso(mDays[mDays.length - 1] ?? anchorDate, displayTimeZone)
                count = visibleCalendarEvents(store, mStart, mEnd).length
                label = 'this month'
              }
              return `${count} event${count === 1 ? '' : 's'} ${label}`
            })()}
          </StatusBandItem>
        </StatusBand>
      </Main>

      {meetingFinderOpen && (
        <MeetingTimeFinder
          hidden={compact}
          defaultFrom={dateKeyInTimeZone(new Date(Math.max(Date.now(), anchorDate.getTime())), displayTimeZone)}
          defaultTo={dateKeyInTimeZone(new Date(Math.max(Date.now(), anchorDate.getTime()) + 6 * 86_400_000), displayTimeZone)}
          readOwner={readMeetingOwner}
          busyReader={meetingBusyReader}
          teammates={team.meta ? team.meta.people.filter(person => person.id !== team.meta!.me.id) : []}
          ownerTimeZone={displayTimeZone}
          pinnedTimeZones={pinnedTimeZones}
          savedContacts={store.settings.savedContacts ?? []}
          timeFormat={timeFormat}
          cloudConnected={scheduling.status.connected}
          saveDraft={saveMeetingDraft}
          onOpenDraft={eventId => {
            const draft = latestStoreRef.current.events.find(item => item.id === eventId)
            if (draft) setAnchorDate(new Date(draft.startsAt))
            setSelectedEventId(eventId)
            setSelectedTaskId(null)
            setDetailsOpen(true)
          }}
          onCreateLinkFromSlots={async (kind, linkTitle, slots: CandidateSlot[]) => {
            const link = await scheduling.createLink({ kind, title: linkTitle, candidateSlots: slots })
            return link.url
          }}
          onSendViaPureMail={async input => {
            await openPureMailCompose(input)
          }}
          onRememberContacts={rememberContacts}
          onClose={() => setMeetingFinderOpen(false)}
        />
      )}

      {!compact && schedulingPanelOpen && (
        <SchedulingLinksPanel
          store={store}
          displayTimeZone={displayTimeZone}
          timeFormat={timeFormat}
          cloudConnected={scheduling.status.connected}
          cloudOrgName={scheduling.status.organisation}
          cloudPublicUrl={scheduling.status.publicUrl}
          links={scheduling.links}
          bookings={scheduling.bookings}
          pollVotes={scheduling.pollVotes}
          busySyncLabel={scheduling.busySyncLabel}
          onClose={() => setSchedulingPanelOpen(false)}
          onRefresh={scheduling.refresh}
          onCreateBookingLink={async input => {
            await scheduling.createLink({ kind: 'booking', ...input })
          }}
          onToggleLinkActive={scheduling.toggleLinkActive}
          onDeleteLink={scheduling.deleteLink}
          onConfirmBooking={scheduling.confirmBooking}
          onCancelBooking={scheduling.cancelBooking}
          onFinalizePoll={async (linkId, startsAt, endsAt) => {
            const res = await scheduling.finalizePoll(linkId, startsAt, endsAt)
            const calId = firstEditableCalendarId(store)
            if (calId) {
              const ev: CalendarEvent = {
                ...createDraftEvent(calId, res.booking.startsAt, res.booking.linkTitle, displayTimeZone),
                endsAt: res.booking.endsAt,
                attendees: res.participants.map(p => ({ name: p.name, email: p.email, response: 'accepted' as const })),
              }
              setStore(current => ({ ...current, events: [...current.events, ev] }))
            }
          }}
          onSendLinkViaPureMail={async link => {
            await openPureMailCompose({
              subject: `Book a time: ${link.title}`,
              body: `You can pick a time that works in your timezone here:\n${link.url}\n`,
            })
          }}
          onEmailGuestViaPureMail={async booking => {
            await openPureMailCompose({
              to: [{ email: booking.guestEmail, name: booking.guestName }],
              subject: `Re: ${booking.linkTitle}`,
              body: `Hi ${booking.guestName},\n\nLooking forward to our upcoming meeting.\n`,
            })
          }}
          onOpenExternalUrl={url => void openExternalUrl(url)}
          onStartShareAvailability={() => {
            setSchedulingPanelOpen(false)
            setShareMode(true)
          }}
        />
      )}

      {!compact && autoTimeblockOpen && (
        <AutoTimeblockPanel
          open={autoTimeblockOpen}
          timeZone={displayTimeZone}
          config={effectiveTimeblockConfig}
          requests={combinedTimeblockRequests}
          plan={autoTimeblockPlan}
          lastAcceptedBatch={lastAcceptedBatch}
          crossAppCandidateCount={crossAppCandidates.length}
          onUpdateConfig={patch => {
            const nextOverrides = { ...autoTimeblockOverrides, ...patch }
            setAutoTimeblockOverrides(nextOverrides)
            const startKey = dateKeyInTimeZone(anchorDate, displayTimeZone)
            const nextConfig = DEFAULT_AUTO_TIMEBLOCK_CONFIG(
              displayTimeZone,
              startKey,
              {
                workingDays: availability.availableDays,
                workStartMinutes: (availability.availableStartHour ?? 9) * 60,
                workEndMinutes: (availability.availableEndHour ?? 17) * 60,
                ...nextOverrides,
              },
            )
            runTimeblockProposalEngine(combinedTimeblockRequests, nextConfig)
          }}
          onAddRequest={req => {
            handleAddTimeblockRequest(req)
            runTimeblockProposalEngine(
              [...combinedTimeblockRequests, req],
              effectiveTimeblockConfig,
            )
          }}
          onRemoveRequest={reqId => {
            handleRemoveTimeblockRequest(reqId)
            runTimeblockProposalEngine(
              combinedTimeblockRequests.filter(r => r.id !== reqId),
              effectiveTimeblockConfig,
            )
          }}
          onImportCrossApp={handleImportCrossAppProposals}
          onGeneratePlan={handleGenerateTimeblockPlan}
          onAcceptBlock={handleAcceptTimeblock}
          onAcceptAll={handleAcceptAllTimeblocks}
          onStageAllAsDrafts={handleStageAllTimeblocksAsDrafts}
          onRejectBlock={handleRejectTimeblock}
          onRejectAll={handleRejectAllTimeblocks}
          onUndoLastAccept={handleUndoLastTimeblockAccept}
          onApplyUnschedulableAction={handleApplyUnschedulableAction}
          onClose={() => setAutoTimeblockOpen(false)}
        />
      )}

      <CommandPalette
        open={!compact && commandPaletteOpen}
        links={scheduling.links}
        timeFormat={timeFormat}
        onClose={() => setCommandPaletteOpen(false)}
        onChangeView={changeView}
        onGoToday={() => setAnchorDate(new Date())}
        onNewEvent={createEvent}
        onFocusQuickAdd={() => quickAddInputRef.current?.focus()}
        onOpenAutoTimeblock={() => {
          setAutoTimeblockOpen(true)
          if (!autoTimeblockPlan) {
            runTimeblockProposalEngine(
              combinedTimeblockRequests,
              effectiveTimeblockConfig,
            )
          }
        }}
        onToggleShareAvailability={() => setShareMode(v => !v)}
        onOpenTimeFinder={() => setMeetingFinderOpen(true)}
        onOpenSchedulingStudio={() => setSchedulingPanelOpen(true)}
        onToggleLeftRail={toggleLeftRail}
        onToggleTimeFormat={toggleTimeFormat}
        onPreviewTimeZone={setPreviewTimeZone}
        onPinTimeZone={addPinnedTimeZone}
        onCopyLink={url => void navigator.clipboard?.writeText(url).catch(() => undefined)}
      />

      {calendarPanelOpen && (
        <CalendarDrawer style={hideInCompact}>
            <DrawerHeader>
              <Kicker>Calendars</Kicker>
              <Button size="sm" onClick={() => setCalendarPanelOpen(false)}>
                Close
              </Button>
            </DrawerHeader>
            <Section>
              <Kicker>Month</Kicker>
              <Title>
                {new Intl.DateTimeFormat(undefined, {
                  month: 'long',
                  year: 'numeric',
                }).format(anchorDate)}
              </Title>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <Button size="sm" onClick={() => shiftRange(-1)}>
                  Previous
                </Button>
                <Button size="sm" onClick={() => setAnchorDate(new Date())}>
                  Today
                </Button>
                <Button size="sm" onClick={() => shiftRange(1)}>
                  Next
                </Button>
              </div>
            </Section>
            <Section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <Kicker>Calendars</Kicker>
                {store.calendars.some(c => !c.visible) && (
                  <LinkButton
                    type="button"
                    onClick={() =>
                      setStore(current => ({
                        ...current,
                        calendars: current.calendars.map(c => ({
                          ...c,
                          visible: true,
                        })),
                      }))
                    }
                  >
                    Show all
                  </LinkButton>
                )}
              </div>
              {store.calendars.map(calendar => {
                const reason = readOnlyReasonForEvent(calendar, null)
                const syncMeta = calendar.lastSyncError
                  ? `Sync error: ${calendar.lastSyncError}`
                  : calendar.lastSyncedAt
                    ? `Synced ${formatTimeInTimeZone(calendar.lastSyncedAt, displayTimeZone)}`
                    : null
                return (
                <CalendarManageRow key={calendar.id} {...calendarRefs(calendar)}>
                  <CalendarToggle
                    type="button"
                    role="switch"
                    aria-checked={calendar.visible}
                    aria-label={`${
                      calendar.visible ? 'Hide' : 'Show'
                    } ${calendar.name}`}
                    onClick={() =>
                      setStore(current =>
                        setCalendarVisibility(
                          current,
                          calendar.id,
                          !calendar.visible,
                        ),
                      )
                    }
                  >
                    <Checkbox
                      $on={calendar.visible}
                      $color={calendarCategoryColor(calendar)}
                    >
                      {calendar.visible ? '✓' : ''}
                    </Checkbox>
                    <CalendarName $dim={!calendar.visible}>
                      {calendar.name}
                      {calendar.readOnly ? (
                        <ReadOnlyMark>{reason ?? 'read-only'}</ReadOnlyMark>
                      ) : null}
                      {syncMeta ? (
                        <span
                          style={{
                            display: 'block',
                            fontSize: 11,
                            color: calendar.lastSyncError
                              ? 'var(--platform-colors-danger-text)'
                              : 'var(--platform-colors-text-secondary)',
                          }}
                        >
                          {syncMeta}
                        </span>
                      ) : null}
                    </CalendarName>
                  </CalendarToggle>
                  <RowAction
                    type="button"
                    aria-label={`Edit ${calendar.name}`}
                    onClick={() =>
                      setCalendarEditId(
                        calendarEditId === calendar.id ? null : calendar.id,
                      )
                    }
                  >
                    ✎
                  </RowAction>
                  <RowAction
                    type="button"
                    $danger={calendarRemoveArmedId === calendar.id}
                    aria-label={`Remove ${calendar.name}`}
                    onClick={() => {
                      if (calendarRemoveArmedId !== calendar.id) {
                        setCalendarRemoveArmedId(calendar.id)
                        return
                      }
                      setStore(current => removeCalendar(current, calendar.id))
                      recordUserOperation(
                        'calendar.calendar.remove',
                        `Removed calendar "${calendar.name}"`,
                      )
                      setCalendarRemoveArmedId(null)
                      setCalendarEditId(null)
                    }}
                  >
                    {calendarRemoveArmedId === calendar.id ? 'Sure?' : '×'}
                  </RowAction>
                  {calendarEditId === calendar.id && (
                    <CalendarEditPanel>
                      <EditField
                        aria-label="Calendar name"
                        defaultValue={calendar.name}
                        onKeyDown={event => {
                          if (event.key === 'Escape') {
                            event.preventDefault()
                            setCalendarEditId(null)
                          }
                          if (event.key !== 'Enter') return
                          setStore(current =>
                            updateCalendar(current, calendar.id, {
                              name: event.currentTarget.value,
                            }),
                          )
                          setCalendarEditId(null)
                        }}
                        onBlur={event =>
                          setStore(current =>
                            updateCalendar(current, calendar.id, {
                              name: event.currentTarget.value,
                            }),
                          )
                        }
                      />
                      <ColorSwatches>
                        {CALENDAR_COLOR_CHOICES.map(choice => (
                          <ColorSwatch
                            key={choice}
                            type="button"
                            aria-label={`Colour ${choice}`}
                            $color={choice}
                            $selected={
                              calendarCategoryColor(calendar) ===
                              (readableAccentColor(choice) ?? choice)
                            }
                            onClick={() =>
                              setStore(current =>
                                updateCalendar(current, calendar.id, {
                                  color: choice,
                                }),
                              )
                            }
                          />
                        ))}
                      </ColorSwatches>
                    </CalendarEditPanel>
                  )}
                </CalendarManageRow>
                )
              })}

              {addCalendarMode === null ? (
                <AddRow>
                  <LinkButton
                    type="button"
                    onClick={() => setAddCalendarMode('ics')}
                  >
                    + Calendar by link
                  </LinkButton>
                  <LinkButton
                    type="button"
                    onClick={() => setAddCalendarMode('google')}
                  >
                    + Shared Google calendar
                  </LinkButton>
                  <LinkButton
                    type="button"
                    onClick={() => setAddCalendarMode('local')}
                  >
                    + Local calendar
                  </LinkButton>
                </AddRow>
              ) : (
                <CalendarEditPanel>
                  <EditField
                    autoFocus
                    aria-label={
                      addCalendarMode === 'google'
                        ? 'Google calendar address'
                        : addCalendarMode === 'ics'
                          ? 'Calendar feed address'
                          : 'New calendar name'
                    }
                    placeholder={
                      addCalendarMode === 'google'
                        ? 'Address or Google share link'
                        : addCalendarMode === 'ics'
                          ? 'https://…/basic.ics or webcal://…'
                          : 'Calendar name'
                    }
                    value={addCalendarDraft}
                    onChange={event =>
                      setAddCalendarDraft(event.currentTarget.value)
                    }
                    onKeyDown={event => {
                      if (event.key === 'Escape') {
                        event.preventDefault()
                        closeAddCalendar()
                      }
                      if (event.key !== 'Enter') return
                      if (addCalendarMode === 'google') {
                        void addGoogleCalendarById(addCalendarDraft)
                      } else if (addCalendarMode === 'ics') {
                        addIcsFeedFromUrl(addCalendarDraft)
                      } else {
                        addLocalCalendarNamed(addCalendarDraft)
                      }
                    }}
                  />
                  <AddRow>
                    <LinkButton
                      type="button"
                      disabled={addCalendarBusy}
                      onClick={() => {
                        if (addCalendarMode === 'google') {
                          void addGoogleCalendarById(addCalendarDraft)
                        } else if (addCalendarMode === 'ics') {
                          addIcsFeedFromUrl(addCalendarDraft)
                        } else {
                          addLocalCalendarNamed(addCalendarDraft)
                        }
                      }}
                    >
                      {addCalendarBusy ? 'Checking…' : 'Add'}
                    </LinkButton>
                    <LinkButton type="button" onClick={closeAddCalendar}>
                      Cancel
                    </LinkButton>
                  </AddRow>
                  {addCalendarMode === 'ics' && (
                    <HelpNote>
                      In Google Calendar → the calendar's Settings → Integrate
                      calendar, copy “Secret address in iCal format”. Works
                      without connecting a Google account, and covers iCloud,
                      Outlook and most other providers too. Read-only, and it
                      refreshes every 5 minutes. Treat the address like a
                      password — anyone holding it can read the calendar.
                    </HelpNote>
                  )}
                  {addCalendarMode === 'google' && (
                    <HelpNote>
                      Paste the calendar's address (often just someone's
                      email) or the “add this calendar” link Google sends
                      when a calendar is shared. It must already be shared
                      with this account; PureCalendar reads it without
                      subscribing.
                    </HelpNote>
                  )}
                  {addCalendarError && (
                    <ErrorNote role="alert">{addCalendarError}</ErrorNote>
                  )}
                </CalendarEditPanel>
              )}
            </Section>
            <Section>
              <Kicker>Import &amp; Export (.ics)</Kicker>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
                <div>
                  <input
                    ref={icsFileInputRef}
                    type="file"
                    accept=".ics,text/calendar"
                    style={{ display: 'none' }}
                    onChange={event => {
                      const file = event.target.files?.[0]
                      if (file) void handleImportIcsFile(file)
                      event.target.value = ''
                    }}
                  />
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => icsFileInputRef.current?.click()}
                  >
                    Import .ics file
                  </Button>
                </div>
                {icsImportSummary && (
                  <div
                    role="status"
                    style={{
                      fontSize: 'var(--pure-chrome-ui-size)',
                      color:
                        icsImportSummary.failed > 0 &&
                        icsImportSummary.added === 0 &&
                        icsImportSummary.updated === 0
                          ? 'var(--platform-colors-danger-text)'
                          : 'var(--platform-colors-text-secondary)',
                    }}
                  >
                    Imported: {icsImportSummary.added} added,{' '}
                    {icsImportSummary.updated} updated,{' '}
                    {icsImportSummary.skipped} skipped
                    {icsImportSummary.failed > 0
                      ? `, ${icsImportSummary.failed} failed`
                      : ''}
                    .{' '}
                    <LinkButton
                      type="button"
                      onClick={() => setIcsImportSummary(null)}
                    >
                      Dismiss
                    </LinkButton>
                    {icsImportSummary.errors.length > 0 && (
                      <div style={{ marginTop: 4 }}>
                        {icsImportSummary.errors.slice(0, 3).join(' ')}
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 'var(--pure-chrome-ui-size)' }}>
                    Export calendar
                    <select
                      aria-label="Export calendar scope"
                      value={icsExportCalendarId}
                      onChange={event =>
                        setIcsExportCalendarId(event.target.value)
                      }
                      style={{ display: 'block', width: '100%', marginTop: 4 }}
                    >
                      <option value="all">All visible calendars</option>
                      {store.calendars.map(calendar => (
                        <option key={calendar.id} value={calendar.id}>
                          {calendar.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <label style={{ flex: 1, fontSize: 'var(--pure-chrome-ui-size)' }}>
                      From
                      <EditField
                        type="date"
                        aria-label="Export start date"
                        value={icsExportFrom}
                        onChange={event => setIcsExportFrom(event.target.value)}
                      />
                    </label>
                    <label style={{ flex: 1, fontSize: 'var(--pure-chrome-ui-size)' }}>
                      To
                      <EditField
                        type="date"
                        aria-label="Export end date"
                        value={icsExportTo}
                        onChange={event => setIcsExportTo(event.target.value)}
                      />
                    </label>
                  </div>
                  <div>
                    <Button
                      size="sm"
                      variant="subtle"
                      onClick={handleExportScopedIcs}
                    >
                      Export .ics
                    </Button>
                  </div>
                  {icsExportError && (
                    <ErrorNote role="alert">{icsExportError}</ErrorNote>
                  )}
                </div>
              </div>
            </Section>
        </CalendarDrawer>
      )}

      <AppSettingsPages pages={[
        { id: 'availability', label: 'Availability', description: 'Set the days and hours used to suggest meeting times. These preferences save automatically.' },
        { id: 'timezone', label: 'Timezone', description: 'Choose the timezone for display and event editing. Stored event times are unchanged.' },
        { id: 'providers', label: 'Accounts & calendars', description: 'Connect calendars and manage provider access. Credentials are kept in the shell vault.' },
      ]}>
            <Section id="availability">
              <Kicker>Availability</Kicker>
              <ProviderPanel>
                <ProviderRow>
                  <div>
                    <strong>
                      {availabilityLabel(
                        availability.availableDays,
                        availability.availableStartHour,
                        availability.availableEndHour,
                        displayTimeZone,
                      )}
                    </strong>
                    <div
                      style={{
                        color: 'var(--platform-colors-text-secondary)',
                        fontSize: 'var(--platform-typography-font-size-sm)',
                        marginTop: 3,
                      }}
                    >
                      These hours guide scheduling. Day and Week still show
                      every hour.
                    </div>
                  </div>
                </ProviderRow>
                <AvailabilityControls aria-label="Available days">
                  {WEEKDAY_OPTIONS.map(option => {
                    const active = availability.availableDays.includes(
                      option.value,
                    )
                    return (
                      <WeekdayToggle
                        key={option.value}
                        $active={active}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const nextDays = active
                            ? availability.availableDays.filter(
                                day => day !== option.value,
                              )
                            : [...availability.availableDays, option.value]
                          if (nextDays.length === 0) return
                          setStore(current => ({
                            ...current,
                            settings: {
                              ...current.settings,
                              availableDays: nextDays,
                            },
                          }))
                        }}
                      >
                        {option.label}
                      </WeekdayToggle>
                    )
                  })}
                </AvailabilityControls>
                <ProviderRow>
                  <label>
                    <span style={{ display: 'block', marginBottom: 6 }}>
                      Start
                    </span>
                    <select
                      value={availability.availableStartHour}
                      onChange={event => {
                        const nextStart = Number(event.target.value)
                        setStore(current => ({
                          ...current,
                          settings: {
                            ...current.settings,
                            availableStartHour: nextStart,
                            availableEndHour: Math.max(
                              nextStart + 1,
                              availability.availableEndHour,
                            ),
                          },
                        }))
                      }}
                      aria-label="Available start hour"
                    >
                      {Array.from({ length: 24 }, (_, hour) => (
                        <option key={hour} value={hour}>
                          {hourLabel(hour, displayTimeZone)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span style={{ display: 'block', marginBottom: 6 }}>
                      End
                    </span>
                    <select
                      value={availability.availableEndHour}
                      onChange={event => {
                        const nextEnd = Number(event.target.value)
                        setStore(current => ({
                          ...current,
                          settings: {
                            ...current.settings,
                            availableEndHour: nextEnd,
                            availableStartHour: Math.min(
                              availability.availableStartHour,
                              nextEnd - 1,
                            ),
                          },
                        }))
                      }}
                      aria-label="Available end hour"
                    >
                      {Array.from({ length: 24 }, (_, index) => index + 1).map(
                        hour => (
                          <option key={hour} value={hour}>
                            {hourLabel(hour, displayTimeZone)}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                </ProviderRow>
              </ProviderPanel>
            </Section>
            <Section id="timezone">
              <Kicker>Timezone</Kicker>
              <ProviderPanel>
                <ProviderRow>
                  <div>
                    <strong>
                      Timezone:{' '}
                      {timeZoneConfig.mode === 'system'
                        ? `System (${timeZoneConfig.systemTimeZone})`
                        : displayTimeZone}
                    </strong>
                    <div
                      style={{
                        color: 'var(--platform-colors-text-secondary)',
                        fontSize: 'var(--platform-typography-font-size-sm)',
                        marginTop: 3,
                      }}
                    >
                      Events stay stored as ISO instants. This setting changes
                      calendar display and wall-time editing.
                    </div>
                    {timeZoneConfig.fallback && (
                      <div
                        style={{
                          color: 'var(--platform-colors-warning)',
                          fontSize: 'var(--platform-typography-font-size-sm)',
                          marginTop: 6,
                        }}
                      >
                        Invalid fixed timezone; using system timezone.
                      </div>
                    )}
                  </div>
                  <Badge tone="neutral">{displayTimeZone}</Badge>
                </ProviderRow>
                <label>
                  <span style={{ display: 'block', marginBottom: 6 }}>
                    Mode
                  </span>
                  <select
                    value={store.settings.timeZoneMode ?? 'system'}
                    onChange={event =>
                      setStore(current => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          timeZoneMode: event.target.value as
                            | 'system'
                            | 'fixed',
                        },
                      }))
                    }
                    aria-label="Calendar timezone mode"
                  >
                    <option value="system">System timezone</option>
                    <option value="fixed">Fixed timezone</option>
                  </select>
                </label>
                <label>
                  <span style={{ display: 'block', marginBottom: 6 }}>
                    Fixed timezone
                  </span>
                  <input
                    list="purecalendar-timezones"
                    value={
                      store.settings.timeZone ?? timeZoneConfig.systemTimeZone
                    }
                    onChange={event =>
                      setStore(current => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          timeZone: event.target.value,
                        },
                      }))
                    }
                    aria-label="Calendar fixed timezone"
                  />
                  <datalist id="purecalendar-timezones">
                    {Array.from(
                      new Set([
                        timeZoneConfig.systemTimeZone,
                        ...COMMON_TIME_ZONES,
                      ]),
                    ).map(timeZone => (
                      <option key={timeZone} value={timeZone} />
                    ))}
                  </datalist>
                </label>
                <label>
                  <span style={{ display: 'block', marginBottom: 6 }}>
                    Secondary timezone (optional)
                  </span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      list="purecalendar-timezones"
                      placeholder="e.g. Europe/London"
                      value={store.settings.secondaryTimeZone ?? ''}
                      onChange={event =>
                        setStore(current => ({
                          ...current,
                          settings: {
                            ...current.settings,
                            secondaryTimeZone:
                              event.target.value.trim() || undefined,
                          },
                        }))
                      }
                      aria-label="Secondary timezone"
                    />
                    {store.settings.secondaryTimeZone && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setStore(current => ({
                            ...current,
                            settings: {
                              ...current.settings,
                              secondaryTimeZone: undefined,
                            },
                          }))
                        }
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </label>
              </ProviderPanel>
            </Section>
            <div id="providers">
            <Section>
              <Title>Calendar settings</Title>
              <p
                style={{
                  color: 'var(--platform-colors-text-secondary)',
                  marginTop: 8,
                }}
              >
                Configure provider access here. Public Google settings are
                stored with the app; client secrets and OAuth tokens stay in the
                shell vault.
              </p>
            </Section>
            <Section>
              <Kicker>Calendar connections</Kicker>
              <ProviderOptionGrid aria-label="Calendar provider options">
                {CALENDAR_PROVIDER_OPTIONS.map(option => (
                  <ProviderOptionCard
                    key={option.id}
                    type="button"
                    $active={selectedCalendarProvider.id === option.id}
                    onClick={() => setSelectedCalendarProviderId(option.id)}
                  >
                    <ProviderOptionTitleRow>
                      <ProviderOptionTitle>{option.title}</ProviderOptionTitle>
                      <Badge
                        tone="accent"
                      >
                        {option.badge}
                      </Badge>
                    </ProviderOptionTitleRow>
                    <ProviderOptionDescription>
                      {option.description}
                    </ProviderOptionDescription>
                    <ProviderOptionMeta>{option.meta}</ProviderOptionMeta>
                  </ProviderOptionCard>
                ))}
              </ProviderOptionGrid>
            </Section>
            <Section>
              {/*
                * The setup below follows the card you picked. It used to be
                * "Google provider setup", shown whatever you selected — so two
                * of three connectors were a dead end, and the panel above just
                * repeated the selected card's title back at you.
                */}
              <Kicker>Set up {selectedCalendarProvider.title}</Kicker>
              <GoogleProviderPanel>
                <ProviderRow>
                  <div>
                    <GoogleProviderTitle>
                      {selectedCalendarProvider.title}
                    </GoogleProviderTitle>
                    <GoogleProviderDescription>
                      {selectedCalendarProvider.defaults}
                    </GoogleProviderDescription>
                  </div>
                  {selectedCalendarProvider.id === 'google' ? (
                    <Badge tone={googleStatus?.connected ? 'accent' : 'neutral'}>
                      {googleStateLabel}
                    </Badge>
                  ) : null}
                </ProviderRow>

                {selectedCalendarProvider.id === 'google' ? (
                  <ProviderConnection
                    credentialId={GOOGLE_CREDENTIAL_ID}
                    title="Google account"
                    description="Connect once; Mail and Calendar share the account. New events sync after reopening the app."
                    scopes={CALENDAR_SCOPES}
                    onStatusChange={setGoogleStatus}
                  />
                ) : (
                  <CalendarEditPanel>
                    <EditField
                      aria-label={
                        selectedCalendarProvider.id === 'ics'
                          ? 'Calendar feed address'
                          : 'New calendar name'
                      }
                      placeholder={
                        selectedCalendarProvider.id === 'ics'
                          ? 'https://…/basic.ics or webcal://…'
                          : 'Calendar name'
                      }
                      value={settingsCalendarDraft}
                      onChange={event =>
                        setSettingsCalendarDraft(event.currentTarget.value)
                      }
                      onKeyDown={event => {
                        if (event.key !== 'Enter') return
                        event.preventDefault()
                        submitSettingsCalendar()
                      }}
                    />
                    <AddRow>
                      {/* Only the ics/local paths are reachable here, and
                          neither goes async — the busy flag belongs solely
                          to the drawer's add-by-Google-address flow. */}
                      <LinkButton
                        type="button"
                        disabled={!settingsCalendarDraft.trim()}
                        onClick={submitSettingsCalendar}
                      >
                        {selectedCalendarProvider.id === 'ics'
                          ? 'Subscribe'
                          : 'Create calendar'}
                      </LinkButton>
                    </AddRow>
                    {addCalendarError ? (
                      <HelpNote>{addCalendarError}</HelpNote>
                    ) : null}
                    {selectedCalendarProvider.id === 'ics' ? (
                      <HelpNote>
                        In Google Calendar → the calendar's Settings → Integrate
                        calendar, copy “Secret address in iCal format”. Works
                        without connecting a Google account, and covers iCloud,
                        Outlook and most other providers too. Read-only, and it
                        refreshes every 5 minutes. Treat the address like a
                        password — anyone holding it can read the calendar.
                      </HelpNote>
                    ) : (
                      <HelpNote>
                        Kept with the rest of your workspace. Nothing leaves the
                        machine, and no provider can rate-limit it.
                      </HelpNote>
                    )}
                  </CalendarEditPanel>
                )}
              </GoogleProviderPanel>
            </Section>
            </div>
      </AppSettingsPages>

      {detailsOpen && (
        <DetailsOverlayBackdrop
          onClick={() => setDetailsOpen(false)}
          {...(mobile ? { 'data-mobile-sheet': '' } : {})}
        >
          <DetailsOverlay
            ref={detailsOverlayRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={mobile ? 'Event inspector' : 'Calendar details'}
            onClick={event => event.stopPropagation()}
            {...(mobile ? { 'data-mobile-sheet': '' } : {})}
          >
            <DetailsOverlayHeader>
              <DetailsHeaderCopy>
                {!mobile && <Kicker>Details</Kicker>}
                <Title>
                  {pendingInvite
                    ? 'Review calendar invite'
                    : pendingDraft
                    ? 'Review calendar draft'
                    : selectedTask
                    ? selectedTask.title || 'Task details'
                    : selectedEvent
                    ? selectedEvent.title || 'Event details'
                    : 'Calendar details'}
                </Title>
              </DetailsHeaderCopy>
              <DetailsHeaderActions>
                {((selectedEvent && eventEditing) || selectedTask) && (
                  <DetailsSaveButton
                    type="button"
                    disabled={saveState === 'saving'}
                    // Close only after the current revision is confirmed saved.
                    onClick={() => {
                      void saveNow().then(saved => {
                        if (saved) setDetailsOpen(false)
                      })
                    }}
                  >
                    {saveState === 'saving' ? 'Saving…' : 'Save'}
                  </DetailsSaveButton>
                )}
                <DetailsCloseButton
                  type="button"
                  aria-label="Close"
                  title="Close"
                  onClick={() => {
                    // Flush before closing: an edit made in the last 800ms
                    // would otherwise ride only on the debounce timer.
                    void saveNow()
                    setDetailsOpen(false)
                  }}
                >
                  <PlatformIcon icon={X} size={16} strokeWidth={1.75} />
                </DetailsCloseButton>
              </DetailsHeaderActions>
            </DetailsOverlayHeader>
            <DetailsOverlayBody>
              <DetailsPanel
                {...(!pendingInvite && !selectedTask && selectedEvent
                  ? eventRefs(selectedEvent)
                  : {})}
              >
                {persistFailure && (
                  <ErrorNote role="alert">
                    Changes could not be saved. {persistFailure} Try Save again.
                  </ErrorNote>
                )}
                {pendingInvite ? (
                  <>
                    <Title>Review calendar invite</Title>
                    {draftError && (
                      <p
                        style={{ color: 'var(--platform-colors-danger-text)' }}
                      >
                        {draftError}
                      </p>
                    )}
                    <FieldStack>
                      <FieldLabel>
                        Title
                        <input
                          value={pendingInvite.title}
                          onChange={event =>
                            setPendingInvite(current =>
                              current
                                ? {
                                    ...current,
                                    title: event.target.value,
                                  }
                                : current,
                            )
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Calendar
                        <select
                          value={pendingInvite.calendarId}
                          onChange={event =>
                            setPendingInvite(current =>
                              current
                                ? {
                                    ...current,
                                    calendarId: event.target.value,
                                  }
                                : current,
                            )
                          }
                          disabled={writableCalendars.length === 0}
                        >
                          {writableCalendars.map(calendar => (
                            <option key={calendar.id} value={calendar.id}>
                              {calendar.name}
                            </option>
                          ))}
                        </select>
                      </FieldLabel>
                      <p>Importing saves a calendar copy. Respond from the original invitation in Mail to notify its organizer.</p>
                      <FieldLabel>
                        Description
                        <textarea
                          value={pendingInvite.description}
                          onChange={event =>
                            setPendingInvite(current =>
                              current
                                ? {
                                    ...current,
                                    description: event.target.value,
                                  }
                                : current,
                            )
                          }
                        />
                      </FieldLabel>
                    </FieldStack>
                    <p>
                      {formatTime(
                        pendingInvite.intent.startsAt,
                        displayTimeZone,
                      )}{' '}
                      to{' '}
                      {formatTime(pendingInvite.intent.endsAt, displayTimeZone)}
                    </p>
                    <p>
                      Organizer:{' '}
                      {pendingInvite.intent.organizer?.name ?? 'Unknown'}
                    </p>
                    <p>Linked email: {pendingInvite.intent.source.label}</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={createPendingInviteEvent}
                      >
                        {pendingInvite.intent.status === 'cancelled'
                          ? 'Apply cancellation'
                          : 'Confirm invite'}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          setPendingInvite(null)
                          setDraftError(null)
                          setDetailsOpen(false)
                        }}
                      >
                        Cancel review
                      </Button>
                    </div>
                  </>
                ) : pendingDraft ? (
                  <>
                    <Title>Review calendar draft</Title>
                    {draftError && (
                      <p
                        style={{ color: 'var(--platform-colors-danger-text)' }}
                      >
                        {draftError}
                      </p>
                    )}
                    <FieldStack>
                      <FieldLabel>
                        Title
                        <input
                          value={pendingDraft.title}
                          onChange={event =>
                            setPendingDraft(current =>
                              current
                                ? {
                                    ...current,
                                    title: event.target.value,
                                  }
                                : current,
                            )
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Calendar
                        <select
                          value={pendingDraft.calendarId}
                          onChange={event =>
                            setPendingDraft(current =>
                              current
                                ? {
                                    ...current,
                                    calendarId: event.target.value,
                                  }
                                : current,
                            )
                          }
                          disabled={writableCalendars.length === 0}
                        >
                          {writableCalendars.map(calendar => (
                            <option key={calendar.id} value={calendar.id}>
                              {calendar.name}
                            </option>
                          ))}
                        </select>
                      </FieldLabel>
                      <FieldLabel>
                        Starts
                        <input
                          type="datetime-local"
                          value={pendingDraft.startsAt}
                          onChange={event =>
                            setPendingDraft(current =>
                              current
                                ? {
                                    ...current,
                                    startsAt: event.target.value,
                                  }
                                : current,
                            )
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Ends
                        <input
                          type="datetime-local"
                          value={pendingDraft.endsAt}
                          onChange={event =>
                            setPendingDraft(current =>
                              current
                                ? {
                                    ...current,
                                    endsAt: event.target.value,
                                  }
                                : current,
                            )
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Description
                        <textarea
                          value={pendingDraft.description}
                          onChange={event =>
                            setPendingDraft(current =>
                              current
                                ? {
                                    ...current,
                                    description: event.target.value,
                                  }
                                : current,
                            )
                          }
                        />
                      </FieldLabel>
                    </FieldStack>
                    <p>
                      Attendees:{' '}
                      {pendingDraft.intent.attendees
                        .map(attendee => attendee.name)
                        .join(', ') || 'None'}
                    </p>
                    <p>Linked email: {pendingDraft.intent.source.label}</p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={createPendingDraftEvent}
                      >
                        Create event
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          setPendingDraft(null)
                          setDraftError(null)
                          setDetailsOpen(false)
                        }}
                      >
                        Cancel draft
                      </Button>
                    </div>
                  </>
                ) : selectedTask ? (
                  <>
                    <Title>Task details</Title>
                    <FieldStack>
                      <FieldLabel>
                        Title
                        <input
                          value={selectedTask.title}
                          onChange={event =>
                            updateSelectedTask(selectedTask, {
                              title: event.target.value,
                            })
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Source
                        <input
                          value={selectedTask.sourceLabel}
                          onChange={event =>
                            updateSelectedTask(selectedTask, {
                              sourceLabel: event.target.value,
                            })
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Status
                        <select
                          value={selectedTask.status}
                          onChange={event =>
                            updateSelectedTask(selectedTask, {
                              status: event.target
                                .value as CalendarTask['status'],
                            })
                          }
                        >
                          <option value="open">Open</option>
                          <option value="done">Done</option>
                        </select>
                      </FieldLabel>
                      <FieldLabel>
                        Due
                        <input
                          type="datetime-local"
                          value={toDateTimeLocalValue(
                            selectedTask.dueAt,
                            displayTimeZone,
                          )}
                          onChange={event =>
                            updateSelectedTask(selectedTask, {
                              dueAt:
                                dateTimeLocalToIso(
                                  event.target.value,
                                  displayTimeZone,
                                ) ?? '',
                            })
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Scheduled start
                        <input
                          type="datetime-local"
                          value={toDateTimeLocalValue(
                            selectedTask.scheduledStart,
                            displayTimeZone,
                          )}
                          onChange={event =>
                            updateSelectedTask(selectedTask, {
                              scheduledStart:
                                dateTimeLocalToIso(
                                  event.target.value,
                                  displayTimeZone,
                                ) ?? '',
                            })
                          }
                        />
                      </FieldLabel>
                      <FieldLabel>
                        Scheduled end
                        <input
                          type="datetime-local"
                          value={toDateTimeLocalValue(
                            selectedTask.scheduledEnd,
                            displayTimeZone,
                          )}
                          onChange={event =>
                            updateSelectedTask(selectedTask, {
                              scheduledEnd:
                                dateTimeLocalToIso(
                                  event.target.value,
                                  displayTimeZone,
                                ) ?? '',
                            })
                          }
                        />
                      </FieldLabel>
                    </FieldStack>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Badge
                        tone={
                          selectedTask.status === 'done' ? 'neutral' : 'accent'
                        }
                      >
                        {selectedTask.status}
                      </Badge>
                      <Badge tone="neutral">{selectedTask.syncState}</Badge>
                    </div>
                    <p>
                      {selectedTask.scheduledStart
                        ? `${dayLabel(
                            new Date(selectedTask.scheduledStart),
                            displayTimeZone,
                          )}, ${formatTime(
                            selectedTask.scheduledStart,
                            displayTimeZone,
                          )}${
                            selectedTask.scheduledEnd
                              ? ` to ${formatTime(
                                  selectedTask.scheduledEnd,
                                  displayTimeZone,
                                )}`
                              : ''
                          }`
                        : selectedTask.dueAt
                        ? `Due ${dayLabel(
                            new Date(selectedTask.dueAt),
                            displayTimeZone,
                          )}, ${formatTime(
                            selectedTask.dueAt,
                            displayTimeZone,
                          )}`
                        : 'No due date or scheduled work block.'}
                    </p>
                    {(selectedTask.syncState === 'failed' ||
                      selectedTask.syncState === 'conflict') && (
                      <div>
                        <Kicker>Sync recovery</Kicker>
                        <p
                          style={{
                            color: 'var(--platform-colors-text-secondary)',
                          }}
                        >
                          This task has not cleanly synced. Retry queues it
                          again; mark resolved clears the local warning.
                        </p>
                        <div
                          style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                        >
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={retrySelectedTaskSync}
                          >
                            Retry sync
                          </Button>
                          <Button
                            size="sm"
                            variant="subtle"
                            onClick={resolveSelectedTaskSync}
                          >
                            Mark resolved
                          </Button>
                        </div>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Button
                        size="sm"
                        variant={
                          selectedTask.status === 'done' ? 'subtle' : 'primary'
                        }
                        onClick={() =>
                          updateSelectedTask(selectedTask, {
                            status:
                              selectedTask.status === 'done' ? 'open' : 'done',
                          })
                        }
                      >
                        {selectedTask.status === 'done'
                          ? 'Reopen'
                          : 'Mark done'}
                      </Button>
                    </div>
                  </>
                ) : selectedEvent && selectedCalendar ? (
                  <>
                    {eventEditing ? (
                    <DetailsEventGrid>
                      <div>
                        <Kicker>Event</Kicker>
                        <DetailsFormGrid>
                          {selectedEvent.recurrenceRule && (
                            <DetailsFullWidth>
                              <FieldLabel>
                                Edit repeating event
                                <select
                                  value={recurrenceEditScope}
                                  onChange={event =>
                                    setRecurrenceEditScope(
                                      event.target
                                        .value as RecurrenceEditScope,
                                    )
                                  }
                                  disabled={selectedEventReadOnly}
                                >
                                  <option value="this">This event only</option>
                                  <option value="following">
                                    This and following
                                  </option>
                                  <option value="all">All events</option>
                                </select>
                              </FieldLabel>
                            </DetailsFullWidth>
                          )}
                          <DetailsFullWidth>
                            <FieldLabel>
                              Title
                              <input
                                value={selectedEvent.title}
                                onChange={event =>
                                  updateSelectedEvent({
                                    title: event.target.value,
                                  })
                                }
                                disabled={selectedEventReadOnly}
                              />
                            </FieldLabel>
                          </DetailsFullWidth>
                          <FieldLabel>
                            Calendar
                            <select
                              value={selectedEvent.calendarId}
                              onChange={event => {
                                const calendarId = event.target.value
                                // Onto a team calendar: everyone's there at once, so it is live (no draft), and
                                // only teammates can be with it.
                                updateSelectedEvent(
                                  isTeamCalendarId(calendarId)
                                    ? {
                                        calendarId,
                                        lifecycle: 'active',
                                        status: 'confirmed',
                                        recurrenceRule: undefined,
                                        team: selectedEvent.team ?? {
                                          kind: selectedEvent.allDay ? 'date' : 'meeting',
                                          revision: 0,
                                          mayEdit: true,
                                        },
                                        attendees: selectedEvent.attendees.filter(attendee =>
                                          attendee.email.endsWith('@team.invalid'),
                                        ),
                                      }
                                    : { calendarId },
                                )
                              }}
                              disabled={selectedEventReadOnly}
                            >
                              {(selectedEventReadOnly
                                ? store.calendars
                                : writableCalendars
                              ).filter(calendar =>
                                // An event already kept somewhere stays with that account.
                                teamServerId(selectedEvent.id)
                                  ? isTeamCalendarId(calendar.id)
                                  : parseGoogleEventLocalId(selectedEvent.id)
                                    ? !isTeamCalendarId(calendar.id)
                                    : true,
                              ).map(calendar => (
                                <option key={calendar.id} value={calendar.id}>
                                  {calendar.name}
                                </option>
                              ))}
                            </select>
                          </FieldLabel>
                          {isTeamEvent(selectedEvent) && (
                            <FieldLabel>
                              Kind
                              <select
                                value={selectedEvent.team?.kind ?? (selectedEvent.allDay ? 'date' : 'meeting')}
                                disabled={selectedEventReadOnly}
                                onChange={event => {
                                  const kind = event.target.value === 'date' ? 'date' : 'meeting'
                                  const facts = { ...(selectedEvent.team ?? { revision: 0, mayEdit: true }), kind } as const
                                  updateSelectedEvent(
                                    kind === 'date'
                                      ? { ...allDayEventPatch(selectedEvent, true, displayTimeZone), team: facts, attendees: [], busyStatus: 'free' }
                                      : { team: facts, busyStatus: 'busy' },
                                  )
                                }}
                              >
                                <option value="meeting">Meeting</option>
                                <option value="date">Important date</option>
                              </select>
                            </FieldLabel>
                          )}
                          <FieldLabel>
                            All-day event
                            <input
                              type="checkbox"
                              checked={selectedEvent.allDay}
                              onChange={event =>
                                updateSelectedEvent(
                                  allDayEventPatch(
                                    selectedEvent,
                                    event.target.checked,
                                    displayTimeZone,
                                  ),
                                )
                              }
                              disabled={selectedEventReadOnly}
                            />
                          </FieldLabel>
                          {selectedEvent.allDay ? (() => {
                            const allDayZone = isValidTimeZone(selectedEvent.timeZone)
                              ? selectedEvent.timeZone
                              : displayTimeZone
                            return (
                            <>
                              <FieldLabel>
                                Start date
                                <input
                                  type="date"
                                  value={dateKeyInTimeZone(
                                    selectedEvent.startsAt,
                                    allDayZone,
                                  )}
                                  disabled={selectedEventReadOnly}
                                  onChange={event => {
                                    const nextStartDate = event.target.value
                                    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextStartDate)) {
                                      setSelectedRangeError('Choose a valid start date.')
                                      return
                                    }
                                    const currentStart = dateKeyInTimeZone(
                                      selectedEvent.startsAt,
                                      allDayZone,
                                    )
                                    const currentEnd = allDayInclusiveEndDateKey(
                                      selectedEvent,
                                      allDayZone,
                                    )
                                    const spanDays = Math.max(
                                      0,
                                      Math.round(
                                        (Date.parse(`${currentEnd}T00:00:00Z`) -
                                          Date.parse(`${currentStart}T00:00:00Z`)) /
                                          86_400_000,
                                      ),
                                    )
                                    const nextEndDate = addDaysToDateKey(
                                      nextStartDate,
                                      spanDays,
                                    )
                                    setSelectedRangeError(null)
                                    updateSelectedEvent({
                                      ...allDayRangeFromInclusiveDates(
                                        nextStartDate,
                                        nextEndDate,
                                        allDayZone,
                                      ),
                                      allDay: true,
                                      timeZone: allDayZone,
                                    })
                                  }}
                                />
                              </FieldLabel>
                              <FieldLabel>
                                End date
                                <input
                                  type="date"
                                  value={allDayInclusiveEndDateKey(
                                    selectedEvent,
                                    allDayZone,
                                  )}
                                  disabled={selectedEventReadOnly}
                                  onChange={event => {
                                    const nextEndDate = event.target.value
                                    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextEndDate)) {
                                      setSelectedRangeError('Choose a valid end date.')
                                      return
                                    }
                                    const startDate = dateKeyInTimeZone(
                                      selectedEvent.startsAt,
                                      allDayZone,
                                    )
                                    if (nextEndDate < startDate) {
                                      setSelectedRangeError(
                                        'End date must be on or after start date.',
                                      )
                                      return
                                    }
                                    setSelectedRangeError(null)
                                    updateSelectedEvent({
                                      ...allDayRangeFromInclusiveDates(
                                        startDate,
                                        nextEndDate,
                                        allDayZone,
                                      ),
                                      allDay: true,
                                      timeZone: allDayZone,
                                    })
                                  }}
                                />
                              </FieldLabel>
                            </>
                            )
                          })() : (
                            <>
                              <FieldLabel>
                                Starts
                                <input
                                  type="datetime-local"
                                  value={toDateTimeLocalValue(
                                    selectedEvent.startsAt,
                                    displayTimeZone,
                                  )}
                                  disabled={selectedEventReadOnly}
                                  onChange={event => {
                                    const startsAt = dateTimeLocalToIso(
                                      event.target.value,
                                      displayTimeZone,
                                    )
                                    if (!startsAt) {
                                      setSelectedRangeError(
                                        'Choose a valid start time.',
                                      )
                                      return
                                    }
                                    setSelectedRangeError(null)
                                    const durationMs = Math.max(
                                      MIN_EVENT_MINUTES * 60 * 1000,
                                      Date.parse(selectedEvent.endsAt) -
                                        Date.parse(selectedEvent.startsAt),
                                    )
                                    updateSelectedEvent({
                                      startsAt,
                                      endsAt: new Date(
                                        Date.parse(startsAt) + durationMs,
                                      ).toISOString(),
                                      timeZone: displayTimeZone,
                                    })
                                  }}
                                />
                              </FieldLabel>
                              <FieldLabel>
                                Ends
                                <input
                                  type="datetime-local"
                                  value={toDateTimeLocalValue(
                                    selectedEvent.endsAt,
                                    displayTimeZone,
                                  )}
                                  disabled={selectedEventReadOnly}
                                  onChange={event => {
                                    const endsAt = dateTimeLocalToIso(
                                      event.target.value,
                                      displayTimeZone,
                                    )
                                    if (!endsAt) {
                                      setSelectedRangeError(
                                        'Choose a valid end time.',
                                      )
                                      return
                                    }
                                    if (
                                      Date.parse(endsAt) <=
                                      Date.parse(selectedEvent.startsAt)
                                    ) {
                                      setSelectedRangeError(
                                        'End time must be after start time.',
                                      )
                                      return
                                    }
                                    setSelectedRangeError(null)
                                    updateSelectedEvent({
                                      endsAt,
                                      timeZone: displayTimeZone,
                                    })
                                  }}
                                />
                              </FieldLabel>
                            </>
                          )}
                          {selectedRangeError && (
                            <DetailsFullWidth>
                              <InlineError>{selectedRangeError}</InlineError>
                            </DetailsFullWidth>
                          )}
                          {!isTeamEvent(selectedEvent) && (
                          <FieldLabel as="div">
                            Stage
                            {selectedEvent.lifecycle === 'draft' ? (
                              <StageRow>
                                Draft
                                {/* This is the moment listed attendees become real invitees: only a person's own press does it. */}
                                <Button
                                  size="sm"
                                  {...releaseButton('activateCalendarEvent')}
                                  disabled={selectedEventReadOnly}
                                  onClick={event => {
                                    if (!isPersonGesture(event)) return
                                    updateSelectedEvent({ lifecycle: 'active' })
                                  }}
                                >
                                  Make active
                                </Button>
                              </StageRow>
                            ) : (
                              <StageRow>
                                Active
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={selectedEventReadOnly}
                                  onClick={() => updateSelectedEvent({ lifecycle: 'draft' })}
                                >
                                  Back to draft
                                </Button>
                              </StageRow>
                            )}
                          </FieldLabel>
                          )}
                          {!isTeamEvent(selectedEvent) && (
                          <FieldLabel>
                            Status
                            <select
                              value={selectedEvent.status}
                              disabled={selectedEventReadOnly}
                              onChange={event => {
                                const status = event.target
                                  .value as EventStatus
                                updateSelectedEvent({
                                  status,
                                  busyStatus:
                                    status === 'cancelled'
                                      ? 'free'
                                      : status === 'tentative'
                                      ? 'tentative'
                                      : selectedEvent.busyStatus,
                                })
                              }}
                            >
                              <option value="confirmed">Confirmed</option>
                              <option value="tentative">Tentative</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </FieldLabel>
                          )}
                          {!isTeamEvent(selectedEvent) && (
                          <FieldLabel>
                            Repeat
                            <select
                              value={
                                selectedEvent.recurrenceRule?.frequency ??
                                'none'
                              }
                              disabled={selectedEventReadOnly}
                              onChange={event => {
                                const value = event.target.value
                                const recurrenceRule:
                                  | RecurrenceRule
                                  | undefined =
                                  value === 'daily' ||
                                  value === 'weekly' ||
                                  value === 'monthly'
                                    ? { frequency: value, interval: 1 }
                                    : undefined
                                // Recurrence describes the whole series, so
                                // this always edits the base event — a
                                // scoped "this event only" recurrence change
                                // has no meaning.
                                const baseEventId = recurrenceBaseEventId(selectedEvent.id)
                                if (eventEditing) {
                                  forceEditOnOpenRef.current = baseEventId
                                }
                                setStore(current => ({
                                  ...current,
                                  events: applyRecurringEventEdit(
                                    current.events,
                                    selectedEvent,
                                    { recurrenceRule },
                                    'all',
                                  ),
                                }))
                                setSelectedEventId(baseEventId)
                              }}
                            >
                              <option value="none">Does not repeat</option>
                              <option value="daily">Daily</option>
                              <option value="weekly">Weekly</option>
                              <option value="monthly">Monthly</option>
                            </select>
                            {selectedEvent.recurrenceRule && (
                              <span
                                style={{
                                  fontSize: 12,
                                  color: 'var(--platform-colors-text-secondary)',
                                }}
                              >
                                {describeRecurrenceRule(
                                  selectedEvent.recurrenceRule,
                                  { timeZone: displayTimeZone },
                                )}
                              </span>
                            )}
                          </FieldLabel>
                          )}
                          {!isTeamEvent(selectedEvent) && (
                          <FieldLabel>
                            Availability
                            <select
                              value={selectedEvent.busyStatus}
                              onChange={event =>
                                updateSelectedEvent({
                                  busyStatus: event.target
                                    .value as BusyStatus,
                                })
                              }
                              disabled={selectedEventReadOnly}
                            >
                              <option value="busy">Busy</option>
                              <option value="free">Free</option>
                              <option value="tentative">Tentative</option>
                            </select>
                          </FieldLabel>
                          )}
                          {!isTeamEvent(selectedEvent) && (
                          <FieldLabel>
                            Visibility
                            <select
                              value={selectedEvent.visibility}
                              onChange={event =>
                                updateSelectedEvent({
                                  visibility: event.target
                                    .value as CalendarEvent['visibility'],
                                })
                              }
                              disabled={selectedEventReadOnly}
                            >
                              <option value="default">Default</option>
                              <option value="private">Private</option>
                              <option value="public">Public</option>
                            </select>
                          </FieldLabel>
                          )}
                          <FieldLabel>
                            Location
                            <input
                              value={selectedEvent.location ?? ''}
                              onChange={event =>
                                updateSelectedEvent({
                                  location: event.target.value,
                                })
                              }
                              disabled={selectedEventReadOnly}
                            />
                          </FieldLabel>
                          {!isTeamEvent(selectedEvent) && (
                          <FieldLabel>
                            Conference link
                            <input
                              value={selectedEvent.conferenceLink ?? ''}
                              onChange={event =>
                                updateSelectedEvent({
                                  conferenceLink:
                                    event.target.value.trim() ||
                                    undefined,
                                })
                              }
                              disabled={selectedEventReadOnly}
                            />
                            {eventMeetingUrl(selectedEvent) && (
                              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                                <Button
                                  size="sm"
                                  variant="subtle"
                                  type="button"
                                  onClick={() => {
                                    const url = eventMeetingUrl(selectedEvent)
                                    if (url) void openExternalUrl(url)
                                  }}
                                >
                                  Join
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  type="button"
                                  onClick={() => {
                                    const url = eventMeetingUrl(selectedEvent)
                                    if (!url) return
                                    void navigator.clipboard
                                      ?.writeText(url)
                                      .then(() => {
                                        setCopiedJoinLink(true)
                                        window.setTimeout(
                                          () => setCopiedJoinLink(false),
                                          1500,
                                        )
                                      })
                                      .catch(() => undefined)
                                  }}
                                >
                                  {copiedJoinLink ? 'Copied' : 'Copy link'}
                                </Button>
                              </div>
                            )}
                          </FieldLabel>
                          )}
                          {isTeamEvent(selectedEvent) ? (
                            selectedEvent.team?.kind !== 'date' && team.meta ? (
                              <DetailsFullWidth>
                                <TeammatePicker
                                  people={team.meta.people}
                                  me={team.meta.me}
                                  attendees={selectedEvent.attendees}
                                  disabled={selectedEventReadOnly}
                                  onChange={attendees => updateSelectedEvent({ attendees })}
                                  {...(!selectedEvent.allDay ? { onFindTime: () => void findTeamTime(), findingTime } : {})}
                                />
                              </DetailsFullWidth>
                            ) : null
                          ) : (
                          <DetailsFullWidth>
                              <FieldLabel>
                                Attendees
                                <textarea
                                  key={`${selectedEvent.id}:attendees`}
                                  defaultValue={formatEventAttendeesText(
                                    selectedEvent.attendees,
                                  )}
                                  onBlur={event =>
                                    updateSelectedEventAttendees(
                                      event.target.value,
                                    )
                                  }
                                  disabled={selectedEventReadOnly}
                                />
                              </FieldLabel>
                            </DetailsFullWidth>
                          )}
                          {selectedEventRsvpAttendee && (parseGoogleEventLocalId(selectedEvent.id) || teamServerId(selectedEvent.id)) && selectedEvent.status !== 'cancelled' && (
                            <FieldLabel>
                              RSVP as{' '}
                              {selectedEventRsvpAttendee.name ||
                                selectedEventRsvpAttendee.email}
                              <select
                                value={
                                  selectedEventRsvpAttendee.response ??
                                  'needsAction'
                                }
                                disabled={selectedEventReadOnly}
                                onChange={event =>
                                  rsvpSelectedEvent(
                                    event.target
                                      .value as EventAttendee['response'],
                                    selectedEventRsvpAttendee.email,
                                  )
                                }
                              >
                                <option value="needsAction">
                                  No response yet
                                </option>
                                <option value="accepted">Accepted</option>
                                <option value="tentative">Tentative</option>
                                <option value="declined">Declined</option>
                              </select>
                            </FieldLabel>
                          )}
                          <FieldLabel>
                            Reminder minutes before
                            <input
                              key={`${selectedEvent.id}:reminders`}
                              defaultValue={formatEventReminderMinutes(
                                selectedEvent.reminders,
                              )}
                              onBlur={event =>
                                updateSelectedEvent({
                                  reminders: parseEventReminderMinutes(
                                    event.target.value,
                                  ),
                                })
                              }
                              disabled={selectedEventReadOnly}
                            />
                          </FieldLabel>
                          <DetailsFullWidth>
                            <FieldLabel>
                              Description
                              <textarea
                                value={selectedEvent.description}
                                onChange={event =>
                                  updateSelectedEvent({
                                    description: event.target.value,
                                  })
                                }
                                disabled={selectedEventReadOnly}
                              />
                            </FieldLabel>
                          </DetailsFullWidth>
                        </DetailsFormGrid>
                      </div>
                      <DetailsSummaryPanel>
                        <Kicker>Summary</Kicker>
                        <DetailsBadgeRow>
                          <Badge tone="accent">{selectedCalendar.name}</Badge>
                          {selectedCalendar.readOnly && (
                            <Badge tone="neutral">read-only</Badge>
                          )}
                          <Badge tone="neutral">{selectedEvent.status}</Badge>
                          <Badge tone="neutral">
                            {selectedEvent.busyStatus}
                          </Badge>
                          {selectedEvent.syncState === 'failed' ||
                          selectedEvent.syncState === 'conflict' ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '2px 8px',
                                borderRadius: 'var(--platform-radius-sm)',
                                fontSize: 11,
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                letterSpacing: '0.04em',
                                color: 'var(--platform-colors-danger-text)',
                                background:
                                  'var(--platform-colors-danger-surface, rgb(from var(--platform-colors-danger-text) r g b / 12%))',
                              }}
                            >
                              {selectedEvent.syncState}
                            </span>
                          ) : (
                            <Badge tone="neutral">
                              {selectedEvent.syncState}
                            </Badge>
                          )}
                        </DetailsBadgeRow>
                        <DetailsMetaList>
                          <div>
                            {formatEventWhen(selectedEvent, displayTimeZone)}
                          </div>
                          {selectedEvent.recurrenceRule && (
                            <div>
                              {describeRecurrenceRule(
                                selectedEvent.recurrenceRule,
                                { timeZone: displayTimeZone },
                              )}
                            </div>
                          )}
                          {selectedEventOutsideAvailability && (
                            <div>Outside available hours.</div>
                          )}
                          {selectedEvent.attachments.length > 0 && (
                            <div>
                              Attachments:{' '}
                              {selectedEvent.attachments
                                .map(attachment => attachment.name)
                                .join(', ')}
                            </div>
                          )}
                          {selectedEvent.linkedItems.length > 0 && (
                            <div>
                              Links:{' '}
                              {selectedEvent.linkedItems
                                .map(item => item.label)
                                .join(', ')}
                            </div>
                          )}
                          {selectedEvent.sourceMessageId && (
                            <div>
                              Source email: {selectedEvent.sourceThreadId} /{' '}
                              {selectedEvent.sourceMessageId}
                            </div>
                          )}
                        </DetailsMetaList>
                        {(selectedEvent.syncState === 'failed' ||
                          selectedEvent.syncState === 'conflict') && (
                          <div>
                            <Kicker>Sync recovery</Kicker>
                            <p
                              style={{
                                color: 'var(--platform-colors-text-secondary)',
                              }}
                            >
                              This event has not cleanly synced. Retry queues
                              your local version again; mark resolved clears the
                              local warning.
                            </p>
                            <div
                              style={{
                                display: 'flex',
                                gap: 8,
                                flexWrap: 'wrap',
                              }}
                            >
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={retrySelectedEventSync}
                              >
                                Retry sync
                              </Button>
                              <Button
                                size="sm"
                                variant="subtle"
                                onClick={resolveSelectedEventSync}
                              >
                                Mark resolved
                              </Button>
                            </div>
                          </div>
                        )}
                      </DetailsSummaryPanel>
                    </DetailsEventGrid>
                    ) : (
                      <>
                        <EventReadBody
                          event={selectedEvent}
                          calendar={selectedCalendar}
                          timeZone={displayTimeZone}
                          secondaryTimeZone={secondaryTimeZone}
                          outsideAvailability={selectedEventOutsideAvailability}
                          rsvpAttendee={selectedEventRsvpAttendee}
                          readOnly={selectedEventReadOnly}
                          readOnlyReason={readOnlyReasonForEvent(
                            selectedCalendar,
                            selectedEvent,
                          )}
                          onRsvp={rsvpSelectedEvent}
                          rsvpBusy={rsvpBusy}
                          onOpenMail={selectedEvent.sourceThreadId && selectedEvent.sourceAccountId !== 'ics-file' && !parseGoogleEventLocalId(selectedEvent.id) ? () => {
                            const resourceId = `invitation/${encodeURIComponent(selectedEvent.sourceThreadId!)}/${encodeURIComponent(selectedEvent.sourceMessageId ?? '')}`
                            void bridge.call(PLATFORM_BRIDGE_METHODS.WORKSPACE_OPEN_APP, [{ appSlug: 'mail', resourceId }])
                              .catch(() => setSelectedRangeError('Could not open Mail. Open the original invitation there to respond.'))
                          } : undefined}
                        />
                        {selectedRangeError && (
                          <InlineError style={{ marginTop: 10 }}>
                            {selectedRangeError}
                          </InlineError>
                        )}
                      </>
                    )}
                    <EventTimeZoneStrip
                      event={selectedEvent}
                      displayTimeZone={displayTimeZone}
                      pinnedTimeZones={pinnedTimeZones}
                      savedContacts={store.settings.savedContacts ?? []}
                      timeFormat={timeFormat}
                      conflictingEvents={visibleEvents.filter(
                        other =>
                          other.id !== selectedEvent.id &&
                          other.status !== 'cancelled' &&
                          other.busyStatus !== 'free' &&
                          !other.allDay &&
                          Date.parse(other.startsAt) < Date.parse(selectedEvent.endsAt) &&
                          Date.parse(other.endsAt) > Date.parse(selectedEvent.startsAt),
                      )}
                      canEdit={!selectedEventReadOnly}
                      onSetDurationMinutes={minutes => {
                        const startMs = Date.parse(selectedEvent.startsAt)
                        if (!Number.isFinite(startMs)) return
                        updateSelectedEvent({ endsAt: new Date(startMs + minutes * 60_000).toISOString() })
                      }}
                      onSendViaPureMail={() => void sendEventViaPureMail(selectedEvent)}
                    />
                    <DetailsActionRow>
                      {!mobile && !selectedEventReadOnly && (
                        <Button
                          size="sm"
                          variant={eventEditing ? 'subtle' : 'primary'}
                          style={{ marginRight: 'auto' }}
                          onClick={() => setEventEditing(value => !value)}
                        >
                          {eventEditing ? 'Done' : 'Edit'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        onClick={undoLastEventChange}
                        disabled={eventUndoStack.length === 0}
                      >
                        Undo
                      </Button>
                      <Button
                        size="sm"
                        onClick={moveSelectedTomorrow}
                        disabled={selectedEventReadOnly}
                      >
                        Move +1 day
                      </Button>
                      <Button
                        size="sm"
                        onClick={duplicateSelectedEvent}
                        disabled={writableCalendars.length === 0}
                      >
                        Duplicate
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          void openMeetingForEvent(selectedEvent).catch(() =>
                            setSelectedRangeError(
                              'Could not open the meeting page in PureMeet.',
                            ),
                          )
                        }
                        title="Get ready, take notes and follow up in PureMeet"
                      >
                        Meeting page
                      </Button>
                      <Button size="sm" onClick={downloadSelectedEvent}>
                        Download .ics
                      </Button>
                      {mobile ? null : pendingEventDelete ? (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          {selectedEvent.recurrenceRule && (
                            <select
                              aria-label="Delete recurring scope"
                              value={recurrenceEditScope}
                              onChange={event =>
                                setRecurrenceEditScope(
                                  event.target.value as RecurrenceEditScope,
                                )
                              }
                            >
                              <option value="this">This event</option>
                              <option value="following">This &amp; following</option>
                              <option value="all">All events</option>
                            </select>
                          )}
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={deleteSelectedEvent}
                            disabled={selectedEventReadOnly}
                          >
                            Confirm delete
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setPendingEventDelete(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => setPendingEventDelete(true)}
                          disabled={selectedEventReadOnly}
                        >
                          Delete
                        </Button>
                      )}
                    </DetailsActionRow>
                  </>
                ) : (
                  <EmptyState
                    tone="neutral"
                    title="No event selected"
                    message="Select an event, task block, or empty slot."
                  />
                )}
              </DetailsPanel>
              <DetailsPanel style={mobile ? { display: 'none' } : { marginTop: 18 }}>
                <Kicker>Tasks</Kicker>
                {scheduledTasks.map(task => (
                  <CalendarRow
                    key={task.id}
                    onClick={() => openTaskDetail(task)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div>
                      <strong>{task.title}</strong>
                      <div
                        style={{
                          color: 'var(--platform-colors-text-secondary)',
                        }}
                      >
                        {task.sourceLabel}
                      </div>
                    </div>
                  </CalendarRow>
                ))}
              </DetailsPanel>
            </DetailsOverlayBody>
            {mobile && (
              <MobileSheetActions aria-label="Event actions">
                {selectedEvent && !pendingInvite && !pendingDraft && !selectedTask ? (
                  pendingEventDelete ? (
                    <>
                      {selectedEvent.recurrenceRule && (
                        <select
                          aria-label="Delete recurring scope"
                          value={recurrenceEditScope}
                          onChange={event =>
                            setRecurrenceEditScope(event.target.value as RecurrenceEditScope)
                          }
                        >
                          <option value="this">This event</option>
                          <option value="following">This &amp; following</option>
                          <option value="all">All events</option>
                        </select>
                      )}
                      <MobileSheetButton
                        type="button"
                        $tone="danger"
                        onClick={deleteSelectedEvent}
                        disabled={selectedEventReadOnly}
                      >
                        Confirm delete
                      </MobileSheetButton>
                      <MobileSheetButton type="button" onClick={() => setPendingEventDelete(false)}>
                        Cancel
                      </MobileSheetButton>
                    </>
                  ) : (
                    <>
                      {!selectedEventReadOnly && (
                        <MobileSheetButton
                          type="button"
                          $tone={eventEditing ? undefined : 'primary'}
                          onClick={() => setEventEditing(value => !value)}
                        >
                          {eventEditing ? 'Done' : 'Edit'}
                        </MobileSheetButton>
                      )}
                      <MobileSheetButton
                        type="button"
                        $tone="danger"
                        onClick={() => setPendingEventDelete(true)}
                        disabled={selectedEventReadOnly}
                      >
                        Delete
                      </MobileSheetButton>
                      <MobileSheetButton
                        type="button"
                        onClick={() => {
                          void saveNow()
                          setDetailsOpen(false)
                        }}
                      >
                        Close
                      </MobileSheetButton>
                    </>
                  )
                ) : (
                  <MobileSheetButton
                    type="button"
                    onClick={() => {
                      void saveNow()
                      setDetailsOpen(false)
                    }}
                  >
                    Close
                  </MobileSheetButton>
                )}
              </MobileSheetActions>
            )}
          </DetailsOverlay>
        </DetailsOverlayBackdrop>
      )}
    </Root>
  )
}
