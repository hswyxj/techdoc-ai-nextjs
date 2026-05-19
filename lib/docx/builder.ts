import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  convertInchesToTwip,
} from 'docx'
import type { ParsedContent } from '@/types'

const FONT = 'FangSong'
const BODY_SIZE = 30
const TITLE_SIZE = 36
const SECTION_SIZE = 26
const INDENT = 480
const LINE_SPACING = 360
const MARGIN = convertInchesToTwip(1)

export async function buildDocx(
  content: ParsedContent
): Promise<Blob> {
  const children: (Paragraph | Table)[] = []

  for (const section of content.sections) {
    const isTitle = section.level === 1 && section.heading === content.title
    const isSectionHeading = section.level === 1 && !isTitle

    if (isTitle) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: section.heading,
              font: { name: FONT, eastAsia: FONT },
              size: TITLE_SIZE,
              bold: true,
            }),
          ],
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          spacing: { after: 400, line: LINE_SPACING },
        })
      )
    } else if (isSectionHeading || section.level === 1) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: section.heading,
              font: { name: FONT, eastAsia: FONT },
              size: SECTION_SIZE,
              bold: true,
            }),
          ],
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 300, after: 200, line: LINE_SPACING },
        })
      )
    } else {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: section.heading,
              font: { name: FONT, eastAsia: FONT },
              size: SECTION_SIZE,
              bold: true,
            }),
          ],
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 200, after: 100, line: LINE_SPACING },
        })
      )
    }

    for (const para of section.paragraphs) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: para,
              font: { name: FONT, eastAsia: FONT },
              size: BODY_SIZE,
            }),
          ],
          indent: { firstLine: INDENT },
          spacing: { line: LINE_SPACING },
        })
      )
    }
  }

  children.push(
    new Paragraph({ spacing: { before: 600 } }),
    buildSignatureTable()
  )

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
          },
        },
        children,
      },
    ],
  })

  return Packer.toBlob(doc)
}

function buildSignatureTable(): Table {
  const cellProps = {
    width: { size: 50, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0 },
      bottom: { style: BorderStyle.NONE, size: 0 },
      left: { style: BorderStyle.NONE, size: 0 },
      right: { style: BorderStyle.NONE, size: 0 },
    },
  }

  const makeCell = (text: string) =>
    new TableCell({
      ...cellProps,
      children: [
        new Paragraph({
          children: [
            new TextRun({
              text,
              font: { name: FONT, eastAsia: FONT },
              size: BODY_SIZE,
            }),
          ],
          spacing: { line: LINE_SPACING },
        }),
      ],
    })

  return new Table({
    rows: [
      new TableRow({
        children: [makeCell('甲方（盖章）：'), makeCell('乙方（盖章）：')],
      }),
      new TableRow({
        children: [makeCell(''), makeCell('')],
      }),
      new TableRow({
        children: [
          makeCell('日期：    年    月    日'),
          makeCell('日期：    年    月    日'),
        ],
      }),
    ],
    width: { size: 100, type: WidthType.PERCENTAGE },
  })
}

export function generateFilename(projectName: string, contractId: string, docType: string): string {
  const safeName = projectName.replace(/[<>:"/\\|?*]/g, '_')
  const shortId = contractId.slice(0, 8)
  return `${safeName}_${shortId}_${docType}.docx`
}
