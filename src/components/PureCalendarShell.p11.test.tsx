// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calendarFixture } from '../test/calendarFixtures'
import {
  dateKeyInTimeZone,
  instantFromZonedWallTime,
  systemTimeZone,
} from '../lib/calendarModel'
import type { CalendarStore } from '../types'
import { PureCalendarShell } from './PureCalendarShell'

vi.mock('@purescience/platform-ui/bridge/react/useAdjacentApp', () => ({
  useAdjacentApp: () => null,
}))
vi.mock('@purescience/platform-ui/bridge/client', async importOriginal => ({
  ...(await importOriginal<object>()),
  bridge: {
    call: vi.fn(async () => null),
    on: vi.fn(() => () => undefined),
    subscribe: vi.fn(() => () => undefined),
  },
}))
vi.mock('../bridge/platformBridge', async importOriginal => ({
  ...(await importOriginal<object>()),
  fetchGoogleCredentialStatus: vi.fn(async () => null),
  saveCalendarSettings: vi.fn(async () => undefined),
  writeCalendarStoreFile: vi.fn(async () => undefined),
}))
vi.mock('@purescience/platform-bridge/components/settings/AppSettings', () => ({
  AppSettingsPages: () => null,
  useAppSettings: () => ({
    isOpen: false,
    open: () => undefined,
    close: () => undefined,
  }),
}))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root
let host: HTMLDivElement

function makeStore(): CalendarStore {
  const fixture = calendarFixture()
  const tz = systemTimeZone()
  const todayKey = dateKeyInTimeZone(new Date(), tz)
  return {
    ...fixture,
    settings: { ...fixture.settings, viewMode: 'week' },
    events: [
      {
        ...fixture.events[0]!,
        id: 'evt_morning_sync',
        title: 'Morning Sync',
        startsAt: instantFromZonedWallTime(todayKey, 9, 0, tz),
        endsAt: instantFromZonedWallTime(todayKey, 9, 45, tz),
        timeZone: tz,
        recurrenceRule: undefined,
      },
    ],
  }
}

function setInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

beforeEach(() => {
  vi.clearAllMocks()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

describe('Phase 11 First Cut UI — Proposal-First Auto-Timeblocking & NLP Quick Add', () => {
  it('opens Auto-Timeblock panel with proposed draft blocks without silently mutating events, and supports Accept All & Undo', async () => {
    await act(async () => {
      root.render(<PureCalendarShell initialStore={makeStore()} />)
    })

    const countRenderedEvents = () =>
      host.querySelectorAll('[data-agent-ref*="eventId:"]').length
    const initialCalendarEvents = countRenderedEvents()
    expect(initialCalendarEvents).toBeGreaterThan(0)

    const trigger = host.querySelector<HTMLButtonElement>(
      '[data-auto-timeblock-trigger]',
    )!
    expect(trigger).not.toBeNull()

    await act(async () => trigger.click())

    const panel = host.querySelector<HTMLElement>('[data-auto-timeblock-panel]')!
    expect(panel).not.toBeNull()
    expect(panel.textContent).toContain('Proposal-first guarantee')

    // Proposals exist visually (both in panel & as ghost blocks on grid),
    // but ZERO active calendar events were silently committed!
    const proposalCards = panel.querySelectorAll('[data-proposal-id]')
    expect(proposalCards.length).toBeGreaterThan(0)
    expect(countRenderedEvents()).toBe(initialCalendarEvents)

    // Accept All commits them and enables Undo
    const acceptAllBtn = panel.querySelector<HTMLButtonElement>(
      '[data-auto-timeblock-accept-all]',
    )!
    expect(acceptAllBtn).not.toBeNull()
    await act(async () => acceptAllBtn.click())

    expect(countRenderedEvents()).toBeGreaterThan(initialCalendarEvents)

    const undoBtn = panel.querySelector<HTMLButtonElement>(
      '[data-auto-timeblock-undo]',
    )!
    expect(undoBtn).not.toBeNull()
    await act(async () => undoBtn.click())

    // Undo cleanly reverts to exact initial count
    expect(countRenderedEvents()).toBe(initialCalendarEvents)
  }, 15_000)

  it('focuses NLP Quick Add via Q shortcut, renders live parsed chips + conflict indicator, and stages draft or adds event', async () => {
    await act(async () => {
      root.render(<PureCalendarShell initialStore={makeStore()} />)
    })

    const input = host.querySelector<HTMLInputElement>(
      'input[aria-label="Quick add event"]',
    )!
    expect(input).not.toBeNull()

    // Press Q shortcut to focus Quick Add
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', bubbles: true }))
    })
    expect(document.activeElement).toBe(input)

    // Type natural language phrase
    await act(async () => {
      input.focus()
      setInputValue(input, 'Design review Thu 2pm-3pm with Alex @Studio')
    })

    const preview = host.querySelector<HTMLElement>('[data-nlp-preview]')!
    expect(preview).not.toBeNull()
    expect(preview.textContent).toContain('Design review')
    expect(preview.querySelector('[data-nlp-chip="date"]')).not.toBeNull()
    expect(preview.querySelector('[data-nlp-chip="time"]')?.textContent).toContain('60m')
    expect(preview.querySelector('[data-nlp-chip="attendee"]')?.textContent).toContain('Alex')
    expect(preview.querySelector('[data-nlp-chip="location"]')?.textContent).toContain('@Studio')
    expect(preview.querySelector('[data-nlp-conflict]')?.getAttribute('data-nlp-conflict')).toBe('false')

    // Click Stage as Draft -> opens inspector with draft event
    const stageDraftBtn = preview.querySelector<HTMLButtonElement>(
      '[data-nlp-stage-draft]',
    )!
    await act(async () => stageDraftBtn.click())

    const details = host.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Calendar details"]',
    )!
    expect(details).not.toBeNull()
    expect(details.textContent).toContain('Design review')
    expect(details.textContent).toContain('draft')
  }, 15_000)

  it('detects conflicts live in NLP Quick Add and offers 1-click shift to next free slot', async () => {
    await act(async () => {
      root.render(<PureCalendarShell initialStore={makeStore()} />)
    })

    const input = host.querySelector<HTMLInputElement>(
      'input[aria-label="Quick add event"]',
    )!
    await act(async () => {
      input.focus()
      setInputValue(input, 'Deep Work today 9:15am for 45m @Home')
    })

    const preview = host.querySelector<HTMLElement>('[data-nlp-preview]')!
    expect(preview).not.toBeNull()
    expect(preview.querySelector('[data-nlp-chip="focus"]')).not.toBeNull()
    expect(preview.querySelector('[data-nlp-conflict]')?.getAttribute('data-nlp-conflict')).toBe('true')
    expect(preview.textContent).toContain('Morning Sync')

    const shiftBtn = preview.querySelector<HTMLButtonElement>('[data-nlp-shift-free]')!
    expect(shiftBtn).not.toBeNull()
    await act(async () => shiftBtn.click())

    expect(preview.querySelector('[data-nlp-conflict]')?.getAttribute('data-nlp-conflict')).toBe('false')
  }, 15_000)
})
