'use client'

import { useEffect, useRef } from 'react'

/** Keep long lists inside the available viewport without trapping the page on small screens. */
export function ScrollRegion({ children, label, className = '', bottomSpace = 32 }: {
  children: React.ReactNode
  label: string
  className?: string
  bottomSpace?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const top = element.getBoundingClientRect().top + window.scrollY
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight
        // If forms already occupy the screen, retain a useful list and let the page scroll.
        element.style.maxHeight = `${Math.max(160, viewportHeight - top - bottomSpace)}px`
      })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(document.body)
    if (element.parentElement) observer.observe(element.parentElement)
    window.addEventListener('resize', measure)
    window.visualViewport?.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
      cancelAnimationFrame(frame)
    }
  }, [bottomSpace])

  return <div ref={ref} role="region" aria-label={label} tabIndex={0}
    className={`scroll-region min-w-0 max-w-full overflow-auto rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-mantis-600 ${className}`}
    style={{ maxHeight: 'max(160px, calc(100dvh - 20rem))' }}>
    {children}
  </div>
}
