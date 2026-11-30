'use client'

import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { ReactNode, useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  children: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
}

let openModalCount = 0
let originalBodyOverflow = ''

export function Modal({ isOpen, onClose, title, children, size = 'md' }: ModalProps) {
  const [mounted, setMounted] = useState(false)
  const titleId = useId()

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!isOpen) return

    if (openModalCount === 0) {
      originalBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    openModalCount += 1

    return () => {
      openModalCount -= 1
      if (openModalCount === 0) document.body.style.overflow = originalBodyOverflow
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [isOpen, onClose])

  const sizes = {
    sm: 'max-w-md w-full',
    md: 'max-w-lg w-full',
    lg: 'max-w-2xl w-full',
    xl: 'max-w-4xl w-full',
    full: 'max-w-[95vw] w-full',
  }

  // Don't render on server, and use portal to render at document.body level
  if (!mounted) return null

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            data-lenis-prevent
            className="fixed inset-0 z-[100] bg-dark-950/80 backdrop-blur-sm"
          />

          {/* Modal container - fixed to viewport center */}
          <div data-lenis-prevent className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 pointer-events-none">
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.2 }}
              className={cn(
                'relative min-w-0 w-full glass rounded-2xl shadow-2xl overflow-hidden flex flex-col pointer-events-auto max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]',
                size === 'full' && 'h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)]',
                sizes[size]
              )}
            >
              {/* Header */}
              {title && (
                <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 flex-shrink-0">
                  <h2 id={titleId} className="min-w-0 break-words font-display text-lg sm:text-xl font-semibold text-white pr-2">
                    {title}
                  </h2>
                  <button
                    type="button"
                    aria-label="Close dialog"
                    onClick={onClose}
                    className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              )}

              {/* Close button when no title */}
              {!title && (
                <button
                  type="button"
                  aria-label="Close dialog"
                  onClick={onClose}
                  className="absolute top-4 right-4 z-10 p-2 rounded-full bg-dark-900/50 text-white/60 hover:text-white hover:bg-dark-900 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              )}

              {/* Content */}
              <div data-lenis-prevent className="min-h-0 min-w-0 p-4 sm:p-6 overflow-y-auto overscroll-contain flex-1 [-webkit-overflow-scrolling:touch]">
                {children}
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )

  return createPortal(modalContent, document.body)
}
