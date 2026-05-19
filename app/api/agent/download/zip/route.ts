import { NextRequest } from 'next/server'
import { getAllSessionBlobs, getSessionTasks } from '@/lib/agent/orchestrator'
import JSZip from 'jszip'

const DOC_TYPE_FILENAMES: Record<string, string> = {
  techAgreement: '技术协议',
  reqSpec: '需求规格',
  qca: '进度报告',
}

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get('sessionId')

  if (!sessionId) {
    return Response.json({ error: 'sessionId required' }, { status: 400 })
  }

  const blobs = getAllSessionBlobs(sessionId)
  if (blobs.size === 0) {
    return Response.json({ error: '任务会话已过期或无已完成文档' }, { status: 404 })
  }

  const tasks = getSessionTasks(sessionId)
  const zip = new JSZip()

  for (const [blobKey, blob] of Array.from(blobs.entries())) {
    const task = tasks.find(t => t.blobKey === blobKey)
    const projectName = task?.projectName || '未知项目'
    const docType = task?.docType || 'document'
    const label = DOC_TYPE_FILENAMES[docType] || docType
    const filename = `${projectName}_${label}.docx`

    const arrayBuffer = await blob.arrayBuffer()
    zip.file(filename, arrayBuffer)
  }

  const zipBuffer = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  const sessionIdShort = sessionId.slice(0, 8)

  return new Response(zipBuffer, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`项目文档_${sessionIdShort}`)}.zip`,
    },
  })
}
