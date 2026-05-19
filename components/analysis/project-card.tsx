'use client'

import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useProjectStore } from '@/lib/store/project'
import type { Project, FunctionModule } from '@/types'
import { useState } from 'react'

interface Props {
  project: Project
}

function ModuleCard({ module, projectId }: { module: FunctionModule; projectId: string }) {
  const [expanded, setExpanded] = useState(true)

  const updateModule = (field: keyof FunctionModule, value: string) => {
    const { projects } = useProjectStore.getState()
    useProjectStore.setState({
      projects: projects.map(p =>
        p.id === projectId
          ? {
              ...p,
              functionModules: (p.functionModules ?? []).map(m =>
                m.id === module.id ? { ...m, [field]: value } : m
              ),
            }
          : p
      ),
    })
  }

  return (
    <div className="border border-border-warm rounded-generous p-4 bg-parchment/50">
      <div
        className="flex items-center justify-between cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <h4 className="font-medium text-dark-warm">{module.name}</h4>
        <span className="text-xs text-olive-gray">{expanded ? '收起' : '展开'}</span>
      </div>

      {expanded && (
        <div className="grid gap-3 mt-3">
          <div className="grid gap-1">
            <Label className="text-xs text-olive-gray">技术内涵</Label>
            <Textarea
              value={module.techMeaning}
              onChange={(e) => updateModule('techMeaning', e.target.value)}
              className="bg-white border-border-warm rounded-generous text-sm min-h-[80px]"
            />
          </div>

          <div className="grid gap-1">
            <Label className="text-xs text-olive-gray">实现机制</Label>
            <Textarea
              value={module.mechanism}
              onChange={(e) => updateModule('mechanism', e.target.value)}
              className="bg-white border-border-warm rounded-generous text-sm min-h-[80px]"
            />
          </div>

          <div className="grid gap-1">
            <Label className="text-xs text-olive-gray">核心技术栈</Label>
            <div className="flex flex-wrap gap-1.5">
              {module.techStack.map((t, i) => (
                <Badge key={i} variant="outline" className="text-xs border-border-warm text-dark-warm">
                  {t.name}
                </Badge>
              ))}
            </div>
          </div>

          <div className="grid gap-1">
            <Label className="text-xs text-olive-gray">应用效益</Label>
            <Textarea
              value={module.benefits}
              onChange={(e) => updateModule('benefits', e.target.value)}
              className="bg-white border-border-warm rounded-generous text-sm min-h-[60px]"
            />
          </div>
        </div>
      )}
    </div>
  )
}

export function ProjectCard({ project }: Props) {
  const updateProject = useProjectStore((s) => s.updateProject)

  return (
    <Card className="bg-ivory p-5 space-y-4 border-border-cream rounded-comfortable shadow-whisper">
      <div className="flex items-center gap-2">
        <h3 className="font-medium text-near-black font-serif">{project.name}</h3>
        {project.nameSource === 'ai' && (
          <Badge className="bg-status-green/10 text-status-green text-xs">
            AI 生成
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid gap-1">
          <Label className="text-xs text-olive-gray">合同金额（万元）</Label>
          <Input
            type="number"
            value={project.amount}
            onChange={(e) =>
              updateProject(project.id, {
                amount: parseFloat(e.target.value) || 0,
              })
            }
            className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
          />
        </div>
        <div className="grid gap-1">
          <Label className="text-xs text-olive-gray">项目开始时间</Label>
          <Input
            type="date"
            value={project.startDate}
            onChange={(e) =>
              updateProject(project.id, { startDate: e.target.value })
            }
            className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
          />
        </div>
        <div className="grid gap-1">
          <Label className="text-xs text-olive-gray">项目结束时间</Label>
          <Input
            type="date"
            value={project.endDate}
            onChange={(e) =>
              updateProject(project.id, { endDate: e.target.value })
            }
            className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
          />
        </div>
      </div>

      <div className="grid gap-1">
        <Label className="text-xs text-olive-gray">项目总体技术概述</Label>
        <Textarea
          value={project.techMeaning}
          onChange={(e) =>
            updateProject(project.id, { techMeaning: e.target.value })
          }
          className="bg-parchment border-border-warm rounded-generous text-sm min-h-[60px]"
        />
      </div>

      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs text-olive-gray font-medium">功能模块（{project.functionModules?.length ?? 0}个）</Label>
        </div>

        {(!project.functionModules || project.functionModules.length === 0) ? (
          <div className="text-sm text-olive-gray py-4 text-center border border-dashed border-border-warm rounded-generous">
            暂无功能模块，点击生成分析添加
          </div>
        ) : (
          <div className="grid gap-3">
            {project.functionModules!.map((module) => (
              <ModuleCard key={module.id} module={module} projectId={project.id} />
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}
