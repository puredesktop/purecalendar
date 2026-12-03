import { useEffect, useSyncExternalStore } from 'react'
import { useCompactInRoom } from './useCompactInRoom'
import {
  MOBILE_MEDIA_QUERY,
  applyMobileEmbedAttribute,
  isMobileEmbed,
  isNarrowViewport,
} from '../lib/mobileLayout'

function subscribeNarrow(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined
  const query = window.matchMedia(MOBILE_MEDIA_QUERY)
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}

export interface MobileLayout {
  /** Opened with the shared `?embed=mobile` contract (inside PureMobile). */
  embed: boolean
  /** The window is 640px wide or less. */
  narrow: boolean
  /** Use the phone layout. Never while held in a page: the compact agenda has its own look. */
  mobile: boolean
}

export function useMobileLayout(): MobileLayout {
  const compact = useCompactInRoom()
  const embed = isMobileEmbed()
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrowViewport, () => false)
  useEffect(() => {
    applyMobileEmbedAttribute(document.documentElement, embed)
  }, [embed])
  return { embed, narrow, mobile: !compact && (embed || narrow) }
}
