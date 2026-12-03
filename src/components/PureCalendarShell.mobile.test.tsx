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

function store(): CalendarStore {
  const fixture = calendarFixture()
  const today = new Date()
  today.setHours(11, 0, 0, 0)
  return {
    ...fixture,
    settings: { ...fixture.settings, viewMode: 'month' },
    events: [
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

async function render(search: string) {
  window.history.replaceState(null, '', `/${search}`)
  await act(async () => root.render(<PureCalendarShell initialStore={store()} />))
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
