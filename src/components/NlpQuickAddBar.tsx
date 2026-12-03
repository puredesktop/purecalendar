import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { styled } from 'styled-components'
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { CalendarEvent, CalendarStore } from '../types'
import { Button } from '../ui/Button'
import {
  formatDayInTimeZone,
  formatTimeInTimeZone,
} from '../lib/calendarModel'
import {
  detectNlpEventConflicts,
  findNextConflictFreeSlotForParsed,
  parseNlpEvent,
  type ParsedNlpEvent,
} from '../lib/nlpEventParser'

/* PureSans for every control and label, PureSerif only for the parsed title. */
const UI_FONT = 'var(--pure-font-ui, var(--platform-typography-font-family))'
const SERIF_FONT =
  'var(--pure-font-serif, var(--platform-typography-font-family-content, Georgia, serif))'

const Wrapper = styled.div`
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
  font-family: ${UI_FONT};

  @media (max-width: 768px) {
    flex: 1 1 100%;
    width: 100%;
  }
`

const QuickInput = styled.input`
  box-sizing: border-box;
  width: min(300px, 32vw);
  min-width: 170px;
  height: 28px;
  padding: 0 28px 0 9px;
  border: 1px solid var(--n-line, var(--platform-colors-border));
  border-radius: 0;
  background: var(--n-sheet, var(--platform-colors-surface));
  color: var(--n-ink, var(--platform-colors-text));
  font-family: ${UI_FONT};
  font-size: 12.5px;
  text-overflow: ellipsis;

  &::placeholder {
    color: var(--n-faint, var(--platform-colors-text-tertiary));
    opacity: 1;
  }

  &:hover {
    border-color: var(--n-strong, var(--platform-colors-border));
  }

  &:focus {
    border-color: var(--p-text, var(--platform-colors-accent));
    outline: 1px solid var(--p-text, var(--platform-colors-accent));
    outline-offset: -2px;
  }

  @media (max-width: 768px) {
    width: 100%;
    min-width: 0;
  }
`

const ShortcutHint = styled.span`
  position: absolute;
  right: 7px;
  top: 50%;
  transform: translateY(-50%);
  min-width: 10px;
  padding: 0 4px;
  border: 1px solid var(--n-line, var(--platform-colors-border));
  border-radius: 0;
  background: var(--n-panel, var(--platform-colors-surface-subtle));
  color: var(--n-soft, var(--platform-colors-text-secondary));
  font-family: ${UI_FONT};
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  text-align: center;
  pointer-events: none;
`

const ClearBtn = styled.button`
  position: absolute;
  right: 5px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--n-faint, var(--platform-colors-text-tertiary));
  cursor: pointer;

  &:hover {
    background: var(--n-hover, var(--platform-colors-surface-hover));
    color: var(--n-ink, var(--platform-colors-text));
  }

  &:focus-visible {
    outline: 2px solid var(--p-text, var(--platform-colors-accent));
    outline-offset: 0;
  }
`

/*
 * The bar sits at the right of the header on desktop, so the card hangs from
 * the right edge and can never run past the viewport. At ≤768px the bar takes
 * the full row and the card spans exactly that row (phones ≤640px hide it).
 */
const PreviewCard = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 48;
  box-sizing: border-box;
  display: grid;
  gap: 9px;
  width: min(440px, calc(100vw - 24px));
  min-width: 0;
  padding: 12px 12px 10px;
  border: 1px solid var(--n-line, var(--platform-colors-border));
  border-top: 2px solid var(--p-text, var(--platform-colors-accent));
  border-radius: 0;
  background: var(--n-sheet, var(--platform-colors-surface));
  color: var(--n-ink, var(--platform-colors-text));
  font-family: ${UI_FONT};
  box-shadow: 0 12px 30px rgb(0 0 0 / 0.16);
  overflow-wrap: anywhere;

  @media (max-width: 768px) {
    left: 0;
    right: 0;
    width: auto;
  }
`

const PreviewHeader = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
`

const ParsedTitle = styled.div`
  min-width: 0;
  font-family: ${SERIF_FONT};
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-ink, var(--platform-colors-text));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

const ConfidenceBadge = styled.span<{ $level: ParsedNlpEvent['confidence'] }>`
  flex: none;
  padding: 1px 6px;
  border-radius: 0;
  font-size: 10px;
  font-weight: 700;
  line-height: 16px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: ${({ $level }) =>
    $level === 'high'
      ? 'var(--p-done-tint, var(--n-selected, #e6e8eb))'
      : $level === 'medium'
        ? 'var(--p-needs-you-tint, var(--b-amber, #d97706))'
        : 'var(--n-panel, #f6f7f8)'};
  color: ${({ $level }) =>
    $level === 'high'
      ? 'var(--p-done-on-tint, var(--n-ink, #14171a))'
      : $level === 'medium'
        ? 'var(--p-needs-you-on-tint, var(--b-on-amber, #22190a))'
        : 'var(--n-soft, #474c54)'};
  box-shadow: ${({ $level }) =>
    $level === 'low'
      ? 'inset 0 0 0 1px var(--n-line, var(--platform-colors-border))'
      : 'none'};
`

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-width: 0;
`

const Chip = styled.span<{ $accent?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  min-width: 0;
  padding: 2px 7px;
  border: 1px solid
    ${({ $accent }) =>
      $accent
        ? 'var(--p-text, var(--platform-colors-accent))'
        : 'var(--n-line, var(--platform-colors-border))'};
  border-radius: 0;
  background: ${({ $accent }) =>
    $accent
      ? 'color-mix(in srgb, var(--p-text, var(--platform-colors-accent)) 10%, var(--n-sheet, var(--platform-colors-surface)))'
      : 'var(--n-panel, var(--platform-colors-surface-subtle))'};
  color: ${({ $accent }) =>
    $accent
      ? 'var(--p-deep, var(--n-ink, var(--platform-colors-text)))'
      : 'var(--n-ink, var(--platform-colors-text))'};
  font-size: 11.5px;
  font-weight: 600;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  svg {
    flex: none;
    color: ${({ $accent }) =>
      $accent
        ? 'var(--p-text, var(--platform-colors-accent))'
        : 'var(--n-soft, var(--platform-colors-text-secondary))'};
  }
`

/*
 * Both states keep the same box (3px straight edge, same min-height) so the
 * card never jumps when a conflict appears, clears, or the slot is moved.
 */
const ConflictRow = styled.div<{ $conflict: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
  min-height: 34px;
  box-sizing: border-box;
  padding: 5px 8px 5px 9px;
  border: 1px solid
    ${({ $conflict }) =>
      $conflict
        ? 'var(--p-needs-you-line, var(--b-amber, var(--platform-colors-warning)))'
        : 'var(--n-fence, var(--platform-colors-divider))'};
  border-left: 3px solid
    ${({ $conflict }) =>
      $conflict
        ? 'var(--p-needs-you-mark, var(--b-amber, var(--platform-colors-warning)))'
        : 'var(--p-done-mark, var(--platform-colors-success))'};
  border-radius: 0;
  background: ${({ $conflict }) =>
    $conflict
      ? 'color-mix(in srgb, var(--p-needs-you-mark, var(--platform-colors-warning)) 9%, var(--n-sheet, var(--platform-colors-surface)))'
      : 'var(--n-panel, var(--platform-colors-surface-subtle))'};
  font-size: 11.5px;
  color: ${({ $conflict }) =>
    $conflict
      ? 'var(--n-ink, var(--platform-colors-text))'
      : 'var(--p-done-text, var(--platform-colors-success-text))'};

  svg {
    flex: none;
    color: ${({ $conflict }) =>
      $conflict
        ? 'var(--p-needs-you-text, var(--platform-colors-warning-text))'
        : 'var(--p-done-text, var(--platform-colors-success-text))'};
  }
`

const ConflictText = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 1 1 180px;
  min-width: 0;
  font-weight: 600;
  line-height: 1.35;
`

const ConflictWhen = styled.span`
  color: var(--n-soft, var(--platform-colors-text-secondary));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
`

const ConflictHint = styled.span`
  flex: 1 1 100%;
  color: var(--n-soft, var(--platform-colors-text-secondary));
  font-weight: 500;
`

const WarningList = styled.div`
  display: grid;
  gap: 3px;
  font-size: 11px;
  line-height: 1.35;
  color: var(--n-soft, var(--platform-colors-text-secondary));
`

const ActionRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--n-fence, var(--platform-colors-divider));
`

const ActionButtons = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-left: auto;
`

const KeyHint = styled.span`
  font-size: 11px;
  color: var(--n-faint, var(--platform-colors-text-tertiary));
`

export interface NlpQuickAddBarProps {
  value: string
  onChange: (value: string) => void
  store: CalendarStore
  timeZone: string
  inputRef?: React.RefObject<HTMLInputElement | null>
  inputStyle?: CSSProperties
  hidePreview?: boolean
  onParsedChange?: (parsed: ParsedNlpEvent | null) => void
  onAddEvent: (parsed: ParsedNlpEvent, lifecycle: 'active' | 'draft') => void
}

export function NlpQuickAddBar({
  value,
  onChange,
  store,
  timeZone,
  inputRef,
  inputStyle,
  hidePreview = false,
  onParsedChange,
  onAddEvent,
}: NlpQuickAddBarProps) {
  const [focused, setFocused] = useState(false)
  const [slotOverride, setSlotOverride] = useState<{
    forInput: string
    date: string
    startTime: string
    endTime: string
    startsAt: string
    endsAt: string
  } | null>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)

  const baseParsed = useMemo(
    () => (value.trim() ? parseNlpEvent(value, { timeZone }) : null),
    [value, timeZone],
  )

  const parsed = useMemo<ParsedNlpEvent | null>(() => {
    if (!baseParsed) return null
    if (slotOverride && slotOverride.forInput === value) {
      return {
        ...baseParsed,
        date: slotOverride.date,
        startTime: slotOverride.startTime,
        endTime: slotOverride.endTime,
        startsAt: slotOverride.startsAt,
        endsAt: slotOverride.endsAt,
      }
    }
    return baseParsed
  }, [baseParsed, slotOverride, value])

  const prevParsedRef = useRef<ParsedNlpEvent | null>(null)
  useEffect(() => {
    if (prevParsedRef.current === parsed) return
    prevParsedRef.current = parsed
    onParsedChange?.(parsed)
  }, [parsed, onParsedChange])

  useEffect(() => {
    if (!focused) return
    const handleOutside = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        event.target instanceof Node &&
        !wrapperRef.current.contains(event.target)
      ) {
        setFocused(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [focused])

  const conflicts: CalendarEvent[] = useMemo(() => {
    if (!parsed) return []
    return detectNlpEventConflicts(parsed, store, timeZone)
  }, [parsed, store, timeZone])

  const nextFreeSlot = useMemo(() => {
    if (!parsed || conflicts.length === 0) return null
    return findNextConflictFreeSlotForParsed(parsed, store, timeZone)
  }, [parsed, conflicts.length, store, timeZone])

  const commit = (lifecycle: 'active' | 'draft') => {
    if (!parsed) return
    onAddEvent(parsed, lifecycle)
    setSlotOverride(null)
    setFocused(false)
  }

  const showPreview = !hidePreview && focused && parsed !== null
  const firstConflict = conflicts[0]

  return (
    <Wrapper ref={wrapperRef} data-nlp-quick-add>
      <QuickInput
        ref={inputRef}
        style={inputStyle}
        value={value}
        onFocus={() => setFocused(true)}
        onChange={event => {
          onChange(event.target.value)
          if (!focused) setFocused(true)
        }}
        onKeyDown={event => {
          if (event.key === 'Enter' && parsed) {
            event.preventDefault()
            // Never email guests on Enter: events with attendees default to private draft
            // so nobody is invited until the user explicitly chooses Make active.
            const hasGuests = parsed.attendees.length > 0
            commit(event.shiftKey || hasGuests ? 'draft' : 'active')
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            onChange('')
            setSlotOverride(null)
            setFocused(false)
            event.currentTarget.blur()
          }
        }}
        placeholder='Quick add: "Design review Thu 2pm-3pm with Alex"'
        aria-label="Quick add event"
        title="Type natural language (Q), press Enter to add (or stage as draft when guests are listed)"
      />
      {!inputStyle?.display && (
        value ? (
          <ClearBtn
            type="button"
            aria-label="Clear quick add"
            onClick={() => {
              onChange('')
              setSlotOverride(null)
              inputRef?.current?.focus()
            }}
          >
            <X size={12} />
          </ClearBtn>
        ) : (
          <ShortcutHint aria-hidden="true">Q</ShortcutHint>
        )
      )}

      {showPreview && parsed && (
        <PreviewCard
          role="region"
          aria-label="Quick add live preview"
          data-nlp-preview
        >
          <PreviewHeader>
            <ParsedTitle title={parsed.title}>{parsed.title}</ParsedTitle>
            <ConfidenceBadge $level={parsed.confidence}>
              {parsed.confidence} match
            </ConfidenceBadge>
          </PreviewHeader>

          <ChipRow>
            <Chip data-nlp-chip="date">
              <Calendar size={11} />
              {formatDayInTimeZone(parsed.startsAt, timeZone)}
            </Chip>
            <Chip data-nlp-chip="time">
              <Clock size={11} />
              {formatTimeInTimeZone(parsed.startsAt, timeZone)} –{' '}
              {formatTimeInTimeZone(parsed.endsAt, timeZone)} ·{' '}
              {parsed.durationMinutes}m
            </Chip>
            {parsed.isFocusBlock && (
              <Chip $accent data-nlp-chip="focus">
                <Sparkles size={11} /> Focus block
              </Chip>
            )}
            {parsed.attendees.map(att => (
              <Chip key={att.email ?? att.name} data-nlp-chip="attendee">
                <Users size={11} /> {att.name}
              </Chip>
            ))}
            {parsed.location && (
              <Chip data-nlp-chip="location">
                <MapPin size={11} /> @{parsed.location}
              </Chip>
            )}
          </ChipRow>

          <ConflictRow
            $conflict={conflicts.length > 0}
            data-nlp-conflict={conflicts.length > 0 ? 'true' : 'false'}
            role="status"
            aria-live="polite"
          >
            {firstConflict ? (
              <>
                <ConflictText>
                  <AlertTriangle size={13} aria-hidden="true" />
                  <span>
                    Conflicts with {firstConflict.title}
                    {conflicts.length > 1
                      ? ` (+${conflicts.length - 1} more)`
                      : ''}{' '}
                    <ConflictWhen>
                      {formatTimeInTimeZone(firstConflict.startsAt, timeZone)}–
                      {formatTimeInTimeZone(firstConflict.endsAt, timeZone)}
                    </ConflictWhen>
                  </span>
                </ConflictText>
                {nextFreeSlot ? (
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() =>
                      setSlotOverride({
                        forInput: value,
                        ...nextFreeSlot,
                      })
                    }
                    data-nlp-shift-free
                  >
                    <ArrowRight size={11} /> Move to{' '}
                    {formatTimeInTimeZone(nextFreeSlot.startsAt, timeZone)}
                  </Button>
                ) : (
                  <ConflictHint>
                    No free slot of this length nearby. Edit the time, or
                    stage it as a draft to decide later.
                  </ConflictHint>
                )}
              </>
            ) : (
              <ConflictText>
                <CheckCircle2 size={13} aria-hidden="true" /> No conflicts on
                your calendar
              </ConflictText>
            )}
          </ConflictRow>

          {parsed.warnings.length > 0 && (
            <WarningList>
              {parsed.warnings.map(warning => (
                <span key={warning}>Note: {warning}</span>
              ))}
            </WarningList>
          )}

          <ActionRow>
            <KeyHint>
              {parsed.attendees.length > 0
                ? 'Enter = Stage Draft (guests not emailed yet)'
                : 'Enter = Add · Shift+Enter = Draft'}
            </KeyHint>
            <ActionButtons>
              <Button
                size="sm"
                variant={parsed.attendees.length > 0 ? 'primary' : 'subtle'}
                onClick={() => commit('draft')}
                data-nlp-stage-draft
              >
                Stage as Draft
              </Button>
              <Button
                size="sm"
                variant={parsed.attendees.length > 0 ? 'subtle' : 'primary'}
                onClick={() => commit('active')}
                data-nlp-add-event
              >
                {parsed.attendees.length > 0 ? 'Add & Invite' : 'Add Event'}
              </Button>
            </ActionButtons>
          </ActionRow>
        </PreviewCard>
      )}
    </Wrapper>
  )
}
