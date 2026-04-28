export type VbaNodeType = "module" | "class" | "form" | "excel" | "ribbon"

export interface VbaDocumentMeta {
  id: string
  name: string
  displayName?: string
  type: VbaNodeType
  path: string
  lazy: boolean
  sourceStreamPath?: string
  attributeBlock?: string
}

export interface VbaDocument extends VbaDocumentMeta {
  content: string
  version: number
  updatedAt: number
}

export interface VbaProject {
  id: string
  name: string
  sourceFileName: string
  workbookName: string
  modules: VbaDocumentMeta[]
  classes: VbaDocumentMeta[]
  forms: VbaDocumentMeta[]
  excelObjects: VbaDocumentMeta[]
  ribbon?: VbaDocumentMeta
}

export interface FileSession {
  project: VbaProject
  documents: Record<string, VbaDocument>
  filePath?: string
  backups: Array<{
    timestamp: number
    reason: string
    snapshot: Record<string, VbaDocument>
  }>
}

export interface SavePreview {
  changedFiles: Array<{
    id: string
    name: string
    diffSummary: string
    nextVersion: number
  }>
  warnings: string[]
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: number
  attachments?: Array<{
    id: string
    name: string
    type: string
  }>
}

