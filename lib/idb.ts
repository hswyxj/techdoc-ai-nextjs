import { openDB, type IDBPDatabase } from 'idb'

const DB_NAME = 'techdoc-ai'
const DB_VERSION = 1
const STORE_NAME = 'project-blobs'

interface BlobRecord {
  projectId: string
  docxBlob: Blob | null
  reqSpecBlob: Blob | null
  qcaBlob: Blob | null
}

async function getDB(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'projectId' })
      }
    },
  })
}

export async function saveBlobs(projectId: string, blobs: {
  docxBlob?: Blob | null
  reqSpecBlob?: Blob | null
  qcaBlob?: Blob | null
}): Promise<void> {
  const db = await getDB()
  const existing = await db.get(STORE_NAME, projectId) as BlobRecord | undefined
  const record: BlobRecord = {
    projectId,
    docxBlob: blobs.docxBlob ?? existing?.docxBlob ?? null,
    reqSpecBlob: blobs.reqSpecBlob ?? existing?.reqSpecBlob ?? null,
    qcaBlob: blobs.qcaBlob ?? existing?.qcaBlob ?? null,
  }
  await db.put(STORE_NAME, record)
}

export async function loadBlobs(projectId: string): Promise<BlobRecord | null> {
  const db = await getDB()
  const record = await db.get(STORE_NAME, projectId) as BlobRecord | undefined
  return record ?? null
}

export async function loadAllBlobs(): Promise<BlobRecord[]> {
  const db = await getDB()
  return db.getAll(STORE_NAME) as Promise<BlobRecord[]>
}

export async function deleteBlobs(projectId: string): Promise<void> {
  const db = await getDB()
  await db.delete(STORE_NAME, projectId)
}

export async function deleteBlobsBatch(projectIds: string[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(STORE_NAME, 'readwrite')
  const store = tx.objectStore(STORE_NAME)
  for (const id of projectIds) {
    await store.delete(id)
  }
  await tx.done
}

export async function cleanupOrphanBlobs(validProjectIds: string[]): Promise<number> {
  const db = await getDB()
  const all = await db.getAll(STORE_NAME) as BlobRecord[]
  let cleaned = 0
  for (const record of all) {
    if (!validProjectIds.includes(record.projectId)) {
      await db.delete(STORE_NAME, record.projectId)
      cleaned++
    }
  }
  return cleaned
}
