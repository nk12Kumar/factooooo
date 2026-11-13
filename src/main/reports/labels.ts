import type { AssetRow } from '../../shared/types'

/**
 * Machine labels: tag, name and line, laid out to be cut out and stuck on the machine.
 *
 * Deliberately plain black on white with a large tag. A label's job is to survive a dirty workshop and
 * tell someone which row of the app they are standing in front of — not to look like a product shot.
 */

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function buildLabelSheet(assets: AssetRow[], plantName = 'Factooooo'): string {
  const labels = assets
    .map(
      (a) => `
      <div class="label">
        <div class="tag">${esc(a.tag)}</div>
        <div class="name">${esc(a.name)}</div>
        <div class="meta">${esc(a.line)} · ${esc(a.criticality)} criticality</div>
      </div>`
    )
    .join('')

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Machine labels</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0b0f12; margin: 0; }
  h1 { font-size: 14px; margin: 0 0 2px; }
  p.hint { font-size: 9px; color: #5b666f; margin: 0 0 10px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
  .label { border: 1.5px solid #0b0f12; border-radius: 3px; padding: 8px 10px; min-height: 30mm; }
  .tag { font-family: Consolas, monospace; font-size: 26px; font-weight: 700; letter-spacing: 0.04em; line-height: 1; }
  .name { font-size: 11px; font-weight: 600; margin-top: 5px; }
  .meta { font-size: 8.5px; color: #4a545e; margin-top: 3px; text-transform: capitalize; }
</style></head>
<body>
  <h1>Machine labels — ${esc(plantName)}</h1>
  <p class="hint">Cut along the boxes and stick one on each machine. The tag is the same code the app searches for.</p>
  <div class="grid">${labels}</div>
</body></html>`
}
