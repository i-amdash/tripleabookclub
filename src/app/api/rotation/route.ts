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

export async function GET() {
  const viewer = (await auth())?.user?.id
  if (!viewer) return respond({ error: 'Please sign in.' }, 401)
  try {
    const db = adminClient()
    const { data, error } = await db.rpc('club_rotation', { viewer })
    if (error?.code === '42501') return respond({ error: 'Active membership required.' }, 403)
    if (error) throw error
    const months = await Promise.all((data as HostPlan[]).map(async plan => {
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
    return respond(months)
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
