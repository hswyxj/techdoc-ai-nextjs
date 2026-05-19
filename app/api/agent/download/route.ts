import { NextRequest, NextResponse } from 'next/server'
import { getBlob } from '@/lib/agent/orchestrator'

const DOC_TYPE_FILENAMES: Record<string, string> = {
  techAgreement: '技术协议',
  reqSpec: '需求规格',
  qca: '进度报告',
}

export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get('sessionId')
  const blobKey = request.nextUrl.searchParams.get('blobKey')

  if (!sessionId || !blobKey) {
    return NextResponse.json({ error: 'sessionId and blobKey required' }, { status: 400 })
  }

  const blob = getBlob(sessionId, blobKey)
  if (!blob) {
    return NextResponse.json({ error: '文档未找到或已过期' }, { status: 404 })
  }

  // Extract docType and projectName from blobKey: {projectId}_{docType}_{timestamp}
  const parts = blobKey.split('_')
  const docType = parts[1] || 'document'
  const label = DOC_TYPE_FILENAMES[docType] || docType

  const arrayBuffer = await blob.arrayBuffer()

  return new Response(arrayBuffer, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(label)}.docx`,
    },
  })
}
