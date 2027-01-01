'use client'

import { useState, useEffect } from 'react'
import { BookOpen, BookMarked } from 'lucide-react'
import { Book } from '@/types/database.types'
import { useSupabase } from '@/hooks'
import { Tabs, TabPanel, BookCard, BookCardSkeleton } from '@/components/ui'
import { BookDetailModal } from './BookDetailModal'

const tabs = [
  { id: 'fiction', label: 'Fiction', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'non-fiction', label: 'Non-Fiction', icon: <BookMarked className="w-4 h-4" /> },
]

export function BooksPageContent() {
  const [activeTab, setActiveTab] = useState('fiction')
  const [books, setBooks] = useState<Book[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedBook, setSelectedBook] = useState<Book | null>(null)
  const supabase = useSupabase()

  useEffect(() => {
    let current = true
    setLoading(true)
    supabase.from('books').select('*').eq('category', activeTab).eq('is_selected', true)
      .order('year', { ascending: false }).order('month', { ascending: false })
      .then(({ data }) => {
        if (current) {
          setBooks(data || [])
          setLoading(false)
        }
      })
    return () => { current = false }
  }, [activeTab, supabase])

  return (
    <section className="section-padding pt-0">
      <div className="container-main">
        <div className="mb-12 flex">
          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
        </div>
        {tabs.map(tab => (
          <TabPanel key={tab.id} value={tab.id} activeValue={activeTab}>
            <BooksGrid books={books} loading={loading} onBookClick={setSelectedBook} category={tab.id} />
          </TabPanel>
        ))}
      </div>

      <BookDetailModal selectedBook={selectedBook} onClose={() => setSelectedBook(null)} />
    </section>
  )
}

interface BooksGridProps {
  books: Book[]
  loading: boolean
  onBookClick: (book: Book) => void
  category: string
}

function BooksGrid({ books, loading, onBookClick, category }: BooksGridProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <BookCardSkeleton key={i} />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-16">
      {/* Books Grid */}
      {books.length === 0 ? (
        <div className="text-center py-16 card">
          <div className="text-6xl mb-4">📚</div>
          <h4 className="text-xl font-semibold text-white mb-2">
            No Books Yet
          </h4>
          <p className="text-white/60">
            {category === 'fiction'
              ? 'Our first fiction read is coming soon!'
              : 'Our first non-fiction read is coming soon!'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {books.map((book) => (
            <div key={book.id}>
              <BookCard book={book} showMonthBadge onClick={() => onBookClick(book)} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
