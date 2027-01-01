'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, Lock, MapPin, Shuffle, Users } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Modal } from '@/components/ui'
import { ClubMonth, HostAction, periodParts, themes2027 } from '@/lib/rotation'
import { getMonthName } from '@/lib/utils'
import { Suggestion } from '@/types/database.types'
import { SuggestionForm } from './SuggestionForm'
import { VotingSection } from './VotingSection'

type Props = { viewer: string; onBookClick: (book: Suggestion) => void }

export function MonthlyHosts({ viewer, onBookClick }: Props) {
  const [months, setMonths] = useState<ClubMonth[]>([])
  const [failed, setFailed] = useState(false)
  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/rotation', { cache: 'no-store' })
      if (response.status === 401 || response.status === 403) {
        setMonths([])
      } else {
        if (!response.ok) throw new Error()
        setMonths(await response.json())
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
  if (!months.length) return null

  const last = periodParts(months[months.length - 1].period)
  return (
    <section id="hosts" className="mb-12 space-y-6" aria-label="Monthly hosts">
      <div>
        <h2 className="font-display text-3xl text-white flex items-center gap-3">
          <Users className="text-accent-400" /> Monthly hosts
        </h2>
        <p className="mt-2 text-white/70">Three members shortlist books, pick a venue and decide where to vote. Everyone else votes.</p>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {months.map(plan => (
          <Team key={plan.period} plan={plan} viewer={viewer} refresh={refresh} onBookClick={onBookClick} />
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
          canVote={!plan.isHost} onBookClick={onBookClick}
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
    </section>
  )
}

async function submit(url: string, data: unknown, method = 'POST') {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Please try again.')
}

function Team({ plan, viewer, refresh, onBookClick }: Props & { plan: ClubMonth; refresh: () => Promise<void> }) {
  const { year, month } = periodParts(plan.period)
  const label = getMonthName(month)
  const [editing, setEditing] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [busy, setBusy] = useState(false)
  const count = plan.suggestions.filter(s => s.user_id === viewer).length
  const channel = plan.channel === 'whatsapp' ? 'WhatsApp' : 'Website'
  return (
    <article className="card min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-accent-400 text-sm font-semibold">
          <CalendarDays size={17} /> {label} {year}
        </h3>
        {plan.isHost && <span className="rounded-full px-3 py-1 bg-primary-500/20 text-sm">You’re hosting</span>}
      </div>
      {year === 2027 && <h4 className="font-display text-2xl text-white">{themes2027[month - 1]}</h4>}
      {plan.names.length !== 3 ? (
        <p className="text-white/70">Coming soon · We need three active members to form a team.</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-2">
            {plan.names.map((name, i) => <li key={i} className="rounded-lg bg-white/10 px-3 py-2 text-sm break-words max-w-full">{name}</li>)}
          </ul>
          {plan.unavailable && (
            <p className="text-sm text-amber-200">A host is unavailable. Nominations and voting are paused until the team is complete.</p>
          )}
          {plan.management && (
            <HostControls key={plan.management.revision} period={plan.period} names={plan.names}
              management={plan.management} unavailable={plan.unavailable} refresh={refresh} />
          )}
          <div className="space-y-2 text-sm text-white/75">
            <p className="flex items-start gap-2"><MapPin size={16} className="shrink-0 mt-0.5" />
              <span className="break-words min-w-0">{plan.venue || 'Venue to be confirmed'}</span>
            </p>
            <p>{plan.channel ? 'Voting · ' + channel : 'Voting channel to be confirmed'}</p>
            {plan.nominations && <p>Nominations are open for hosts.</p>}
            {plan.channel === 'whatsapp' && <p>Look out for the poll in our WhatsApp group.</p>}
            {plan.voting && plan.channel === 'website' && <p>{plan.suggestions.length ? 'Website voting is open.' : 'Waiting for the shortlist.'}</p>}
          </div>
          {plan.isHost && (
            <div className="flex flex-wrap gap-3">
              <Button size="sm" variant="secondary" onClick={() => setEditing(!editing)}>
                {editing ? 'Cancel' : 'Set voting & venue'}
              </Button>
              {plan.nominations && (
                <Button size="sm" disabled={count >= 3} onClick={() => setSuggesting(true)}>
                  Suggest a book ({3 - count} left)
                </Button>
              )}
            </div>
          )}
          {editing && plan.isHost && (
            <form className="space-y-3" onSubmit={async event => {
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
            <button key={s.id} className="block text-left text-sm underline" onClick={() => onBookClick(s)}>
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

type HostControlsProps = Pick<ClubMonth, 'period' | 'names' | 'unavailable'> & {
  management: NonNullable<ClubMonth['management']>
  refresh: () => Promise<void>
}

function HostControls({ period, names, management, unavailable, refresh }: HostControlsProps) {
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
                  <span className="min-w-0 break-words text-white">{name}</span>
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
