export class Semaphore {
  private queue: Array<() => void> = []
  private current = 0

  constructor(private readonly max: number) {}

  async acquire(): Promise<void> {
    if (this.current < this.max) {
      this.current++
      return
    }
    return new Promise<void>((resolve) => {
      this.queue.push(resolve)
    })
  }

  release(): void {
    if (this.current <= 0) return
    this.current--
    if (this.queue.length > 0 && this.current < this.max) {
      this.current++
      const next = this.queue.shift()!
      next()
    }
  }
}
