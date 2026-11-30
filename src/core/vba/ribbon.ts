/**
 * Safe, framework-free RibbonX model.
 *
 * The visual designer is intentionally conservative: it only claims ownership
 * of XML produced by this application (marked with MANAGED_MARKER). Existing
 * Office Ribbon customisations are parsed for inspection, but the designer
 * reports unsupported constructs instead of silently rewriting them.
 */

export const RIBBON_MANAGED_MARKER =
  '<!-- Managed by VBA Code. Visual edits can rewrite this customUI part. -->'

export type RibbonSchema = '2006' | '2009'
export type RibbonControlKind = 'button' | 'toggleButton' | 'editBox'

export interface RibbonControl {
  kind: RibbonControlKind
  id: string
  label: string
  /** VBA callback name (`onAction` for buttons/toggles, `onChange` for editBox). */
  callback: string
  imageMso?: string
  size?: 'normal' | 'large'
  screentip?: string
  supertip?: string
  /** Initial text for editBox controls. */
  text?: string
}

export interface RibbonGroup {
  id: string
  label: string
  controls: RibbonControl[]
}

export interface RibbonTab {
  id: string
  label: string
  groups: RibbonGroup[]
}

export interface RibbonDefinition {
  schema: RibbonSchema
  tabs: RibbonTab[]
  /** ZIP path of the customUI part, when read from or written to a package. */
  sourcePath?: string
  /** True when the XML carries our ownership marker. */
  managed: boolean
  /** Constructs the visual designer does not understand. */
  unsupported: string[]
  /** Original XML, kept so the user can inspect or replace it deliberately. */
  rawXml?: string
}

export interface CallbackBlock {
  text: string
  generated: string[]
  skipped: string[]
  warnings: string[]
}

const MAX_TABS = 32
const MAX_GROUPS = 128
const MAX_CONTROLS = 512
const MAX_XML_BYTES = 2 * 1024 * 1024

export class RibbonXmlError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RibbonXmlError'
  }
}

function attr(source: string, name: string): string | undefined {
  const pattern = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  const match = pattern.exec(source)
  if (!match) return undefined
  return decodeXml(match[1] ?? match[2] ?? '')
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCharCode(Number.parseInt(code, 16))
    )
    .replace(/&amp;/g, '&')
}

export function ribbonXmlBytes(xml: string): number {
  return new TextEncoder().encode(xml).length
}

export function validateRibbonDefinition(definition: RibbonDefinition): void {
  if (!Array.isArray(definition.tabs) || definition.tabs.length > MAX_TABS) {
    throw new RibbonXmlError(`Demasiados separadores Ribbon (limite ${MAX_TABS}).`)
  }
  let groups = 0
  let controls = 0
  for (const tab of definition.tabs) {
    if (!tab.id.trim() || !tab.label.trim())
      throw new RibbonXmlError('Separador sem id ou etiqueta.')
    groups += tab.groups.length
    for (const group of tab.groups) {
      if (!group.id.trim() || !group.label.trim())
        throw new RibbonXmlError('Grupo sem id ou etiqueta.')
      controls += group.controls.length
      for (const control of group.controls) {
        if (!control.id.trim() || !control.label.trim())
          throw new RibbonXmlError('Controlo sem id ou etiqueta.')
        if (!['button', 'toggleButton', 'editBox'].includes(control.kind)) {
          throw new RibbonXmlError(`Tipo de controlo desconhecido: ${control.kind}.`)
        }
        if (ribbonXmlBytes(control.callback) > 128) {
          throw new RibbonXmlError('Nome de callback demasiado longo.')
        }
      }
    }
  }
  if (groups > MAX_GROUPS) throw new RibbonXmlError(`Demasiados grupos (limite ${MAX_GROUPS}).`)
  if (controls > MAX_CONTROLS)
    throw new RibbonXmlError(`Demasiados controlos (limite ${MAX_CONTROLS}).`)
}

export function buildRibbonXml(definition: RibbonDefinition): string {
  validateRibbonDefinition(definition)
  const namespace =
    definition.schema === '2009'
      ? 'http://schemas.microsoft.com/office/2009/07/customui'
      : 'http://schemas.microsoft.com/office/2006/01/customui'
  const lines = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    RIBBON_MANAGED_MARKER,
    `<customUI xmlns="${namespace}">`,
    '  <ribbon>',
    '    <tabs>'
  ]
  for (const tab of definition.tabs) {
    lines.push(`      <tab id="${escapeXml(tab.id)}" label="${escapeXml(tab.label)}">`)
    for (const group of tab.groups) {
      lines.push(`        <group id="${escapeXml(group.id)}" label="${escapeXml(group.label)}">`)
      for (const control of group.controls) {
        lines.push(`          ${controlXml(control)}`)
      }
      lines.push('        </group>')
    }
    lines.push('      </tab>')
  }
  lines.push('    </tabs>', '  </ribbon>', '</customUI>', '')
  return lines.join('\n')
}

function controlXml(control: RibbonControl): string {
  const attrs = [`id="${escapeXml(control.id)}"`, `label="${escapeXml(control.label)}"`]
  if (control.callback.trim())
    attrs.push(
      `${control.kind === 'editBox' ? 'onChange' : 'onAction'}="${escapeXml(control.callback.trim())}"`
    )
  if (control.imageMso?.trim()) attrs.push(`imageMso="${escapeXml(control.imageMso.trim())}"`)
  if (control.size === 'large') attrs.push('size="large"')
  if (control.screentip?.trim()) attrs.push(`screentip="${escapeXml(control.screentip.trim())}"`)
  if (control.supertip?.trim()) attrs.push(`supertip="${escapeXml(control.supertip.trim())}"`)
  if (control.kind === 'editBox') {
    if (control.text?.trim()) attrs.push(`text="${escapeXml(control.text)}"`)
  }
  return `<${control.kind} ${attrs.join(' ')} />`
}

function unsupportedTags(content: string, allowed: string[]): string[] {
  const found = new Set<string>()
  const pattern = /<([A-Za-z][\w:.-]*)\b/g
  for (const match of content.matchAll(pattern)) {
    const name = match[1]
    if (!allowed.includes(name)) found.add(name)
  }
  return Array.from(found)
}

/**
 * Parses the subset used by the visual designer. It deliberately does not
 * attempt to round-trip unknown Office elements: they are reported as
 * unsupported so the caller can keep the raw XML instead of corrupting it.
 */
export function parseRibbonXml(xml: string, sourcePath?: string): RibbonDefinition {
  if (ribbonXmlBytes(xml) > MAX_XML_BYTES) {
    throw new RibbonXmlError('O customUI.xml excede o limite de 2 MB.')
  }
  const unsupported: string[] = []
  const schema: RibbonSchema = /schemas\.microsoft\.com\/office\/2009\/07\/customui/i.test(xml)
    ? '2009'
    : '2006'
  const managed = xml.includes(RIBBON_MANAGED_MARKER)
  const tabs: RibbonTab[] = []
  const tabsMatch = /<tabs\b[^>]*>([\s\S]*?)<\/tabs>/i.exec(xml)
  if (!tabsMatch) throw new RibbonXmlError('O XML não contém um bloco <tabs> RibbonX.')

  const tabPattern = /<tab\b([^>]*?)>([\s\S]*?)<\/tab>/gi
  for (const selfClosing of tabsMatch[1].matchAll(/<tab\b([^>]*?)\/>/gi)) {
    if (/\bidMso\s*=/.test(selfClosing[1])) {
      unsupported.push('tab com idMso (personalização de separador integrado)')
    }
  }
  for (const tabMatch of tabsMatch[1].matchAll(tabPattern)) {
    const header = tabMatch[1]
    const body = tabMatch[2]
    if (/\bidMso\s*=/.test(header)) {
      unsupported.push('tab com idMso (personalização de separador integrado)')
      continue
    }
    const tab: RibbonTab = {
      id: attr(header, 'id') ?? '',
      label: attr(header, 'label') ?? '',
      groups: []
    }
    if (!tab.id) {
      unsupported.push('separador sem id editável')
      continue
    }
    const groupPattern = /<group\b([^>]*?)>([\s\S]*?)<\/group>/gi
    for (const groupMatch of body.matchAll(groupPattern)) {
      const groupHeader = groupMatch[1]
      const groupBody = groupMatch[2]
      const group: RibbonGroup = {
        id: attr(groupHeader, 'id') ?? '',
        label: attr(groupHeader, 'label') ?? '',
        controls: []
      }
      if (!group.id) {
        unsupported.push(`grupo sem id no separador ${tab.id}`)
        continue
      }
      const unknown = unsupportedTags(groupBody, ['button', 'toggleButton', 'editBox'])
      for (const tag of unknown) unsupported.push(`<${tag}> dentro do grupo ${group.id}`)
      const controlPattern = /<(button|toggleButton|editBox)\b([^>]*?)(\/?)>/gi
      for (const controlMatch of groupBody.matchAll(controlPattern)) {
        const kind = controlMatch[1] as RibbonControlKind
        const header = controlMatch[2]
        const control: RibbonControl = {
          kind,
          id: attr(header, 'id') ?? '',
          label: attr(header, 'label') ?? '',
          callback: attr(header, kind === 'editBox' ? 'onChange' : 'onAction') ?? ''
        }
        if (attr(header, 'imageMso')) control.imageMso = attr(header, 'imageMso')
        const size = attr(header, 'size')
        if (size === 'large' || size === 'normal') control.size = size
        if (attr(header, 'screentip')) control.screentip = attr(header, 'screentip')
        if (attr(header, 'supertip')) control.supertip = attr(header, 'supertip')
        if (kind === 'editBox' && attr(header, 'text')) control.text = attr(header, 'text')
        if (!control.id) {
          unsupported.push(`controlo ${kind} sem id`)
          continue
        }
        group.controls.push(control)
      }
      tab.groups.push(group)
    }
    tabs.push(tab)
  }

  return {
    schema,
    tabs,
    sourcePath,
    managed,
    unsupported,
    rawXml: xml
  }
}

export function createEmptyRibbon(): RibbonDefinition {
  const stamp = Date.now().toString(36)
  return {
    schema: '2006',
    managed: true,
    unsupported: [],
    tabs: [
      {
        id: `tabVbaCode_${stamp}`,
        label: 'VBA Code',
        groups: [
          {
            id: `grpAcoes_${stamp}`,
            label: 'Acções',
            controls: [
              {
                kind: 'button',
                id: `btnExecutar_${stamp}`,
                label: 'Executar',
                callback: 'RibbonExecutar',
                imageMso: 'HappyFace',
                size: 'large'
              }
            ]
          }
        ]
      }
    ]
  }
}

const VBA_IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]{0,30}$/
const DECLARATION = /\b(?:Sub|Function)\s+([A-Za-z][A-Za-z0-9_]*)\s*\(/gi

function callbackSignature(control: RibbonControl): string {
  if (control.kind === 'toggleButton') return `(control As IRibbonControl, pressed As Boolean)`
  if (control.kind === 'editBox') return `(control As IRibbonControl, text As String)`
  return '(control As IRibbonControl)'
}

/**
 * Produces only missing callbacks. Existing declarations anywhere in the
 * project are kept untouched, which avoids overwriting user code during a
 * visual Ribbon edit.
 */
export function generateCallbackBlock(
  definition: RibbonDefinition,
  existingCode: string
): CallbackBlock {
  const declared = new Set<string>()
  for (const match of existingCode.matchAll(DECLARATION)) {
    declared.add(match[1].toLowerCase())
  }
  const generated: string[] = []
  const skipped: string[] = []
  const warnings: string[] = []
  const blocks: string[] = []
  const seen = new Set<string>()

  for (const tab of definition.tabs) {
    for (const group of tab.groups) {
      for (const control of group.controls) {
        const name = control.callback.trim()
        if (!name) continue
        if (!VBA_IDENTIFIER.test(name)) {
          warnings.push(`Callback inválido em "${control.label}": "${name}".`)
          continue
        }
        const key = name.toLowerCase()
        if (seen.has(key)) {
          warnings.push(`Callback repetido: "${name}".`)
          continue
        }
        seen.add(key)
        if (declared.has(key)) {
          skipped.push(name)
          continue
        }
        generated.push(name)
        blocks.push(
          [
            `' ${control.label} (${tab.label} / ${group.label})`,
            `Sub ${name}${callbackSignature(control)}`,
            "    ' TODO: implementar a acção deste controlo.",
            'End Sub'
          ].join('\n')
        )
      }
    }
  }

  if (blocks.length === 0) return { text: '', generated, skipped, warnings }
  return {
    text: [
      "' Callbacks gerados pelo VBA Code para o RibbonX.",
      "' Os nomes fazem parte do contrato do customUI.xml; altere ambos em conjunto.",
      '',
      blocks.join('\n\n'),
      ''
    ].join('\n'),
    generated,
    skipped,
    warnings
  }
}

export function countRibbonControls(definition: RibbonDefinition): number {
  return definition.tabs.reduce(
    (total, tab) =>
      total + tab.groups.reduce((groupTotal, group) => groupTotal + group.controls.length, 0),
    0
  )
}
