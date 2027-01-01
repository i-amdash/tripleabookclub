import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { auth } from '@/lib/auth'
import { hostActions, HostPlan, periodParts } from '@/lib/rotation'

export const dynamic = 'force-dynamic'

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

// Only look up the two teams already authorised by club_rotation. UUIDs are
// kept server-side, and duplicate display names never serve as lookup keys.
async function loadPortraits(db: ReturnType<typeof adminClient>, plans: HostPlan[]) {
  const portraits = new Map<string, (string | null)[]>()
  const periods = plans.filter(plan => plan.names.length === 3).map(plan => plan.period)
  if (!periods.length) return portraits
  // The original rotation schema has no revision column. Only the admin
  // controls migration supplies a revision for comparison.
  const hosts = db.from('monthly_hosts')
  const query = plans.some(plan => plan.management)
    ? hosts.select('period, hosts, revision')
    : hosts.select('period, hosts')
  const { data: teams, error } = await query.in('period', periods)
  if (error) throw error
  const ids = Array.from(new Set<string>(teams.flatMap(team => team.hosts)))
  if (!ids.length) return portraits

  const [profiles, members] = await Promise.all([
    db.from('profiles').select('id, full_name, avatar_url').in('id', ids).eq('is_active', true),
    db.from('members').select('profile_id, image_url, is_visible, is_archived').in('profile_id', ids),
  ])
  if (profiles.error || members.error) throw profiles.error || members.error

  for (const plan of plans) {
    const team = teams.find(row => row.period === plan.period)
    if (!team || !plan.names.length) continue
    if (plan.management && (!('revision' in team) || plan.management.revision !== team.revision)) continue
    portraits.set(plan.period, plan.names.map((name, index) => {
      const id = team.hosts[index]
      const profile = profiles.data.find(row => row.id === id)
      // A simultaneous reshuffle or an archived seat must not show a mismatched face.
      if (!profile || profile.full_name?.trim() !== name || name === 'Host unavailable') return null
      const member = members.data.find(row => row.profile_id === id)
      if (member && (!member.is_visible || member.is_archived)) return null
      const url = member?.image_url?.trim() || profile.avatar_url?.trim()
      return url && /^https:\/\//i.test(url) ? url : null
    }))
  }
  return portraits
}

export async function GET() {
  const viewer = (await auth())?.user?.id
  if (!viewer) return respond({ error: 'Please sign in.' }, 401)
  try {
    const db = adminClient()
    const { data, error } = await db.rpc('club_rotation', { viewer })
    if (error?.code === '42501') return respond({ error: 'Active membership required.' }, 403)
    if (error) throw error
    const plans = data as HostPlan[]
    // A photo lookup failure should never prevent nominations or voting.
    const portraitLookup = loadPortraits(db, plans).catch(error => {
      console.error('Host portraits unavailable', error)
      return undefined
    })
    const months = await Promise.all(plans.map(async plan => {
      if (!plan.nominations && !plan.voting) return { ...plan, suggestions: [], userVotes: [] }
      const { month, year } = periodParts(plan.period)
      const { data: suggestions, error } = await db.from('suggestions')
        .select('id,title,author,synopsis,image_url,category,month,year,vote_count,user_id,created_at')
        .match({ year, month, category: 'fiction' }).order('vote_count', { ascending: false })
      if (error) throw error
      const userVotes: string[] = []
      if (plan.voting && !plan.isHost && suggestions.length) {
        const votes = await db.from('votes').select('suggestion_id')
          .eq('user_id', viewer).in('suggestion_id', suggestions.map(s => s.id))
        if (votes.error) throw votes.error
        userVotes.push(...votes.data.map(v => v.suggestion_id))
      }
      return { ...plan, suggestions, userVotes }
    }))
    const portraits = await portraitLookup
    return respond(months.map(month => ({ ...month, portraits: portraits?.get(month.period) })))
  } catch (error) {
    console.error('Rotation unavailable', error)
    return respond({ error: 'Monthly hosts are unavailable. Please try again.' }, 503)
  }
}

function validPeriod(value: unknown) {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(value)
}

export async function POST(request: Request) {
  const viewer = (await auth())?.user?.id
  if (!viewer) return respond({ error: 'Please sign in.' }, 401)
  const body = await request.json().catch(() => null)
  if (!body || !validPeriod(body.period) || !hostActions.includes(body.action)
    || !Number.isInteger(body.revision) || body.revision < 1 || body.revision > 2147483647
    || (body.action === 'replace' ? ![1, 2, 3].includes(body.slot) : body.slot !== undefined)) {
    return respond({ error: 'Check the month, selection and action.' }, 400)
  }

  // The database checks the current role, even if a session predates a role change.
  const { error } = await adminClient().rpc('manage_club_hosts', {
    viewer, target: body.period, action: body.action,
    expected_revision: body.revision, slot: body.slot ?? null,
  })
  if (error?.code === '42501') return respond({ error: 'Administrator access required.' }, 403)
  if (error?.code === 'P0001') return respond({ error: error.message }, 409)
  if (error) return respond({ error: 'Could not update this team.' }, 500)
  return respond({ success: true })
}

export async function PATCH(request: Request) {
  const viewer = (await auth())?.user?.id
  if (!viewer) return respond({ error: 'Please sign in.' }, 401)
  const body = await request.json().catch(() => null)
  if (!body || !validPeriod(body.period)
    || !['website', 'whatsapp'].includes(body.channel)
    || typeof body.venue !== 'string' || body.venue.length > 200) {
    return respond({ error: 'Check the month, venue and voting channel.' }, 400)
  }
  const { error } = await adminClient().rpc('save_host_plan', {
    viewer, target: body.period, method: body.channel, location: body.venue,
  })
  if (error?.code === '42501') return respond({ error: 'Only the selected hosts can edit this plan.' }, 403)
  if (error?.code === 'P0001') return respond({ error: error.message }, 409)
  if (error) return respond({ error: 'Could not save the plan.' }, 500)
  return respond({ success: true })
}
