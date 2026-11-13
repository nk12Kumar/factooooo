import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { randomUUID } from 'node:crypto'

/**
 * Photos attached to a completion.
 *
 * Images are copied into the data directory rather than referenced where they were found: a photo on
 * a USB stick or a Downloads folder is gone the moment someone tidies up, and a record that points at
 * a missing file is worse than one with no photo at all.
 */

const ALLOWED = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.bmp'])

export function photosDir(dataDir: string): string {
  const dir = join(dataDir, 'photos')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

export interface StoredPhoto {
  ok: boolean
  path?: string
  error?: string
}

/** Copy `source` into the data directory under a name that cannot collide. */
export function storePhoto(dataDir: string, source: string): StoredPhoto {
  if (!existsSync(source)) return { ok: false, error: 'That file no longer exists.' }

  const ext = extname(source).toLowerCase()
  if (!ALLOWED.has(ext)) {
    return { ok: false, error: 'Only images can be attached (jpg, png, webp, heic, bmp).' }
  }
  // A 60 MB photo is refused: the point is evidence, not a gallery, and every backup carries it.
  const size = statSync(source).size
  if (size > 15 * 1024 * 1024) {
    return { ok: false, error: 'That image is larger than 15 MB — please use a smaller photo.' }
  }

  try {
    const target = join(photosDir(dataDir), `${randomUUID()}${ext}`)
    copyFileSync(source, target)
    return { ok: true, path: target }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/**
 * Only files inside our own photos folder may be opened, so a crafted path cannot turn the app into
 * a way to launch anything on the machine.
 */
export function isOwnPhoto(dataDir: string, candidate: string): boolean {
  const root = normalize(photosDir(dataDir)) + sep
  const path = normalize(candidate)
  return path.startsWith(root) && existsSync(path)
}
