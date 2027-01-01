'use client'

import { useState, useEffect } from 'react'
import { BookOpen, BookMarked, User, Calendar } from 'lucide-react'
import Image from 'next/image'
import { Book, Suggestion } from '@/types/database.types'
import { useAuth, useSupabase } from '@/hooks'
import { Tabs, TabPanel, BookCard, BookCardSkeleton, Modal } from '@/components/ui'
import { MonthlyHosts } from './MonthlyHosts'
import { getMonthName } from '@/lib/utils'

const tabs = [
  { id: 'fiction', label: 'Fiction', icon: <BookOpen className="w-4 h-4" /> },
  { id: 'non-fiction', label: 'Non-Fiction', icon: <BookMarked className="w-4 h-4" /> },
]

export function BooksPageContent() {
  const [activeTab, setActiveTab] = useState('fiction')
  const [books, setBooks] = useState<Book[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedBook, setSelectedBook] = useState<Book | Suggestion | null>(null)
  const { session } = useAuth()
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
        {session?.user?.id && (
          <MonthlyHosts key={session.user.id} viewer={session.user.id} onBookClick={setSelectedBook} />
        )}
        <div className="mb-12 flex">
          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
        </div>
        {tabs.map(tab => (
          <TabPanel key={tab.id} value={tab.id} activeValue={activeTab}>
            <BooksGrid books={books} loading={loading} onBookClick={setSelectedBook} category={tab.id} />
          </TabPanel>
        ))}
      </div>

      {/* Book Detail Modal */}
      <Modal
        isOpen={!!selectedBook}
        onClose={() => setSelectedBook(null)}
        title=""
        size="lg"
      >
        {selectedBook && (
          <div className="flex flex-col gap-6 max-h-[80vh] overflow-y-auto">
            {/* Mobile: Horizontal layout with small cover */}
            <div className="flex gap-4 md:hidden">
              {/* Small Book Cover */}
              <div className="flex-shrink-0 w-24">
                <div className="relative aspect-[3/4] rounded-lg overflow-hidden shadow-lg">
                  {selectedBook.image_url ? (
                    <Image
                      src={selectedBook.image_url}
                      alt={selectedBook.title}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-br from-primary-600 to-primary-800 flex items-center justify-center">
                      <BookOpen className="w-8 h-8 text-white/40" />
                    </div>
                  )}
                </div>
              </div>
              
              {/* Title and meta */}
              <div className="flex-1 min-w-0">
                <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded-full mb-2 ${
                  selectedBook.category === 'fiction'
                    ? 'bg-primary-500/20 text-primary-400'
                    : 'bg-accent-500/20 text-accent-400'
                }`}>
                  {selectedBook.category === 'fiction' ? 'Fiction' : 'Non-Fiction'}
                </span>
                <h2 className="text-lg font-display font-bold text-white leading-tight mb-2">
                  {selectedBook.title}
                </h2>
                <div className="flex items-center gap-1.5 text-white/60 text-sm mb-1">
                  <User className="w-3.5 h-3.5" />
                  <span className="truncate">{selectedBook.author}</span>
                </div>
                <div className="flex items-center gap-1.5 text-white/60 text-sm">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{getMonthName(selectedBook.month)} {selectedBook.year}</span>
                </div>
              </div>
            </div>

            {/* Mobile: Synopsis */}
            <div className="md:hidden">
              <h4 className="text-sm font-semibold text-white/80 mb-2">Synopsis</h4>
              <p className="text-white/60 text-sm leading-relaxed">
                {selectedBook.synopsis || 'No synopsis available.'}
              </p>
            </div>

            {/* Desktop: Original layout */}
            <div className="hidden md:flex md:flex-row gap-8">
              {/* Book Cover */}
              <div className="flex-shrink-0 w-64">
                <div className="relative aspect-[3/4] rounded-xl overflow-hidden shadow-xl">
                  {selectedBook.image_url ? (
                    <Image
                      src={selectedBook.image_url}
                      alt={selectedBook.title}
                      fill
                      className="object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-br from-primary-600 to-primary-800 flex items-center justify-center">
                      <BookOpen className="w-16 h-16 text-white/40" />
                    </div>
                  )}
                </div>
              </div>

              {/* Book Details */}
              <div className="flex-1 space-y-4">
                <div>
                  <span className={`inline-block px-3 py-1 text-xs font-medium rounded-full mb-3 ${
                    selectedBook.category === 'fiction'
                      ? 'bg-primary-500/20 text-primary-400'
                      : 'bg-accent-500/20 text-accent-400'
                  }`}>
                    {selectedBook.category === 'fiction' ? 'Fiction' : 'Non-Fiction'}
                  </span>
                  <h2 className="text-2xl md:text-3xl font-display font-bold text-white">
                    {selectedBook.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2 text-white/60">
                  <User className="w-4 h-4" />
                  <span>{selectedBook.author}</span>
                </div>

                <div className="flex items-center gap-2 text-white/60">
                  <Calendar className="w-4 h-4" />
                  <span>{getMonthName(selectedBook.month)} {selectedBook.year}</span>
                </div>

                <div className="pt-4 border-t border-white/10">
                  <h4 className="text-sm font-semibold text-white/80 mb-2">Synopsis</h4>
                  <p className="text-white/60 leading-relaxed">
                    {selectedBook.synopsis || 'No synopsis available.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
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
