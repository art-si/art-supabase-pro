import { getMediaKindFromMime } from '@/utils/file/accept'
import type { ArtTiptapMediaKind } from './types'

const ABSOLUTE_PROTOCOL_PATTERN = /^[a-z][a-z\d+.-]*:/i

export function getEditorMediaKind(file: { name?: string; type?: string }): ArtTiptapMediaKind {
  const kind = getMediaKindFromMime(file.type)
  if (kind) return kind
  const name = file.name ?? ''
  if (/\.(gif|jpe?g|png|svg|webp)$/i.test(name)) return 'image'
  if (/\.(mp4|ogg|webm)$/i.test(name)) return 'video'
  if (/\.(mp3|wav|m4a)$/i.test(name)) return 'audio'
  return 'file'
}

export function normalizeEditorUrl(rawValue: string, allowedProtocols: string[]): string {
  const value = rawValue.trim()
  if (!value) return ''
  if (value.startsWith('/') || value.startsWith('#')) return value

  const candidate = ABSOLUTE_PROTOCOL_PATTERN.test(value) ? value : `https://${value}`

  try {
    const parsedUrl = new URL(candidate)
    return allowedProtocols.includes(parsedUrl.protocol) ? parsedUrl.href : ''
  } catch {
    return ''
  }
}
