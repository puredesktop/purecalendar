// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calendarFixture } from '../test/calendarFixtures'
import { saveCalendarSettings, writeCalendarStoreFile } from '../bridge/platformBridge'
import type { CalendarStore } from '../types'
import { PureCalendarShell } from './PureCalendarShell'

vi.mock('@purescience/platform-ui/bridge/react/useAdjacentApp', () => ({ useAdjacentApp: () => null }))
vi.mock('@purescience/platform-ui/bridge/client', async importOriginal => ({
  ...(await importOriginal<object>()),
  bridge: { call: vi.fn(async () => null), on: vi.fn(() => () => undefined), subscribe: vi.fn(() => () => undefined) },
}))
vi.mock('../bridge/platformBridge', async importOriginal => ({
  ...(await importOriginal<object>()),
  fetchGoogleCredentialStatus: vi.fn(async () => null),
  saveCalendarSettings: vi.fn(async () => undefined),
  writeCalendarStoreFile: vi.fn(async () => undefined),
}))
vi.mock('@purescience/platform-bridge/components/settings/AppSettings', () => ({
  AppSettingsPages: () => null,
  useAppSettings: () => ({ isOpen: false, open: () => undefined, close: () => undefined }),
}))
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root
let host: HTMLDivElement

function store(extra: (base: CalendarStore['events'][number], today: Date) => CalendarStore['events'] = () => []): CalendarStore {
  const fixture = calendarFixture()
  const today = new Date()
  today.setHours(11, 0, 0, 0)
  return {
    ...fixture,
    settings: { ...fixture.settings, viewMode: 'month' },
    events: [
      ...extra(fixture.events[0]!, today),
      {
        ...fixture.events[0]!,
        id: 'today-event',
        title: 'Board call',
        startsAt: today.toISOString(),
        endsAt: new Date(today.getTime() + 3_600_000).toISOString(),
        location: 'Level 3',
        conferenceLink: 'https://meet.google.com/abc-defg-hij',
        recurrenceRule: undefined,
      },
    ],
  } as CalendarStore
}

const query = (selector: string) => host.querySelector<HTMLElement>(selector)
const buttonNamed = (scope: ParentNode, name: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent?.trim() === name)
const pressed = () =>
  query('[role="group"][aria-label="Switch calendar view"] button[aria-pressed="true"]')?.textContent
const savedViewModes = () =>
  [...vi.mocked(saveCalendarSettings).mock.calls, ...vi.mocked(writeCalendarStoreFile).mock.calls].flatMap(call =>
    Array.from(JSON.stringify(call).matchAll(/"viewMode":"(\w+)"/g), match => match[1]),
  )

async function render(search: string, initialStore: CalendarStore = store()) {
  window.history.replaceState(null, '', `/${search}`)
  await act(async () => root.render(<PureCalendarShell initialStore={initialStore} />))
}

const addDaysToKey = (key: string, count: number) => {
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10)
}
const agendaDayKeys = () =>
  [...host.querySelectorAll<HTMLElement>('[data-mobile-agenda] [data-day-key]')].map(day => day.dataset.dayKey)
const calendarsDrawer = () =>
  [...host.querySelectorAll<HTMLElement>('aside')].find(aside => aside.textContent?.includes('Calendars'))

beforeEach(() => {
  vi.clearAllMocks()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  window.history.replaceState(null, '', '/')
  delete document.documentElement.dataset.embed
})

describe('PureCalendarShell on a phone (?embed=mobile)', () => {
  it('keeps the desk layout without the parameter', async () => {
    await render('')
    expect(query('[data-mobile-layout]')).toBeNull()
    expect(query('[data-mobile-agenda]')).toBeNull()
    expect(document.documentElement.dataset.embed).toBeUndefined()
    expect(query('[role="group"][aria-label="Calendar view"] button[aria-pressed="true"]')?.textContent).toBe('Month')
  })

  it('marks the document and shows one compact bar over the agenda', async () => {
    await render('?embed=mobile')
    expect(document.documentElement.dataset.embed).toBe('mobile')
    const shell = query('[data-app="calendar"]')!
    expect(shell.dataset.embed).toBe('mobile')
    expect(shell.hasAttribute('data-mobile-layout')).toBe(true)
    // One bar: the desk header, toolbar and status band are out of the way.
    expect(host.querySelectorAll('header[aria-label="Calendar"]')).toHaveLength(1)
    expect(query('input[aria-label="Search calendar"]')!.closest('div[style*="display: none"]')).not.toBeNull()
    expect(query('[aria-label="New event"]')).not.toBeNull()
    expect(query('[data-mobile-agenda]')!.textContent).toContain('Board call')
    expect(query('[data-mobile-agenda] [data-badge="meeting"]')!.textContent).toContain('meet.google.com')
    expect(pressed()).toBe('Agenda')
  })

  it('accepts ?embed=1&mobile=1 too', async () => {
    await render('?embed=1&mobile=1')
    expect(document.documentElement.dataset.embed).toBe('mobile')
    expect(query('[data-mobile-agenda]')).not.toBeNull()
  })

  it('switches views in one tap without rewriting the desk view', async () => {
    await render('?embed=mobile')
    const week = buttonNamed(query('[role="group"][aria-label="Switch calendar view"]')!, 'Week')!
    await act(async () => week.click())
    expect(pressed()).toBe('Week')
    expect(query('[data-mobile-agenda]')).toBeNull()
    await act(async () => new Promise(resolve => setTimeout(resolve, 1000)))
    expect(savedViewModes().filter(mode => mode !== 'month')).toEqual([])
  })

  it('keeps calendar visibility reachable: a 44px Calendars button in the bar toggles the drawer', async () => {
    await render('?embed=mobile')
    const bar = query('header[aria-label="Calendar"]')!
    const button = bar.querySelector<HTMLButtonElement>('button[aria-label="Calendars"]')!
    expect(button).not.toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(calendarsDrawer()).toBeUndefined()
    await act(async () => button.click())
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(calendarsDrawer()).toBeDefined()
    await act(async () => button.click())
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(calendarsDrawer()).toBeUndefined()
  })

  it('steps the agenda ±7 display-zone days with Previous / Next', async () => {
    await render('?embed=mobile')
    const bar = query('header[aria-label="Calendar"]')!
    const [first] = agendaDayKeys()
    expect(agendaDayKeys()).toHaveLength(7)
    expect(agendaDayKeys()).toEqual(Array.from({ length: 7 }, (_, index) => addDaysToKey(first!, index)))
    await act(async () => bar.querySelector<HTMLButtonElement>('button[aria-label="Next"]')!.click())
    expect(agendaDayKeys()[0]).toBe(addDaysToKey(first!, 7))
    await act(async () => bar.querySelector<HTMLButtonElement>('button[aria-label="Next"]')!.click())
    expect(agendaDayKeys()[0]).toBe(addDaysToKey(first!, 14))
    await act(async () => bar.querySelector<HTMLButtonElement>('button[aria-label="Previous"]')!.click())
    await act(async () => bar.querySelector<HTMLButtonElement>('button[aria-label="Previous"]')!.click())
    await act(async () => bar.querySelector<HTMLButtonElement>('button[aria-label="Previous"]')!.click())
    expect(agendaDayKeys()[0]).toBe(addDaysToKey(first!, -7))
    expect(agendaDayKeys()).toEqual(Array.from({ length: 7 }, (_, index) => addDaysToKey(first!, index - 7)))
  })

  it('scrolls the agenda back to the top on Today even when the first day is already today', async () => {
    await render('?embed=mobile')
    const viewport = query('[data-mobile-agenda]')!.parentElement!
    let scrollTop = 0
    Object.defineProperty(viewport, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value
      },
    })
    const firstBefore = agendaDayKeys()[0]
    viewport.scrollTop = 480
    await act(async () => buttonNamed(query('header[aria-label="Calendar"]')!, 'Today')!.click())
    expect(agendaDayKeys()[0]).toBe(firstBefore)
    expect(viewport.scrollTop).toBe(0)
  })

  it('lifts the Month "+N more" list out of the clipped cell as a fixed bottom sheet', async () => {
    const busy = store((base, today) =>
      Array.from({ length: 5 }, (_, index) => ({
        ...base,
        id: `busy-${index}`,
        title: `Busy ${index}`,
        startsAt: new Date(today.getTime() - (index + 1) * 1_800_000).toISOString(),
        endsAt: new Date(today.getTime() - index * 1_800_000).toISOString(),
        recurrenceRule: undefined,
      })),
    )
    await render('?embed=mobile', busy)
    await act(async () => buttonNamed(query('[role="group"][aria-label="Switch calendar view"]')!, 'Month')!.click())
    const more = [...host.querySelectorAll<HTMLButtonElement>('button')].find(button =>
      /^\+\d+ more$/.test(button.textContent?.trim() ?? ''),
    )!
    expect(more).toBeDefined()
    await act(async () => more.click())
    const sheet = query('[data-mobile-overflow-sheet]')!
    expect(sheet).not.toBeNull()
    expect(sheet.getAttribute('role')).toBe('dialog')
    expect(sheet.style.position).toBe('fixed')
    expect(sheet.style.left).toBe('12px')
    expect(sheet.style.right).toBe('12px')
    expect(sheet.style.bottom).toBe('68px')
    expect(sheet.style.zIndex).toBe('60')
    expect(sheet.style.overflowY).toBe('auto')
    for (let index = 0; index < 5; index += 1) expect(sheet.textContent).toContain(`Busy ${index}`)
    expect(sheet.textContent).toContain('Board call')
  })

  it('opens a tapped event in the inspector sheet with Edit, Delete and Close', async () => {
    await render('?embed=mobile')
    const card = query('[data-mobile-agenda] button')!
    await act(async () => card.click())
    const sheet = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Event inspector"]')!
    expect(sheet).not.toBeNull()
    expect(sheet.hasAttribute('data-mobile-sheet')).toBe(true)
    expect(sheet.textContent).toContain('Level 3')
    expect(sheet.textContent).toContain('meet.google.com')
    const actions = sheet.querySelector<HTMLElement>('[aria-label="Event actions"]')!
    expect(buttonNamed(actions, 'Edit')).toBeDefined()
    expect(buttonNamed(actions, 'Delete')).toBeDefined()
    await act(async () => buttonNamed(actions, 'Close')!.click())
    expect(document.querySelector('[role="dialog"][aria-label="Event inspector"]')).toBeNull()
  })
})
