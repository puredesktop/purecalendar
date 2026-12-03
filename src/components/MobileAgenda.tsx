import { MapPin, Video } from 'lucide-react'
import { styled } from 'styled-components'
import { PlatformIcon } from '@purescience/platform-ui/components/chrome/PlatformIcon'
import { EventSurfaceTitle } from './EventSurfaceTitle'
import { eventRefs } from '../lib/agentRefs'
import { formatTimeInTimeZone, isDraftEvent } from '../lib/calendarModel'
import { compactAgendaItems, compactDayHeading, type CompactAgendaDay } from '../lib/compactAgenda'
import { mobileEventBadge } from '../lib/mobileLayout'
import type { CalendarEvent, CalendarTask } from '../types'

/** The phone agenda: days in order, each a sticky heading over full-width event cards. */
const Sheet = styled.div`
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  padding: 0 12px 24px;
  background: var(--calendar-page);
`

const Day = styled.section`
  min-width: 0;
`

const DayHead = styled.h2<{ $today: boolean }>`
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 -12px;
  padding: 12px 12px 6px;
  background: var(--calendar-page);
  color: ${({ $today }) => ($today ? 'var(--calendar-today-text)' : 'var(--calendar-ink)')};
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;

  span {
    color: var(--platform-colors-text-secondary);
    font-size: 13px;
    font-weight: 500;
  }
`

const Quiet = styled.p`
  margin: 0 0 4px;
  padding: 6px 0;
  color: var(--calendar-ink-faint);
  font-size: 13px;
`

const Card = styled.button`
  display: grid;
  grid-template-columns: 4px 64px minmax(0, 1fr);
  column-gap: 10px;
  align-items: stretch;
  box-sizing: border-box;
  width: 100%;
  min-height: 56px;
  margin: 0 0 8px;
  padding: 0 12px 0 0;
  overflow: hidden;
  border: 1px solid var(--calendar-grid-line);
  border-radius: 6px;
  background: var(--calendar-surface);
  color: var(--calendar-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  &:active {
    background: var(--calendar-surface-muted);
  }

  &:focus-visible {
    outline: 2px solid var(--platform-colors-focus);
    outline-offset: 1px;
  }
`

const ColorBar = styled.span<{ $color: string; $draft: boolean }>`
  align-self: stretch;
  background: ${({ $color, $draft }) =>
    $draft ? `repeating-linear-gradient(180deg, ${$color} 0 4px, transparent 4px 7px)` : $color};
`

const Time = styled.span`
  display: grid;
  align-content: center;
  gap: 1px;
  padding: 8px 0;
  color: var(--platform-colors-text-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;

  strong {
    color: var(--calendar-ink);
    font-size: 13px;
    font-weight: 600;
  }
`

const Body = styled.span`
  display: grid;
  align-content: center;
  gap: 3px;
  min-width: 0;
  padding: 8px 0;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.3;

  > :first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const BadgeLine = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  color: var(--platform-colors-text-secondary);
  font-size: 12px;
  font-weight: 500;

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

function cardTime(
  event: CalendarEvent,
  day: CompactAgendaDay,
  timeZone: string,
): { first: string; second: string | null } {
  const startedBefore = Date.parse(event.startsAt) < Date.parse(day.start)
  const endsAfter = Date.parse(event.endsAt) > Date.parse(day.end)
  if (event.allDay || (startedBefore && endsAfter)) return { first: 'All day', second: null }
  const end = formatTimeInTimeZone(event.endsAt, timeZone)
  if (startedBefore) return { first: 'Until', second: end }
  return { first: formatTimeInTimeZone(event.startsAt, timeZone), second: end }
}

export function MobileAgenda({
  days,
  events,
  tasks,
  timeZone,
  now,
  isLocal,
  eventColor,
  taskColor,
  onOpenEvent,
  onOpenTask,
}: {
  days: CompactAgendaDay[]
  events: CalendarEvent[]
  tasks: CalendarTask[]
  timeZone: string
  now: Date
  isLocal: (event: CalendarEvent) => boolean
  eventColor: (event: CalendarEvent) => string
  taskColor: string
  onOpenEvent: (event: CalendarEvent) => void
  onOpenTask: (task: CalendarTask) => void
}): React.ReactElement {
  return (
    <Sheet data-mobile-agenda>
      {days.map(day => {
        const heading = compactDayHeading(day, now, timeZone)
        const items = compactAgendaItems(day, events, tasks, timeZone)
        return (
          <Day key={day.key} aria-label={`${heading.title}, ${heading.date}`}>
            <DayHead $today={heading.today}>
              {heading.title}
              <span>{heading.date}</span>
            </DayHead>
            {items.length === 0 && <Quiet>Nothing scheduled</Quiet>}
            {items.map(item => {
              if (item.type === 'task') {
                return (
                  <Card key={item.id} type="button" onClick={() => onOpenTask(item.task)}>
                    <ColorBar $color={taskColor} $draft={false} />
                    <Time>
                      <strong>Task</strong>
                    </Time>
                    <Body>
                      <span>{item.task.title}</span>
                      <BadgeLine>
                        <span>{item.task.sourceLabel}</span>
                      </BadgeLine>
                    </Body>
                  </Card>
                )
              }
              const { event } = item
              const time = cardTime(event, day, timeZone)
              const badge = mobileEventBadge(event)
              const draft = isDraftEvent(event)
              return (
                <Card key={item.id} type="button" {...eventRefs(event)} onClick={() => onOpenEvent(event)}>
                  <ColorBar $color={eventColor(event)} $draft={draft} />
                  <Time>
                    <strong>{time.first}</strong>
                    {time.second && <span>{time.second}</span>}
                  </Time>
                  <Body>
                    <EventSurfaceTitle event={event} local={isLocal(event)} />
                    {(badge || draft) && (
                      <BadgeLine data-badge={badge?.kind ?? 'draft'}>
                        {badge && (
                          <PlatformIcon icon={badge.kind === 'meeting' ? Video : MapPin} size={12} strokeWidth={1.75} />
                        )}
                        <span>
                          {draft ? 'Draft' : ''}
                          {draft && badge ? ' · ' : ''}
                          {badge ? (badge.kind === 'meeting' ? `Video call · ${badge.label}` : badge.label) : ''}
                        </span>
                      </BadgeLine>
                    )}
                  </Body>
                </Card>
              )
            })}
          </Day>
        )
      })}
    </Sheet>
  )
}
