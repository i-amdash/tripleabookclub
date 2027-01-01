import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { MonthlyHosts } from '@/components/books/MonthlyHosts'
import { PageHeader } from '@/components/ui'

export const metadata = {
  title: 'Monthly Hosts',
  robots: { index: false, follow: false },
}

export default async function MonthlyHostsPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/auth/login?callbackUrl=/monthly-hosts')

  return (
    <div className="page-enter">
      <PageHeader
        title="Monthly Hosts"
        description="Each month, three members shortlist books, choose a meet-up venue and decide where to hold the vote. Everyone else votes."
      />
      <div className="container-main pb-20">
        <MonthlyHosts key={session.user.id} viewer={session.user.id} />
      </div>
    </div>
  )
}
