export interface SSEChunkMessage {
  type: 'chunk'
  content: string
}

export interface SSEDoneMessage {
  type: 'done'
  content: string
}

export interface SSEErrorMessage {
  type: 'error'
  message: string
}

export type SSEMessage = SSEChunkMessage | SSEDoneMessage | SSEErrorMessage
