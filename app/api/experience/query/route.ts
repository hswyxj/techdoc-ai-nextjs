import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import {
  queryPromptRecords,
  getBestPromptVersion,
  getOfficialTemplate,
  queryErrors,
  getPreventionHints,
  getStats,
} from '@/lib/agent/experience-db'
import type { DocType } from '@/lib/agent/types'

const ALLOWED_DOC_TYPES: DocType[] = ['techAgreement', 'reqSpec', 'qca']

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const action = searchParams.get('action')
    const docType = searchParams.get('docType') as DocType | null

    if (!docType) {
      return NextResponse.json({ error: 'docType required' }, { status: 400 })
    }

    if (!ALLOWED_DOC_TYPES.includes(docType)) {
      return NextResponse.json({ error: 'Invalid docType' }, { status: 400 })
    }

    switch (action) {
      case 'best-prompt': {
        const result = getBestPromptVersion(docType)
        return NextResponse.json({ data: result })
      }
      case 'template': {
        const result = getOfficialTemplate(docType)
        return NextResponse.json({ data: result })
      }
      case 'errors': {
        const limit = parseInt(searchParams.get('limit') || '20', 10)
        const result = queryErrors(docType, undefined, limit)
        return NextResponse.json({ data: result })
      }
      case 'hints': {
        const result = getPreventionHints(docType)
        return NextResponse.json({ data: result })
      }
      case 'prompts': {
        const limit = parseInt(searchParams.get('limit') || '50', 10)
        const result = queryPromptRecords(docType, limit)
        return NextResponse.json({ data: result })
      }
      case 'stats': {
        const result = getStats()
        return NextResponse.json({ data: result })
      }
      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
