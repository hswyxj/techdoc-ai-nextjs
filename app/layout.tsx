import type { Metadata } from 'next'
import { Inter, Noto_Sans_SC, Noto_Serif_SC } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const sansSC = Noto_Sans_SC({ subsets: ['latin'], variable: '--font-sans-sc' })
const serifSC = Noto_Serif_SC({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-serif-sc' })

export const metadata: Metadata = {
  title: 'AI智能项目技术文档分析整理系统',
  description: 'AI-Powered Technical Document Generator',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className={`${inter.variable} ${sansSC.variable} ${serifSC.variable}`}>
      <body className="font-sans antialiased min-h-screen bg-parchment text-near-black">
        {children}
        <Toaster position="top-right" richColors />
      </body>
    </html>
  )
}
