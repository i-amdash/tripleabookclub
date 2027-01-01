'use client'

import { useCallback, useEffect, useState } from 'react'
import { BookOpen, CalendarDays, Lock, MapPin, Shuffle, UserRound, Vote } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Modal } from '@/components/ui'
import { ClubMonth, HostAction, periodParts, themes2027 } from '@/lib/rotation'
import { cn, getMonthName } from '@/lib/utils'
import { Suggestion } from '@/types/database.types'
import { BookDetailModal } from './BookDetailModal'
import { SuggestionForm } from './SuggestionForm'
import { VotingSection } from './VotingSection'

type Props = { viewer: string; onBookClick: (book: Suggestion) => void }

export function MonthlyHosts({ viewer }: Pick<Props, 'viewer'>) {
  const [selectedBook, setSelectedBook] = useState<Suggestion | null>(null)
  const [months, setMonths] = useState<ClubMonth[] | null>(null)
  const [denied, setDenied] = useState(false)
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/rotation', { cache: 'no-store' })
      if (response.status === 401 || response.status === 403) {
        setSelectedBook(null)
        setDenied(true)
        setMonths([])
      } else {
        if (!response.ok) throw new Error()
        setMonths(await response.json())
        setDenied(false)
      }
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  if (failed) return (
    <p className="card mb-8 text-white/80" role="alert">
      Couldn’t load monthly hosts. <button className="underline" onClick={refresh}>Try again</button>
    </p>
  )
  if (denied) return <p role="alert">Please sign in with an active club account to see the hosts.</p>
  if (!months) return <p role="status" className="text-white/70">Loading monthly hosts…</p>
  if (!months.length) return <p className="card">Monthly hosts will be announced soon.</p>

  const last = periodParts(months[months.length - 1].period)
  return (
    <section className="space-y-6" aria-label="Host teams">
      <div className="grid lg:grid-cols-2 gap-5">
        {months.map((plan, index) => (
          <Team key={plan.period} upcoming={index === 1} plan={plan} viewer={viewer} refresh={refresh} onBookClick={setSelectedBook} />
        ))}
      </div>
      {last.month < 12 && (
        <details className="card">
          <summary className="cursor-pointer text-white">Later in {last.year} · Coming soon</summary>
          <ul className="mt-4 grid md:grid-cols-2 gap-x-8 text-sm">
            {Array.from({ length: 12 - last.month }, (_, i) => last.month + i + 1).map(m => (
              <li key={m} className="flex justify-between gap-3 border-t border-white/10 py-3">
                <span>{getMonthName(m)}{last.year === 2027 && <span className="text-white/60"> · {themes2027[m - 1]}</span>}</span>
                <span className="text-accent-400 shrink-0">Coming soon</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {months.filter(plan => plan.voting && plan.channel === 'website' && plan.suggestions.length > 0).map(plan => (
        <VotingSection key={plan.period} suggestions={plan.suggestions} userVotes={plan.userVotes}
          canVote={!plan.isHost} onBookClick={setSelectedBook}
          onVote={async id => {
            try {
              await submit('/api/votes', { suggestion_id: id })
              toast.success('Vote recorded!')
              await refresh()
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Could not vote.')
            }
          }} />
      ))}
      <BookDetailModal selectedBook={selectedBook} onClose={() => setSelectedBook(null)} />
    </section>
  )
}

async function submit(url: string, data: unknown, method = 'POST') {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Please try again.')
}

function HostPortrait({ name, photo, small = false, upcoming = false }: {
  name: string; photo?: string | null; small?: boolean; upcoming?: boolean
}) {
  const [failedUrl, setFailedUrl] = useState<string>()
  const words = name.trim().split(/\s+/)
  const initials = (words[0][0] || '') + (words.length > 1 ? words[words.length - 1][0] : '')
  const thumbnail = photo?.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)/i,
    '$1c_fill,g_auto,w_256,h_256,f_auto,q_auto/')
  const url = thumbnail === failedUrl ? photo : thumbnail
  return (
    <div aria-hidden="true" className={cn(
      'mx-auto aspect-square shrink-0 rounded-full bg-gradient-to-br shadow-lg',
      upcoming ? 'from-purple-200 via-purple-400/60 to-purple-900' : 'from-amber-100 via-amber-400/70 to-amber-900',
      small ? 'w-10 p-px' : 'w-full max-w-[6.75rem] p-[2px]'
    )}>
      <div className={cn('h-full w-full rounded-full bg-[#211f27]', small ? 'p-0.5' : 'p-[3px]')}>
        <div className={cn(
          'relative grid h-full w-full place-items-center overflow-hidden rounded-full font-display font-semibold uppercase',
          upcoming ? 'bg-[#443456] text-purple-100' : 'bg-[#51412e] text-amber-100',
          small ? 'text-sm' : 'text-xl sm:text-3xl'
        )}>
          {name === 'Host unavailable' ? <UserRound className="opacity-70" /> : url && photo !== failedUrl ? (
            <img src={url} alt="" referrerPolicy="no-referrer" width={216} height={216}
              className="absolute inset-0 h-full w-full object-cover object-[50%_35%]" onError={() => setFailedUrl(url)} />
          ) : initials}
        </div>
      </div>
    </div>
  )
}

function Team({ plan, viewer, refresh, onBookClick, upcoming }: Props & {
  plan: ClubMonth; refresh: () => Promise<void>; upcoming: boolean
}) {
  const { year, month } = periodParts(plan.period)
  const label = getMonthName(month)
  const [editing, setEditing] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [busy, setBusy] = useState(false)
  const count = plan.suggestions.filter(s => s.user_id === viewer).length
  const channel = plan.channel === 'whatsapp' ? 'WhatsApp' : 'Website'
  return (
    <article className={cn(
      'relative min-w-0 flex flex-col rounded-3xl border bg-[#211f27] p-4 pt-6 sm:p-7 shadow-lg',
      upcoming
        ? 'border-purple-300/20 bg-[radial-gradient(ellipse_at_top_right,rgba(168,85,247,0.16),transparent_65%)]'
        : 'border-amber-200/20 bg-[radial-gradient(ellipse_at_top_right,rgba(245,158,11,0.12),transparent_65%)]'
    )}>
      <div aria-hidden="true" className={cn(
        'absolute right-5 top-0 flex h-14 w-10 justify-center pt-3 sm:right-7 text-dark-950',
        '[clip-path:polygon(0_0,100%_0,100%_100%,50%_82%,0_100%)]',
        upcoming ? 'bg-purple-300' : 'bg-amber-300'
      )}>
        <BookOpen size={19} strokeWidth={1.8} />
      </div>
      <div className="pr-12">
        <h2 className={cn('flex items-center gap-2 uppercase text-xs font-semibold tracking-[.15em]',
          upcoming ? 'text-purple-300' : 'text-amber-300')}>
          <CalendarDays size={15} /> {label} {year}
        </h2>
        {year === 2027 && <h3 className="mt-2 font-display font-semibold text-2xl sm:text-[1.75rem] leading-tight text-white">{themes2027[month - 1]}</h3>}
      </div>
      {plan.names.length !== 3 ? (
        <p className="mt-6 text-white/70">Coming soon · We need three active members to form a team.</p>
      ) : (
        <>
          <ul aria-label={label + ' hosts'} className="grid grid-cols-3 gap-3 py-7 sm:gap-5">
            {plan.names.map((name, i) => (
              <li key={i} className="min-w-0 text-center">
                <HostPortrait name={name} photo={plan.portraits?.[i]} upcoming={upcoming} />
                <p className="mt-3 text-[13px] sm:text-[15px] font-medium text-white leading-snug [text-wrap:balance] [overflow-wrap:anywhere]">{name}</p>
              </li>
            ))}
          </ul>
          {plan.unavailable && (
            <p className="text-sm text-amber-200">A host is unavailable. Nominations and voting are paused until the team is complete.</p>
          )}
          <div className="mt-auto border-t border-white/10 pt-5 space-y-4">
            <dl className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-white/60"><MapPin size={15} /> Meet-up venue</dt>
                <dd className="mt-1.5 text-sm [overflow-wrap:anywhere]">{plan.venue || 'To be confirmed'}</dd>
              </div>
              <div className="min-w-0 border-l border-white/10 pl-4">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-white/60"><Vote size={15} /> Voting</dt>
                <dd className="mt-1.5 text-sm">{plan.channel ? channel : 'To be confirmed'}</dd>
              </div>
            </dl>
            {plan.nominations && <p className="text-sm text-white/75">Nominations are open for hosts.</p>}
            {plan.channel === 'whatsapp' && <p className="text-sm text-white/75">Look out for the poll in our WhatsApp group.</p>}
            {plan.voting && plan.channel === 'website' && <p className="text-sm text-white/75">{plan.suggestions.length ? 'Website voting is open.' : 'Waiting for the shortlist.'}</p>}
            {(plan.isHost || plan.management) && (
              <div className="flex flex-wrap items-center gap-2">
                {plan.isHost && (
                  <>
                    <span className="text-xs font-semibold text-purple-200 mr-1">You’re hosting</span>
                    <Button size="sm" variant="secondary" onClick={() => setEditing(!editing)}>
                      {editing ? 'Cancel' : 'Set voting & venue'}
                    </Button>
                    {plan.nominations && (
                      <Button size="sm" disabled={count >= 3} onClick={() => setSuggesting(true)}>
                        Suggest a book ({3 - count} left)
                      </Button>
                    )}
                  </>
                )}
                {plan.management && (
                  <HostControls key={plan.management.revision} period={plan.period} names={plan.names}
                    portraits={plan.portraits} management={plan.management} unavailable={plan.unavailable} refresh={refresh} />
                )}
              </div>
            )}
          </div>
          {editing && plan.isHost && (
            <form className="mt-5 space-y-3" onSubmit={async event => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              setBusy(true)
              try {
                await submit('/api/rotation', { period: plan.period, channel: data.get('channel'), venue: data.get('venue') }, 'PATCH')
                setEditing(false)
                toast.success('Plan saved')
                await refresh()
              } catch (error) {
                toast.error(error instanceof Error ? error.message : 'Could not save the plan.')
              } finally { setBusy(false) }
            }}>
              <fieldset className="text-sm flex gap-5">
                <legend className="mb-2">Where will members vote?</legend>
                {(['website','whatsapp'] as const).map(option => (
                  <label key={option}><input name="channel" type="radio" value={option} required
                    defaultChecked={plan.channel === option} /> {option === 'website' ? 'Website' : 'WhatsApp'}</label>
                ))}
              </fieldset>
              <label className="block text-sm">Meet-up venue (optional)
                <input name="venue" maxLength={200} defaultValue={plan.venue || ''}
                  className="mt-1 w-full bg-dark-900 border border-white/20 rounded-xl p-3" />
              </label>
              <Button size="sm" type="submit" isLoading={busy}>Save plan</Button>
            </form>
          )}
          {(plan.nominations || (plan.voting && plan.channel === 'whatsapp')) && plan.suggestions.map(s => (
            <button key={s.id} className="mt-4 block text-left text-sm underline" onClick={() => onBookClick(s)}>
              {s.title} · {s.author}
            </button>
          ))}
          {plan.isHost && plan.nominations && (
            <Modal isOpen={suggesting} onClose={() => setSuggesting(false)} title={'Suggest a book for ' + label} size="lg">
              <SuggestionForm category="fiction" month={month} year={year} onCancel={() => setSuggesting(false)}
                onSubmit={async suggestion => {
                  try {
                    await submit('/api/suggestions', suggestion)
                    setSuggesting(false)
                    toast.success('Book suggested!')
                    await refresh()
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : 'Could not submit suggestion.')
                  }
                }} />
            </Modal>
          )}
        </>
      )}
    </article>
  )
}

type HostControlsProps = Pick<ClubMonth, 'period' | 'names' | 'portraits' | 'unavailable'> & {
  management: NonNullable<ClubMonth['management']>
  refresh: () => Promise<void>
}

function HostControls({ period, names, portraits, management, unavailable, refresh }: HostControlsProps) {
  const { locked, revision } = management
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState<{ action: HostAction; slot?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const { month, year } = periodParts(period)
  const label = getMonthName(month) + ' ' + year
  const prompts = {
    reshuffle: 'Replace all three hosts with three different members?',
    replace: pending?.slot ? 'Replace ' + names[pending.slot - 1] + ' and keep the other two hosts?' : '',
    lock: 'Lock this team? No one can change the selection until an admin unlocks it.',
    unlock: unavailable
      ? 'Unlock this team and automatically fill any vacant spots with eligible members?'
      : 'Allow admins to change this team again?',
  }
  const actions = { reshuffle: 'Reshuffle all', replace: 'Replace host', lock: 'Lock selection', unlock: 'Unlock selection' }

  function close() {
    if (saving) return
    setOpen(false)
    setPending(null)
  }

  async function apply() {
    if (!pending || saving) return
    setSaving(true)
    try {
      await submit('/api/rotation', { period, revision, ...pending })
      toast.success(label + ' · ' + (pending.action === 'lock' ? 'Selection locked'
        : pending.action === 'unlock' ? 'Selection unlocked' : 'Hosts updated'))
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change hosts.')
    } finally {
      await refresh()
      setPending(null)
      setSaving(false)
    }
  }

  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}
        aria-label={'Manage hosts for ' + label}
        leftIcon={locked ? <Lock size={14} /> : <Shuffle size={14} />}>
        {locked ? 'Selection locked · Manage' : 'Manage hosts'}
      </Button>
      <Modal isOpen={open} onClose={close} title={label + ' hosts'} size="md">
        {pending ? (
          <div className="space-y-4">
            <p className="text-white break-words">{prompts[pending.action]}</p>
            {(pending.action === 'replace' || pending.action === 'reshuffle') && (
              <p className="text-sm text-white/70">The venue, voting channel, nominations and votes will stay in place.</p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" disabled={saving} onClick={() => setPending(null)}>Cancel</Button>
              <Button isLoading={saving} onClick={apply}>{actions[pending.action]}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-white/70">
              {locked ? 'Unlock the selection to make changes. Hosts can still update the venue and voting plan.'
                : 'The draw prioritises members with fewer turns. Anyone who has already voted on the website for this month is excluded.'}
            </p>
            <ul className="divide-y divide-white/10">
              {names.map((name, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-3">
                  <HostPortrait name={name} photo={portraits?.[i]} small />
                  <span className="min-w-0 flex-1 break-words text-white">{name}</span>
                  {!locked && (
                    <Button size="sm" variant="secondary" aria-label={'Replace ' + name}
                      onClick={() => setPending({ action: 'replace', slot: i + 1 })}>Replace</Button>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-3">
              {!locked && (
                <Button size="sm" leftIcon={<Shuffle size={15} />} onClick={() => setPending({ action: 'reshuffle' })}>
                  Reshuffle all
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setPending({ action: locked ? 'unlock' : 'lock' })}>
                {locked ? 'Unlock selection' : 'Lock selection'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
