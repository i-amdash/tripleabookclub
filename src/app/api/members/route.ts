import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { createClient } from '@supabase/supabase-js'

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing Supabase environment variables')
  }
  
  return createClient(supabaseUrl, supabaseServiceKey)
}

// GET - Fetch members (public for display, full list for admins)
export async function GET() {
  try {
    const session = await auth()
    const canSeeArchived = session?.user?.role === 'admin' || session?.user?.role === 'super_admin'
    const supabase = getSupabaseAdmin()

    let query = supabase
      .from('members')
      .select('*')
      .order('order_index', { ascending: true })

    if (!canSeeArchived) {
      query = query.eq('is_visible', true).eq('is_archived', false)
    }

    const { data, error } = await query

    if (error) {
      console.error('Members fetch error:', error)
      return NextResponse.json(
        { error: 'Failed to fetch members' },
        { status: 500 }
      )
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// POST - Create a new member (admin only)
export async function POST(request: Request) {
  try {
    const session = await auth()
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (session.user.role !== 'super_admin' && session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { name, role, bio, image_url, social_links, order_index, is_visible } = body

    if (!name) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()

    // Get max order index if not provided
    let finalOrderIndex = order_index
    if (finalOrderIndex === undefined) {
      const { data: existingMembers } = await supabase
        .from('members')
        .select('order_index')
        .order('order_index', { ascending: false })
        .limit(1)

      finalOrderIndex = (existingMembers?.[0]?.order_index || 0) + 1
    }

    const { data, error } = await supabase
      .from('members')
      .insert({
        name: name.trim(),
        role: role?.trim() || null,
        bio: bio?.trim() || null,
        image_url: image_url?.trim() || null,
        social_links: social_links || null,
        order_index: finalOrderIndex,
        is_visible: is_visible ?? true,
        is_archived: false,
      })
      .select()

    if (error) {
      console.error('Member creation error:', error)
      return NextResponse.json(
        { error: 'Failed to create member', details: error.message },
        { status: 500 }
      )
    }

    return NextResponse.json(data?.[0] || data)
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// PUT - Update a member (admin only)
export async function PUT(request: Request) {
  try {
    const session = await auth()
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (session.user.role !== 'super_admin' && session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const { id, ...updateData } = body

    if (!id) {
      return NextResponse.json(
        { error: 'Member ID is required' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()

    const archiveState = typeof updateData.is_archived === 'boolean'
      ? updateData.is_archived
      : null
    let existingMember: { profile_id: string | null; is_archived: boolean } | null = null

    if (archiveState !== null) {
      const { data: member, error: memberLookupError } = await supabase
        .from('members')
        .select('profile_id, is_archived')
        .eq('id', id)
        .maybeSingle()

      if (memberLookupError) {
        console.error('Member archive lookup error:', memberLookupError)
        return NextResponse.json({ error: 'Failed to update member' }, { status: 500 })
      }

      if (!member) {
        return NextResponse.json({ error: 'Member not found' }, { status: 404 })
      }

      existingMember = member

      if (archiveState && existingMember.profile_id === session.user.id) {
        return NextResponse.json(
          { error: 'You cannot archive your own account' },
          { status: 400 }
        )
      }
    }

    const { data, error } = await supabase
      .from('members')
      .update(updateData)
      .eq('id', id)
      .select()

    if (error) {
      console.error('Member update error:', error)
      return NextResponse.json(
        { error: 'Failed to update member', details: error.message },
        { status: 500 }
      )
    }

    if (!data || data.length === 0) {
      return NextResponse.json(
        { error: 'Member not found' },
        { status: 404 }
      )
    }

    if (archiveState !== null && existingMember?.profile_id) {
      const { error: profileUpdateError } = await supabase
        .from('profiles')
        .update({ is_active: !archiveState })
        .eq('id', existingMember.profile_id)

      if (profileUpdateError) {
        console.error('Linked profile archive sync error:', profileUpdateError)
        await supabase
          .from('members')
          .update({ is_archived: existingMember.is_archived })
          .eq('id', id)

        return NextResponse.json(
          { error: 'Failed to sync the linked user account. No archive change was kept.' },
          { status: 500 }
        )
      }
    }

    return NextResponse.json(data[0])
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// DELETE - Delete a member (admin only)
export async function DELETE(request: Request) {
  try {
    const session = await auth()
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    if (session.user.role !== 'super_admin' && session.user.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      )
    }

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    if (!id) {
      return NextResponse.json(
        { error: 'Member ID is required' },
        { status: 400 }
      )
    }

    const supabase = getSupabaseAdmin()

    const { error } = await supabase
      .from('members')
      .delete()
      .eq('id', id)

    if (error) {
      console.error('Member deletion error:', error)
      return NextResponse.json(
        { error: 'Failed to delete member' },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
