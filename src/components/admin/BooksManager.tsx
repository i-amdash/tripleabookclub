'use client'

import { useState, useEffect } from 'react'
import { Plus, Edit2, Trash2, BookOpen } from 'lucide-react'
import { Book, BookCategory } from '@/types/database.types'
import { Button, Modal, Input, Textarea, Skeleton, CloudinaryUpload } from '@/components/ui'
import { getMonthName } from '@/lib/utils'
import toast from 'react-hot-toast'

export function BooksManager() {
  const [books, setBooks] = useState<Book[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingBook, setEditingBook] = useState<Book | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    fetchBooks()
  }, [])

  const fetchBooks = async () => {
    try {
      const response = await fetch('/api/books')
      if (!response.ok) throw new Error('Failed to fetch')
      const data = await response.json()
      setBooks(data || [])
    } catch (error) {
      console.error('Error fetching books:', error)
      toast.error('Failed to load books')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this book?')) return

    try {
      const response = await fetch(`/api/books?id=${id}`, {
        method: 'DELETE',
      })

      if (!response.ok) throw new Error('Failed to delete')

      setBooks(books.filter((b) => b.id !== id))
      toast.success('Book deleted')
    } catch (error) {
      toast.error('Failed to delete book')
    }
  }

  const handleEdit = (book: Book) => {
    setEditingBook(book)
    setShowModal(true)
  }

  const handleAdd = () => {
    setEditingBook(null)
    setShowModal(true)
  }

  const handleSubmit = async (formData: {
    title: string
    author: string
    synopsis: string
    image_url: string | null
    category: BookCategory
    month: number
    year: number
  }) => {
    setIsSubmitting(true)

    try {
      if (editingBook) {
        const response = await fetch('/api/books', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: editingBook.id, ...formData }),
        })

        if (!response.ok) throw new Error('Failed to update')

        const updatedBook = await response.json()
        setBooks(books.map((b) => (b.id === editingBook.id ? updatedBook : b)))
        toast.success('Book updated')
      } else {
        const response = await fetch('/api/books', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...formData, is_selected: true }),
        })

        if (!response.ok) throw new Error('Failed to create')

        const newBook = await response.json()
        setBooks([newBook, ...books])
        toast.success('Book added')
      }

      setShowModal(false)
    } catch (error) {
      toast.error('Failed to save book')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold text-white">Manage Books</h2>
        <Button onClick={handleAdd} leftIcon={<Plus className="w-4 h-4" />}>
          Add Book
        </Button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="text-center py-12 card">
          <BookOpen className="w-12 h-12 text-white/20 mx-auto mb-4" />
          <p className="text-white/60">No books yet. Add your first book!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {books.map((book) => (
            <div key={book.id} className="card flex flex-col h-full">
              <div className="w-full aspect-[3/4] rounded-lg overflow-hidden bg-white/5">
                {book.image_url ? (
                  <img
                    src={book.image_url}
                    alt={book.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <BookOpen className="w-6 h-6 text-white/20" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 mt-4">
                <h3 className="font-semibold text-white truncate mb-1">{book.title}</h3>
                <p className="text-sm text-white/60 truncate">{book.author}</p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span
                    className={`px-2 py-0.5 text-xs rounded-full ${
                      book.category === 'fiction'
                        ? 'bg-primary-500/20 text-primary-400'
                        : 'bg-accent-500/20 text-accent-400'
                    }`}
                  >
                    {book.category}
                  </span>
                  <span className="text-xs text-white/40">
                    {getMonthName(book.month)} {book.year}
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleEdit(book)}
                  className="p-2 rounded-lg hover:bg-white/10 text-white/60 hover:text-white transition-colors"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(book.id)}
                  className="p-2 rounded-lg hover:bg-red-500/10 text-white/60 hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingBook ? 'Edit Book' : 'Add Book'}
        size="lg"
      >
        <BookForm
          book={editingBook}
          onSubmit={handleSubmit}
          onCancel={() => setShowModal(false)}
          isSubmitting={isSubmitting}
        />
      </Modal>
    </div>
  )
}

interface BookFormProps {
  book: Book | null
  onSubmit: (data: {
    title: string
    author: string
    synopsis: string
    image_url: string | null
    category: BookCategory
    month: number
    year: number
  }) => Promise<void>
  onCancel: () => void
  isSubmitting: boolean
}

function BookForm({ book, onSubmit, onCancel, isSubmitting }: BookFormProps) {
  const [title, setTitle] = useState(book?.title || '')
  const [author, setAuthor] = useState(book?.author || '')
  const [synopsis, setSynopsis] = useState(book?.synopsis || '')
  const [imageUrl, setImageUrl] = useState(book?.image_url || '')
  const [category, setCategory] = useState<'fiction' | 'non-fiction'>(book?.category || 'fiction')
  const [month, setMonth] = useState(book?.month || new Date().getMonth() + 1)
  const [year, setYear] = useState(book?.year || new Date().getFullYear())

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!title.trim() || !author.trim() || !synopsis.trim()) {
      toast.error('Please fill in all required fields')
      return
    }

    onSubmit({
      title: title.trim(),
      author: author.trim(),
      synopsis: synopsis.trim(),
      image_url: imageUrl.trim() || null,
      category,
      month,
      year,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Input
        label="Title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Book title"
      />

      <Input
        label="Author"
        value={author}
        onChange={(e) => setAuthor(e.target.value)}
        placeholder="Author name"
      />

      <Textarea
        label="Synopsis"
        value={synopsis}
        onChange={(e) => setSynopsis(e.target.value)}
        placeholder="Brief description of the book"
      />

      <CloudinaryUpload
        label="Cover Image"
        value={imageUrl}
        onChange={setImageUrl}
        resourceType="image"
        folder="tripleabookclub/books"
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="label-text">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'fiction' | 'non-fiction')}
            className="input-field"
          >
            <option value="fiction">Fiction</option>
            <option value="non-fiction">Non-Fiction</option>
          </select>
        </div>

        <div>
          <label className="label-text">Month</label>
          <select
            value={month}
            onChange={(e) => setMonth(parseInt(e.target.value))}
            className="input-field"
          >
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {getMonthName(i + 1)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label-text">Year</label>
          <Input
            type="number"
            value={year}
            onChange={(e) => setYear(parseInt(e.target.value))}
            min={2020}
            max={2030}
          />
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-white/10">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isSubmitting}>
          {book ? 'Update' : 'Add'} Book
        </Button>
      </div>
    </form>
  )
}
