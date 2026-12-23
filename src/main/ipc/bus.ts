/**
 * Shared IPC / RPC Transport Bus
 * Allows src/main/ipc/handlers.ts to register all business handlers once
 * and serve both Electron desktop (ipcMain + BrowserWindow) and Docker Web (HTTP RPC + SSE).
 */

export type IpcHandlerFn = (...args: any[]) => any | Promise<any>

export interface IpcRuntimeTransport {
  readonly isWeb: boolean
  handle(channel: string, handler: IpcHandlerFn): void
  broadcast(channel: string, ...args: unknown[]): void
  getAppVersion(): string
  onProxyStatusChanged?(isRunning: boolean): void
  onInitError?(message: string): void
}

export interface WebRpcServerTransport extends IpcRuntimeTransport {
  readonly isWeb: true
  invoke(channel: string, args?: unknown[]): Promise<unknown>
  hasHandler(channel: string): boolean
  listChannels(): string[]
  subscribe(listener: (channel: string, args: unknown[]) => void): () => void
}

export function createWebRpcTransport(appVersion: string): WebRpcServerTransport {
  const handlers = new Map<string, IpcHandlerFn>()
  const subscribers = new Set<(channel: string, args: unknown[]) => void>()

  return {
    isWeb: true,

    handle(channel: string, handler: IpcHandlerFn): void {
      handlers.set(channel, handler)
    },

    broadcast(channel: string, ...args: unknown[]): void {
      for (const listener of subscribers) {
        try {
          listener(channel, args)
        } catch (error) {
          console.error('[WebRPC] Subscriber error:', error)
        }
      }
    },

    getAppVersion(): string {
      return appVersion
    },

    async invoke(channel: string, args: unknown[] = []): Promise<unknown> {
      const handler = handlers.get(channel)
      if (!handler) {
        throw new Error(`Unknown RPC channel: ${channel}`)
      }
      return await handler(...args)
    },

    hasHandler(channel: string): boolean {
      return handlers.has(channel)
    },

    listChannels(): string[] {
      return Array.from(handlers.keys())
    },

    subscribe(listener: (channel: string, args: unknown[]) => void): () => void {
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
      }
    },
  }
}
