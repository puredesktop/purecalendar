import { useMemo, useState } from 'react'
import { styled } from 'styled-components'
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  Download,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { formatDayInTimeZone, formatTimeInTimeZone } from '../lib/calendarModel'
import {
  formatMinutesLabel,
  normalizeCrossAppProposals,
  type AcceptedTimeblockBatch,
  type AutoTimeblockConfig,
  type AutoTimeblockPlan,
  type CrossAppProposalItem,
  type PreferredWindow,
  type ProposedTimeblock,
  type TimeblockPriority,
  type TimeblockRequest,
  type UnschedulableQuickAction,
} from '../lib/autoTimeblock'

/* PureSans for controls and labels; PureSerif for the panel heading and card titles. */
const UI_FONT = 'var(--pure-font-ui, var(--platform-typography-font-family))'
const SERIF_FONT =
  'var(--pure-font-serif, var(--platform-typography-font-family-content, Georgia, serif))'

const ACCENT = 'var(--p-text, var(--platform-colors-accent))'
const SHEET = 'var(--n-sheet, var(--platform-colors-surface))'

const Panel = styled.aside`
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 64;
  box-sizing: border-box;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  width: min(460px, 100%);
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  border-left: 1px solid var(--n-line, var(--platform-colors-border));
  background: ${SHEET};
  color: var(--n-ink, var(--platform-colors-text));
  box-shadow: -8px 0 28px rgb(0 0 0 / 0.14);
  font-family: ${UI_FONT};

  /* Full-bleed sheet pinned to both edges: width auto (never 100vw, which
     counts the scrollbar) so there is no sideways scroll at 390px. */
  @media (max-width: 768px) {
    left: 0;
    width: auto;
    border-left: 0;
    box-shadow: none;
  }
`

const PanelHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 12px 16px;
  border-bottom: 1px solid var(--n-line, var(--platform-colors-border));
  background: var(--n-panel, var(--platform-colors-surface-subtle));

  @media (max-width: 768px) {
    padding: 10px 12px;
  }
`

const HeaderTitleGroup = styled.div`
  display: grid;
  gap: 3px;
  min-width: 0;
`

const HeaderActions = styled.div`
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
`

const Kicker = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  color: ${ACCENT};
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  svg {
    flex: none;
  }
`

const Heading = styled.h2`
  margin: 0;
  font-family: ${SERIF_FONT};
  font-size: 17px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--n-ink, var(--platform-colors-text));
  overflow-wrap: anywhere;
`

const SummaryStrip = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1px;
  border-bottom: 1px solid var(--n-line, var(--platform-colors-border));
  background: var(--n-fence, var(--platform-colors-divider));
`

const MetricCell = styled.div`
  display: grid;
  gap: 2px;
  min-width: 0;
  padding: 8px 12px;
  background: ${SHEET};

  small {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--n-faint, var(--platform-colors-text-tertiary));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Fixed line box + tabular figures: numbers change without the strip moving. */
  strong {
    min-width: 0;
    font-size: 14px;
    font-weight: 700;
    line-height: 18px;
    font-variant-numeric: tabular-nums;
    color: var(--n-ink, var(--platform-colors-text));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: 768px) {
    padding: 7px 10px;
  }
`

const Body = styled.div`
  min-width: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 14px 16px calc(24px + env(safe-area-inset-bottom, 0px));
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 18px;

  @media (max-width: 768px) {
    padding-left: 12px;
    padding-right: 12px;
  }
`

const ProposalBanner = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border: 1px dashed ${ACCENT};
  border-left: 3px solid ${ACCENT};
  border-radius: 0;
  background: color-mix(in srgb, ${ACCENT} 6%, ${SHEET});
  font-size: 12px;
  line-height: 1.45;
  color: var(--n-soft, var(--platform-colors-text-secondary));

  svg {
    flex: none;
    margin-top: 1px;
    color: ${ACCENT};
  }

  strong {
    color: var(--n-ink, var(--platform-colors-text));
  }
`

const SectionBox = styled.section`
  display: grid;
  gap: 10px;
  min-width: 0;
  padding-top: 2px;
`

const SectionHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 8px;
  min-height: 28px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--n-fence, var(--platform-colors-divider));
`

const SectionTitle = styled.h3`
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-family: ${UI_FONT};
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  color: var(--n-soft, var(--platform-colors-text-secondary));

  svg {
    flex: none;
  }
`

const ConfigGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 10px;
`

const Field = styled.label`
  display: grid;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--n-soft, var(--platform-colors-text-secondary));
  min-width: 0;
`

const controlCss = `
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 30px;
  border: 1px solid var(--n-line, var(--platform-colors-border));
  border-radius: 0;
  background: ${SHEET};
  color: var(--n-ink, var(--platform-colors-text));
  font-family: ${UI_FONT};
  font-size: 12.5px;

  &:hover {
    border-color: var(--n-strong, var(--platform-colors-border));
  }

  &:focus {
    border-color: ${ACCENT};
    outline: 1px solid ${ACCENT};
    outline-offset: -2px;
  }
`

const Input = styled.input`
  ${controlCss}
  padding: 0 8px;

  &::placeholder {
    color: var(--n-faint, var(--platform-colors-text-tertiary));
    opacity: 1;
  }
`

const Select = styled.select`
  ${controlCss}
  padding: 0 6px;
  text-overflow: ellipsis;
`

const CheckRow = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--n-ink, var(--platform-colors-text));
  cursor: pointer;

  input {
    margin: 0;
    accent-color: ${ACCENT};
  }
`

const BatchBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`

const ProposalList = styled.div`
  display: grid;
  gap: 8px;
  min-width: 0;
`

const CardTitle = styled.div`
  flex: 1 1 160px;
  min-width: 0;
  font-family: ${SERIF_FONT};
  font-size: 14px;
  font-weight: 600;
  color: var(--n-ink, var(--platform-colors-text));
  line-height: 1.3;
  overflow-wrap: anywhere;
`

/*
 * Proposed = dashed accent frame with the grid ghost's straight 3px edge.
 * Accepted = solid, green edge. Rejected = muted ink + strikethrough (no
 * opacity, so the text keeps readable contrast in all three themes).
 */
const ProposalCard = styled.article<{ $status: ProposedTimeblock['status'] }>`
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 10px 12px 10px 13px;
  border: 1px ${({ $status }) => ($status === 'proposed' ? 'dashed' : 'solid')}
    ${({ $status }) =>
      $status === 'accepted'
        ? 'var(--p-done-line, var(--platform-colors-success))'
        : $status === 'rejected'
          ? 'var(--n-fence, var(--platform-colors-divider))'
          : ACCENT};
  border-left: 3px solid
    ${({ $status }) =>
      $status === 'accepted'
        ? 'var(--p-done-mark, var(--platform-colors-success))'
        : $status === 'rejected'
          ? 'var(--n-line, var(--platform-colors-border))'
          : ACCENT};
  border-radius: 0;
  background: ${({ $status }) =>
    $status === 'rejected'
      ? 'var(--n-panel, var(--platform-colors-surface-subtle))'
      : $status === 'proposed'
        ? `color-mix(in srgb, ${ACCENT} 4%, ${SHEET})`
        : SHEET};

  ${({ $status }) =>
    $status === 'rejected'
      ? `
    ${CardTitle} {
      color: var(--n-faint, var(--platform-colors-text-tertiary));
      text-decoration: line-through;
    }
  `
      : ''}
`

const CardTop = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px 8px;
  min-width: 0;
`

const TagRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-width: 0;
  max-width: 100%;
`

const PriorityTag = styled.span<{ $priority: TimeblockPriority }>`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 0;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 16px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: ${({ $priority }) =>
    $priority === 'urgent'
      ? 'var(--p-failed-text, #c23934)'
      : $priority === 'high'
        ? 'var(--p-needs-you-tint, var(--b-amber, #d97706))'
        : $priority === 'medium'
          ? 'var(--n-selected, #e6e8eb)'
          : 'var(--n-panel, #f6f7f8)'};
  color: ${({ $priority }) =>
    $priority === 'urgent'
      ? 'var(--p-failed-on-text, #ffffff)'
      : $priority === 'high'
        ? 'var(--p-needs-you-on-tint, var(--b-on-amber, #22190a))'
        : $priority === 'medium'
          ? 'var(--n-ink, #14171a)'
          : 'var(--n-soft, #474c54)'};
  box-shadow: ${({ $priority }) =>
    $priority === 'low'
      ? 'inset 0 0 0 1px var(--n-line, var(--platform-colors-border))'
      : 'none'};
`

type OriginTone = 'working' | 'done' | 'made-by-ai' | 'people'

/**
 * A live Proposal Bus candidate's label reads "From <App>": colour it by the sending app (Mail blue, Tasks green, Meet violet,
 * Whiteboard teal). Anything else (PureCalendar, Focus Defense) stays a quiet grey tag.
 */
function sourceOriginTone(label: string): OriginTone | null {
  if (!/^From\s/i.test(label)) return null
  if (/PureMail/i.test(label)) return 'working'
  if (/PureTasks/i.test(label)) return 'done'
  if (/PureMeet/i.test(label)) return 'made-by-ai'
  if (/PureWhiteboard/i.test(label)) return 'people'
  return 'working'
}

const SourceTag = styled.span<{ $origin?: OriginTone | null }>`
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
  padding: 0 6px;
  border: 1px solid var(--n-line, var(--platform-colors-border));
  border-radius: 0;
  background: var(--n-panel, var(--platform-colors-surface-subtle));
  color: var(--n-soft, var(--platform-colors-text-secondary));
  font-family: var(--platform-typography-font-family, sans-serif);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  ${({ $origin }) =>
    $origin
      ? `
    padding-left: 5px;
    border-color: var(--p-${$origin}-line, var(--n-line));
    border-left: 3px solid var(--p-${$origin}-text, var(--p-text));
    background: var(--p-${$origin}-tint, var(--n-panel));
    color: var(--p-${$origin}-on-tint, var(--n-ink));
  `
      : ''}
`

const StatusTag = styled.span<{ $tone: 'done' | 'muted' }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border-radius: 0;
  background: ${({ $tone }) =>
    $tone === 'done'
      ? 'var(--p-done-tint, var(--platform-colors-success-subtle))'
      : 'var(--n-selected, var(--platform-colors-surface-selected))'};
  color: ${({ $tone }) =>
    $tone === 'done'
      ? 'var(--p-done-on-tint, var(--platform-colors-success-text))'
      : 'var(--n-soft, var(--platform-colors-text-secondary))'};
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
`

const SlotLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--n-ink, var(--platform-colors-text));

  svg {
    flex: none;
    color: var(--n-soft, var(--platform-colors-text-secondary));
  }
`

const RationaleLine = styled.div`
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--n-soft, var(--platform-colors-text-secondary));
  overflow-wrap: anywhere;
`

const CardActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  padding-top: 2px;
`

const UnschedulableCard = styled.article`
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 10px 12px 10px 13px;
  border: 1px solid var(--p-needs-you-line, var(--b-amber, var(--platform-colors-warning)));
  border-left: 3px solid var(--p-needs-you-mark, var(--b-amber, var(--platform-colors-warning)));
  border-radius: 0;
  background: color-mix(
    in srgb,
    var(--p-needs-you-mark, var(--platform-colors-warning)) 8%,
    ${SHEET}
  );
`

const UnschedulableReason = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--n-ink, var(--platform-colors-text));
  overflow-wrap: anywhere;

  svg {
    flex: none;
    margin-top: 2px;
    color: var(--p-needs-you-text, var(--platform-colors-warning-text));
  }
`

const FixLabel = styled.span`
  color: var(--n-soft, var(--platform-colors-text-secondary));
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
`

const QueueList = styled.div`
  display: grid;
  gap: 5px;
  min-width: 0;
`

const QueueItem = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  padding: 6px 6px 6px 9px;
  border: 1px solid var(--n-fence, var(--platform-colors-divider));
  border-radius: 0;
  background: ${SHEET};
  font-size: 12px;

  > button {
    flex: none;
  }
`

const QueueMeta = styled.div`
  display: grid;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--n-ink, var(--platform-colors-text));
  }

  small {
    color: var(--n-faint, var(--platform-colors-text-tertiary));
    font-size: 11px;
    overflow-wrap: anywhere;
  }
`

const AddForm = styled.form`
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--n-line, var(--platform-colors-border));
  border-radius: 0;
  background: var(--n-panel, var(--platform-colors-surface-subtle));
`

const FormRow = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
`

const DeadlineRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;

  > input {
    flex: 1 1 140px;
    width: auto;
  }

  > button {
    flex: none;
  }
`

const EmptyNote = styled.div`
  padding: 14px 12px;
  border: 1px dashed var(--n-line, var(--platform-colors-border));
  border-radius: 0;
  color: var(--n-soft, var(--platform-colors-text-secondary));
  font-size: 12px;
  line-height: 1.45;
  text-align: center;

  strong {
    color: var(--n-ink, var(--platform-colors-text));
  }
`

function formatHours(minutes: number): string {
  if (minutes <= 0) return '0m'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

export interface AutoTimeblockPanelProps {
  open: boolean
  timeZone: string
  config: AutoTimeblockConfig
  requests: TimeblockRequest[]
  plan: AutoTimeblockPlan | null
  lastAcceptedBatch: AcceptedTimeblockBatch | null
  crossAppCandidateCount: number
  onUpdateConfig: (patch: Partial<AutoTimeblockConfig>) => void
  onAddRequest: (req: TimeblockRequest) => void
  onRemoveRequest: (requestId: string) => void
  onImportCrossApp: (items?: CrossAppProposalItem[]) => void
  onGeneratePlan: () => void
  onAcceptBlock: (proposalId: string) => void
  onAcceptAll: () => void
  onStageAllAsDrafts: () => void
  onRejectBlock: (proposalId: string) => void
  onRejectAll: () => void
  onUndoLastAccept: () => void
  onApplyUnschedulableAction: (
    requestId: string,
    action: UnschedulableQuickAction,
  ) => void
  onClose: () => void
}

const HOUR_OPTIONS = Array.from({ length: 17 }, (_, idx) => {
  const hour = 6 + idx
  return { value: hour * 60, label: formatMinutesLabel(hour * 60) }
})

const WORK_END_OPTIONS = [
  ...Array.from({ length: 14 }, (_, idx) => {
    const minutes = (12 + Math.floor(idx / 2)) * 60 + (idx % 2) * 30
    return { value: minutes, label: formatMinutesLabel(minutes) }
  }),
  { value: 19 * 60, label: '19:00' },
  { value: 20 * 60, label: '20:00' },
  { value: 21 * 60, label: '21:00' },
]

export function AutoTimeblockPanel({
  open,
  timeZone,
  config,
  requests,
  plan,
  lastAcceptedBatch,
  crossAppCandidateCount,
  onUpdateConfig,
  onAddRequest,
  onRemoveRequest,
  onImportCrossApp,
  onGeneratePlan,
  onAcceptBlock,
  onAcceptAll,
  onStageAllAsDrafts,
  onRejectBlock,
  onRejectAll,
  onUndoLastAccept,
  onApplyUnschedulableAction,
  onClose,
}: AutoTimeblockPanelProps) {
  const [draftTitle, setDraftTitle] = useState('')
  const [draftDuration, setDraftDuration] = useState(60)
  const [draftPriority, setDraftPriority] = useState<TimeblockPriority>('high')
  const [draftWindow, setDraftWindow] = useState<PreferredWindow>('morning')
  const [draftDeadline, setDraftDeadline] = useState('')

  const pendingProposals = useMemo(
    () => (plan?.proposals ?? []).filter(p => p.status === 'proposed'),
    [plan],
  )

  if (!open) return null

  const handleAddSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    const title = draftTitle.trim()
    if (!title) return
    onAddRequest({
      id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      durationMinutes: draftDuration,
      priority: draftPriority,
      preferredWindow: draftWindow,
      deadline: draftDeadline || undefined,
      kind: 'task',
      sourceLabel: 'PureCalendar',
    })
    setDraftTitle('')
    setDraftDeadline('')
  }

  const handleLoadSampleCrossApp = () => {
    const sample = normalizeCrossAppProposals([
      {
        id: 'pt_roadmap_spec',
        title: 'Write Q2 architecture brief',
        durationMinutes: 90,
        priority: 'urgent',
        preferredWindow: 'morning',
        sourceApp: 'PureTasks',
        notes: 'Imported from PureTasks active sprint queue.',
      },
      {
        id: 'pm_followup_deck',
        title: 'Prepare board follow-up deck',
        durationMinutes: 60,
        priority: 'high',
        preferredWindow: 'afternoon',
        sourceApp: 'PureMail',
        notes: 'Imported from PureMail action-item outbox.',
      },
      {
        id: 'pt_design_qa',
        title: 'Review mobile accessibility checklist',
        durationMinutes: 45,
        priority: 'medium',
        preferredWindow: 'any',
        sourceApp: 'PureTasks',
      },
    ])
    onImportCrossApp(
      sample.map(s => ({
        id: s.id,
        title: s.title,
        durationMinutes: s.durationMinutes,
        priority: s.priority,
        preferredWindow: s.preferredWindow,
        sourceApp: s.sourceLabel,
        notes: s.notes,
      })),
    )
  }

  return (
    <Panel
      role="dialog"
      aria-label="Auto-Timeblock Proposals"
      data-auto-timeblock-panel
    >
      <PanelHeader>
        <HeaderTitleGroup>
          <Kicker>
            <Sparkles size={12} /> Auto-Timeblock · Proposal-First
          </Kicker>
          <Heading>Protect Focus &amp; Pack Tasks</Heading>
        </HeaderTitleGroup>
        <HeaderActions>
          <Button
            size="sm"
            variant="primary"
            onClick={onGeneratePlan}
            title="Compute conflict-free proposed draft blocks without modifying your calendar"
          >
            <CalendarClock size={13} /> Propose Plan
          </Button>
          <Button
            size="sm"
            variant="subtle"
            aria-label="Close auto-timeblock panel"
            onClick={onClose}
          >
            <X size={14} />
          </Button>
        </HeaderActions>
      </PanelHeader>

      <SummaryStrip>
        <MetricCell>
          <small>Open capacity</small>
          <strong>{plan ? formatHours(plan.summary.totalFreeMinutes) : '—'}</strong>
        </MetricCell>
        <MetricCell>
          <small>Proposed</small>
          <strong>
            {plan
              ? `${pendingProposals.length} · ${formatHours(plan.summary.scheduledMinutes)}`
              : '0'}
          </strong>
        </MetricCell>
        <MetricCell>
          <small>Focus defense</small>
          <strong>
            {config.focusDefenseHoursPerDay > 0
              ? `${config.focusDefenseHoursPerDay}h/day`
              : 'Off'}
          </strong>
        </MetricCell>
      </SummaryStrip>

      <Body>
        <ProposalBanner role="status">
          <Shield size={15} />
          <span>
            <strong>Proposal-first guarantee:</strong> Generated blocks only
            appear as dashed visual drafts. Nothing is added to your active
            calendar until you explicitly click <strong>Accept</strong>.
          </span>
        </ProposalBanner>

        {/* Proposed Timeblocks Review Section */}
        <SectionBox aria-label="Proposed timeblocks">
          <SectionHead>
            <SectionTitle>
              <Clock size={13} /> Proposed Timeblocks (
              {plan ? plan.proposals.length : 0})
            </SectionTitle>
            {lastAcceptedBatch && (
              <Button
                size="sm"
                variant="subtle"
                onClick={onUndoLastAccept}
                data-auto-timeblock-undo
              >
                <RotateCcw size={12} /> Undo accept (
                {lastAcceptedBatch.createdEventIds.length})
              </Button>
            )}
          </SectionHead>

          {pendingProposals.length > 0 && (
            <BatchBar>
              <Button
                size="sm"
                variant="primary"
                onClick={onAcceptAll}
                data-auto-timeblock-accept-all
              >
                <CheckCheck size={13} /> Accept All ({pendingProposals.length})
              </Button>
              <Button
                size="sm"
                variant="subtle"
                onClick={onStageAllAsDrafts}
                title="Save proposed blocks onto your calendar as private Draft events without syncing"
              >
                Stage as Drafts
              </Button>
              <Button size="sm" variant="subtle" onClick={onRejectAll}>
                Reject All
              </Button>
            </BatchBar>
          )}

          {plan && plan.proposals.length > 0 ? (
            <ProposalList>
              {plan.proposals.map(proposal => (
                <ProposalCard
                  key={proposal.id}
                  $status={proposal.status}
                  data-proposal-id={proposal.id}
                  data-proposal-status={proposal.status}
                >
                  <CardTop>
                    <CardTitle>{proposal.title}</CardTitle>
                    <TagRow>
                      <PriorityTag $priority={proposal.priority}>
                        {proposal.priority}
                      </PriorityTag>
                      <SourceTag
                        $origin={sourceOriginTone(proposal.sourceLabel)}
                        title={proposal.sourceLabel}
                      >
                        {proposal.sourceLabel}
                      </SourceTag>
                    </TagRow>
                  </CardTop>

                  <SlotLine>
                    <Clock size={12} />
                    <span>
                      {formatDayInTimeZone(proposal.startsAt, timeZone)} ·{' '}
                      {formatTimeInTimeZone(proposal.startsAt, timeZone)} –{' '}
                      {formatTimeInTimeZone(proposal.endsAt, timeZone)} (
                      {proposal.durationMinutes}m)
                    </span>
                  </SlotLine>

                  <RationaleLine>{proposal.rationale}</RationaleLine>

                  <CardActions>
                    {proposal.status === 'proposed' ? (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => onAcceptBlock(proposal.id)}
                          data-proposal-accept={proposal.id}
                        >
                          <Check size={12} /> Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="subtle"
                          onClick={() => onRejectBlock(proposal.id)}
                          data-proposal-reject={proposal.id}
                        >
                          <X size={12} /> Reject
                        </Button>
                      </>
                    ) : proposal.status === 'accepted' ? (
                      <StatusTag $tone="done">
                        <Check size={11} aria-hidden="true" />
                        {proposal.lifecycle === 'draft'
                          ? 'Staged as Draft'
                          : 'Accepted on Calendar'}
                      </StatusTag>
                    ) : (
                      <StatusTag $tone="muted">Rejected</StatusTag>
                    )}
                  </CardActions>
                </ProposalCard>
              ))}
            </ProposalList>
          ) : (
            <EmptyNote>
              No pending timeblock proposals yet. Add tasks below or import from
              PureTasks / PureMail, then click <strong>Propose Plan</strong>.
            </EmptyNote>
          )}
        </SectionBox>

        {/* Unschedulable Tasks with Actionable Quick-Fixes */}
        {plan && plan.unschedulable.length > 0 && (
          <SectionBox aria-label="Unschedulable tasks">
            <SectionHead>
              <SectionTitle>
                <AlertTriangle size={13} /> Needs Adjustment (
                {plan.unschedulable.length})
              </SectionTitle>
            </SectionHead>
            {plan.unschedulable.map(item => (
              <UnschedulableCard
                key={item.request.id}
                data-unschedulable-id={item.request.id}
              >
                <CardTop>
                  <CardTitle>{item.request.title}</CardTitle>
                  <TagRow>
                    <PriorityTag $priority={item.request.priority}>
                      {item.request.priority}
                    </PriorityTag>
                    <SourceTag>{item.request.durationMinutes}m</SourceTag>
                  </TagRow>
                </CardTop>
                <UnschedulableReason>
                  <AlertTriangle size={12} aria-hidden="true" />
                  <span>{item.reason}</span>
                </UnschedulableReason>
                <CardActions>
                  <FixLabel>Fix</FixLabel>
                  {item.quickActions.map(action => (
                    <Button
                      key={`${item.request.id}:${action.kind}`}
                      size="sm"
                      variant="subtle"
                      onClick={() =>
                        onApplyUnschedulableAction(item.request.id, action)
                      }
                    >
                      {action.label}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="subtle"
                    aria-label={`Remove ${item.request.title} from queue`}
                    onClick={() => onRemoveRequest(item.request.id)}
                  >
                    <Trash2 size={12} /> Remove
                  </Button>
                </CardActions>
              </UnschedulableCard>
            ))}
          </SectionBox>
        )}

        {/* Task & Focus Goal Queue */}
        <SectionBox aria-label="Tasks and focus goals queue">
          <SectionHead>
            <SectionTitle>
              Tasks &amp; Focus Queue ({requests.length})
            </SectionTitle>
            <Button
              size="sm"
              variant="subtle"
              onClick={() =>
                crossAppCandidateCount > 0
                  ? onImportCrossApp()
                  : handleLoadSampleCrossApp()
              }
              title="Import open proposals from PureTasks & PureMail local outbox"
            >
              <Download size={12} />{' '}
              {crossAppCandidateCount > 0
                ? `Import Outbox (${crossAppCandidateCount})`
                : 'Import PureTasks / Mail'}
            </Button>
          </SectionHead>

          <AddForm onSubmit={handleAddSubmit}>
            <Input
              value={draftTitle}
              onChange={e => setDraftTitle(e.target.value)}
              placeholder="Add task or focus goal (e.g. Draft Q2 spec)"
              aria-label="New timeblock task title"
            />
            <FormRow>
              <Select
                value={draftDuration}
                onChange={e => setDraftDuration(Number(e.target.value))}
                aria-label="Task duration"
              >
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
                <option value={120}>2 hours</option>
              </Select>
              <Select
                value={draftPriority}
                onChange={e =>
                  setDraftPriority(e.target.value as TimeblockPriority)
                }
                aria-label="Task priority"
              >
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
              <Select
                value={draftWindow}
                onChange={e =>
                  setDraftWindow(e.target.value as PreferredWindow)
                }
                aria-label="Preferred time window"
              >
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
                <option value="any">Any time</option>
              </Select>
            </FormRow>
            <DeadlineRow>
              <Input
                type="date"
                value={draftDeadline}
                onChange={e => setDraftDeadline(e.target.value)}
                aria-label="Optional deadline"
                title="Optional deadline"
              />
              <Button size="sm" type="submit" variant="subtle">
                <Plus size={12} /> Add to Queue
              </Button>
            </DeadlineRow>
          </AddForm>

          {requests.length > 0 && (
            <QueueList>
              {requests.map(req => (
                <QueueItem key={req.id}>
                  <QueueMeta>
                    <strong title={req.title}>{req.title}</strong>
                    <small>
                      {req.durationMinutes}m · {req.priority} ·{' '}
                      {req.preferredWindow ?? 'any'}
                      {req.deadline ? ` · due ${req.deadline}` : ''} ·{' '}
                      {req.sourceLabel ?? 'PureCalendar'}
                    </small>
                  </QueueMeta>
                  <Button
                    size="sm"
                    variant="subtle"
                    aria-label={`Remove ${req.title}`}
                    onClick={() => onRemoveRequest(req.id)}
                  >
                    <Trash2 size={12} />
                  </Button>
                </QueueItem>
              ))}
            </QueueList>
          )}
        </SectionBox>

        {/* Working Hours, Lunch Buffer & Focus Defense Settings */}
        <SectionBox aria-label="Scheduling preferences">
          <SectionHead>
            <SectionTitle>Working Hours &amp; Focus Defense</SectionTitle>
          </SectionHead>
          <ConfigGrid>
            <Field>
              Work start
              <Select
                value={config.workStartMinutes}
                onChange={e =>
                  onUpdateConfig({ workStartMinutes: Number(e.target.value) })
                }
              >
                {HOUR_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field>
              Work end
              <Select
                value={config.workEndMinutes}
                onChange={e =>
                  onUpdateConfig({ workEndMinutes: Number(e.target.value) })
                }
              >
                {WORK_END_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field>
              Horizon
              <Select
                value={config.horizonDays}
                onChange={e =>
                  onUpdateConfig({ horizonDays: Number(e.target.value) })
                }
              >
                <option value={1}>1 day (Today)</option>
                <option value={3}>3 days</option>
                <option value={5}>5 days (Workweek)</option>
                <option value={7}>7 days (Full week)</option>
                <option value={10}>10 days</option>
              </Select>
            </Field>
            <Field>
              Daily focus defense
              <Select
                value={config.focusDefenseHoursPerDay}
                onChange={e =>
                  onUpdateConfig({
                    focusDefenseHoursPerDay: Number(e.target.value),
                  })
                }
              >
                <option value={0}>Off</option>
                <option value={1}>1 hour / day</option>
                <option value={1.5}>1.5 hours / day</option>
                <option value={2}>2 hours / day</option>
                <option value={3}>3 hours / day</option>
              </Select>
            </Field>
          </ConfigGrid>
          <CheckRow>
            <input
              type="checkbox"
              checked={config.lunchBufferEnabled}
              onChange={e =>
                onUpdateConfig({ lunchBufferEnabled: e.target.checked })
              }
            />
            Protect lunch buffer ({formatMinutesLabel(config.lunchStartMinutes)}
            –{formatMinutesLabel(config.lunchEndMinutes)})
          </CheckRow>
        </SectionBox>
      </Body>
    </Panel>
  )
}
