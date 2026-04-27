import type {
  FileSession,
  SavePreview,
  VbaDocument,
  VbaDocumentMeta,
  VbaNodeType,
  VbaProject,
} from '../types'
import { parseOfficeFileMain, saveOfficeFileMain } from '../parser/workspace'

const STORAGE_KEY = 'vbacode-local-history'

export class VbaWorkspaceService {
  async parseOfficeFile(file: File): Promise<FileSession> {
    const path = (file as { path?: string }).path

    let fileName = file.name
    if (path) {
      fileName = path.split(/[\\/]/).pop() || file.name
    }

    // Usamos sempre a API web para ler o buffer local (o browser já o tem em memória)
    // Evita chamadas IPC pesadas e erros de caminho na leitura
    const arrayBuffer = await file.arrayBuffer()
    const buffer = new Uint8Array(arrayBuffer)

    const session = await parseOfficeFileMain(buffer, fileName)
    
    // Restaurar o caminho absoluto na sessão para podermos GUARDAR o ficheiro depois
    if (path) {
      session.filePath = path
    }

    return session
  }

  ensureLoaded(session: FileSession, docId: string): VbaDocument | null {
    const doc = session.documents[docId]
    if (!doc) return null
    if (!doc.lazy) return doc
    return { ...doc, lazy: false }
  }

  updateDocument(
    session: FileSession,
    docId: string,
    content: string,
    reason = 'manual edit',
  ): FileSession {
    const current = session.documents[docId]
    if (!current) return session

    const next: VbaDocument = {
      ...current,
      content,
      updatedAt: Date.now(),
      version: current.version + 1,
      lazy: false,
    }

    return {
      ...session,
      documents: {
        ...session.documents,
        [docId]: next,
      },
      backups: [
        ...session.backups,
        {
          timestamp: Date.now(),
          reason,
          snapshot: structuredClone(session.documents),
        },
      ].slice(-20),
    }
  }

  createDocument(session: FileSession, type: VbaNodeType, name: string): FileSession {
    const id = `${type}-${crypto.randomUUID()}`
    const meta: VbaDocumentMeta = {
      id,
      name,
      type,
      path: `${type}/${name}`,
      lazy: false,
    }

    const doc: VbaDocument = {
      ...meta,
      content:
        type === 'class'
          ? 'Option Explicit\n\nPrivate Sub Class_Initialize()\n\nEnd Sub'
          : 'Option Explicit\n\nPublic Sub Main()\n\nEnd Sub',
      version: 1,
      updatedAt: Date.now(),
    }

    const group =
      type === 'module'
        ? 'modules'
        : type === 'class'
          ? 'classes'
          : type === 'form'
            ? 'forms'
            : 'excelObjects'

    return {
      ...session,
      project: {
        ...session.project,
        [group]: [...session.project[group], meta],
      },
      documents: { ...session.documents, [meta.id]: doc },
    }
  }

  renameDocument(session: FileSession, docId: string, newName: string): FileSession {
    const current = session.documents[docId]
    if (!current) return session

    const nextDoc: VbaDocument = {
      ...current,
      name: newName,
      path: `${current.type}/${newName}`,
      updatedAt: Date.now(),
      version: current.version + 1,
    }

    const group =
      current.type === 'module'
        ? 'modules'
        : current.type === 'class'
          ? 'classes'
          : current.type === 'form'
            ? 'forms'
            : 'excelObjects'

    const nextProject = {
      ...session.project,
      [group]: session.project[group].map((item) =>
        item.id === docId ? { ...item, name: newName, path: nextDoc.path } : item,
      ),
    }

    return {
      ...session,
      project: nextProject,
      documents: {
        ...session.documents,
        [docId]: nextDoc,
      },
    }
  }

  buildSavePreview(session: FileSession): SavePreview {
    const changedFiles = Object.values(session.documents)
      .filter((item) => item.version > 1)
      .map((item) => ({
        id: item.id,
        name: item.name,
        diffSummary: `${item.version - 1} pending update(s)`,
        nextVersion: item.version,
      }))

    const warnings: string[] = []
    if (changedFiles.length === 0) {
      warnings.push('No changes to repackage.')
    }
    return { changedFiles, warnings }
  }

  async saveProject(session: FileSession): Promise<FileSession> {
    if (!session.filePath) {
      throw new Error('This file was opened without a writable source path.')
    }

    const sourceBuffer = await (window.api as any).fs.readFile(session.filePath)
    const updatedBuffer = await saveOfficeFileMain(session, sourceBuffer)
    
    await (window.api as any).fs.writeFile(session.filePath, updatedBuffer)
    
    return await parseOfficeFileMain(updatedBuffer, session.filePath)
  }

  persistHistory(session: FileSession): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session.backups.slice(-10)))
  }

  getHistory(): FileSession['backups'] {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    try {
      return JSON.parse(raw)
    } catch {
      return []
    }
  }
}

export const vbaWorkspaceService = new VbaWorkspaceService()
