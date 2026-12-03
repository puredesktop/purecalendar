// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  MOBILE_DEFAULT_VIEW,
  MOBILE_VIEWS,
  applyMobileEmbedAttribute,
  effectiveCalendarView,
  isMobileEmbedSearch,
  mobileEventBadge,
} from './mobileLayout'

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
