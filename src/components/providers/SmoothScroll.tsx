'use client'

import { useEffect, useRef, ReactNode } from 'react'
import Lenis from 'lenis'
import { usePathname } from 'next/navigation'

interface SmoothScrollProps {
  children: ReactNode
}

export function SmoothScroll({ children }: SmoothScrollProps) {
  const lenisRef = useRef<Lenis | null>(null)
  const pathname = usePathname()
  const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/')

  useEffect(() => {
    // Admin forms and nested lists should use the browser's native scrolling.
    if (isAdmin) return
    // Initialize Lenis
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      touchMultiplier: 2,
      prevent: (node) => node.tagName === 'TEXTAREA',
    })

    lenisRef.current = lenis

    // RAF loop
    let frameId: number
    let disposed = false
    let removeScrollTriggerListener: (() => void) | undefined
    function raf(time: number) {
      lenis.raf(time)
      frameId = requestAnimationFrame(raf)
    }

    frameId = requestAnimationFrame(raf)

    // Integrate with GSAP ScrollTrigger if available
    const initScrollTrigger = async () => {
      try {
        const gsap = (await import('gsap')).default
        const { ScrollTrigger } = await import('gsap/ScrollTrigger')
        if (disposed) return
        
        gsap.registerPlugin(ScrollTrigger)

        // Update ScrollTrigger on Lenis scroll
        removeScrollTriggerListener = lenis.on('scroll', ScrollTrigger.update)
      } catch (error) {
        // GSAP not available, continue without it
      }
    }

    initScrollTrigger()

    return () => {
      disposed = true
      cancelAnimationFrame(frameId)
      removeScrollTriggerListener?.()
      lenis.destroy()
      lenisRef.current = null
    }
  }, [isAdmin])

  return <>{children}</>
}
