import { useState, useEffect, useRef, useCallback, useMemo, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { useSearchParams } from 'react-router-dom'
import { List, type RowComponentProps } from 'react-window'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { RequestLogDetail } from './RequestLogDetail'
import { RequestLogStats } from './RequestLogStats'
import { Search, Trash2 } from 'lucide-react'

interface RequestLogEntry {
  id: string
  timestamp: number
  status: 'success' | 'error'
  statusCode: number
  method: string
  url: string
  model: string
  actualModel?: string
  providerId?: string
  providerName?: string
  accountId?: string
  accountName?: string
  requestBody?: string
  userInput?: string
  responseStatus: number
  responsePreview?: string
  latency: number
  isStream: boolean
  errorMessage?: string
  errorStack?: string
}

interface RequestLogStatsData {
  total: number
  success: number
  error: number
  todayTotal: number
  todaySuccess: number
  todayError: number
}

interface RowProps {
  logs: RequestLogEntry[]
  highlightId: string | null
  onSelectLog: (log: RequestLogEntry) => void
}

const ITEM_HEIGHT = 72

function getStatusColor(status: 'success' | 'error', statusCode: number) {
  if (status === 'success') return 'bg-green-500/10 text-green-500 border-green-500/20'
  if (statusCode >= 500) return 'bg-red-500/10 text-red-500 border-red-500/20'
  if (statusCode >= 400) return 'bg-yellow-500/10 text-yellow-500 border-yellow-500/20'
  return 'bg-red-500/10 text-red-500 border-red-500/20'
}

function formatTime(timestamp: number) {
  const date = new Date(timestamp)
  return date.toLocaleTimeString(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatLatency(ms: number) {
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(2)}s`
}

export function RequestLogList() {
  const { t } = useTranslation()
  const [logs, setLogs] = useState<RequestLogEntry[]>([])
  const [stats, setStats] = useState<RequestLogStatsData | null>(null)
  const [selectedLog, setSelectedLog] = useState<RequestLogEntry | null>(null)
  const [searchParams] = useSearchParams()
  const highlightId = searchParams.get('highlight')
  const highlightedOpenedRef = useRef<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'error'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [providerFilter, setProviderFilter] = useState<string>('all')
  const [modelFilter, setModelFilter] = useState<string>('all')
  const [isLoading, setIsLoading] = useState(true)
  const [showClearDialog, setShowClearDialog] = useState(false)
  const logsRef = useRef<RequestLogEntry[]>([])
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerSize, setContainerSize] = useState({ width: 800, height: 400 })

  const fetchLogs = useCallback(async () => {
    try {
      const filter = statusFilter === 'all' ? {} : { status: statusFilter }
      const result = await window.electronAPI?.requestLogs?.get({ ...filter, limit: 200 })
      if (result) {
        const prev = logsRef.current
        let changed = result.length !== prev.length
        if (!changed) {
          for (let i = 0; i < result.length; i++) {
            const a = result[i]
            const b = prev[i]
            if (
              a.id !== b.id ||
              a.status !== b.status ||
              a.statusCode !== b.statusCode ||
              a.latency !== b.latency ||
              a.timestamp !== b.timestamp ||
              a.responseStatus !== b.responseStatus ||
              a.errorMessage !== b.errorMessage
            ) {
              changed = true
              break
            }
          }
        }
        if (changed) {
          logsRef.current = result
          setLogs(result)
        }
      }
    } catch (error) {
      console.error('Failed to fetch request logs:', error)
    }
  }, [statusFilter])

  const fetchStats = useCallback(async () => {
    try {
      const result = await window.electronAPI?.requestLogs?.getStats()
      if (result) {
        setStats(result)
      }
    } catch (error) {
      console.error('Failed to fetch request log stats:', error)
    }
  }, [])

  const refreshLogs = useCallback(async () => {
    await Promise.all([fetchLogs(), fetchStats()])
  }, [fetchLogs, fetchStats])

  useEffect(() => {
    setIsLoading(true)
    refreshLogs().finally(() => setIsLoading(false))
  }, [refreshLogs])

  useEffect(() => {
    const interval = setInterval(() => {
      refreshLogs().catch((error) => {
        console.error('Failed to refresh request logs:', error)
      })
    }, 3000)
    return () => clearInterval(interval)
  }, [refreshLogs])

  const providerOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const log of logs) {
      const id = log.providerId || log.providerName
      if (id) map.set(id, log.providerName || id)
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }))
  }, [logs])

  const modelOptions = useMemo(() => {
    const set = new Set<string>()
    for (const log of logs) {
      if (log.model) set.add(log.model)
    }
    return Array.from(set).sort()
  }, [logs])

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return logs.filter((log) => {
      if (providerFilter !== 'all') {
        const pid = log.providerId || log.providerName || ''
        if (pid !== providerFilter) return false
      }
      if (modelFilter !== 'all' && log.model !== modelFilter) {
        return false
      }
      if (q) {
        const haystack = [
          log.model,
          log.actualModel,
          log.providerName,
          log.providerId,
          log.accountName,
          log.errorMessage,
          log.id,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [logs, providerFilter, modelFilter, searchQuery])

  useEffect(() => {
    if (!highlightId || highlightedOpenedRef.current === highlightId) return
    const matched = logs.find((entry) => entry.id === highlightId)
    if (matched) {
      highlightedOpenedRef.current = highlightId
      setSelectedLog(matched)
    }
  }, [highlightId, logs])

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setContainerSize({
          width: containerRef.current.clientWidth,
          height: Math.max(100, Math.min(600, filteredLogs.length * ITEM_HEIGHT)),
        })
      }
    }
    updateSize()
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [filteredLogs.length])

  const handleClearLogs = async () => {
    await window.electronAPI?.requestLogs?.clear()
    logsRef.current = []
    setLogs([])
    fetchStats()
    setShowClearDialog(false)
  }

  const handleSelectLog = useCallback((log: RequestLogEntry) => {
    setSelectedLog(log)
  }, [])

  const RowComponent = useCallback(
    ({ index, style, logs: rowLogs, highlightId: activeHighlightId, onSelectLog }: RowComponentProps<RowProps>): ReactElement | null => {
      const log = rowLogs[index]
      if (!log) return null

      return (
        <div
          style={style}
          role="button"
          tabIndex={0}
          className="px-2 pb-2 focus-visible:outline-none"
          onClick={() => onSelectLog(log)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectLog(log)
            }
          }}
        >
          <div className={`flex items-center gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 cursor-pointer transition-colors h-[68px] ${activeHighlightId === log.id ? 'ring-2 ring-primary bg-primary/10' : ''}`}>
            <Badge variant="outline" className={getStatusColor(log.status, log.statusCode)}>
              {log.statusCode}
            </Badge>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm truncate">{log.model}</span>
                {log.actualModel && log.actualModel !== log.model && (
                  <span className="text-xs text-muted-foreground">→ {log.actualModel}</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                <span>{log.providerName || log.providerId}</span>
                {log.accountName && (
                  <>
                    <span>·</span>
                    <span>{log.accountName}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-muted-foreground flex-shrink-0">
              <span className="tabular-nums">{formatLatency(log.latency)}</span>
              <span>{formatTime(log.timestamp)}</span>
            </div>
          </div>
        </div>
      )
    },
    []
  )

  const rowProps = useMemo<RowProps>(() => ({
    logs: filteredLogs,
    highlightId,
    onSelectLog: handleSelectLog,
  }), [filteredLogs, highlightId, handleSelectLog])

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold mr-2">{t('logs.requestLogs')}</h2>
          <div className="relative w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('logs.searchPlaceholder')}
              className="h-9 pl-8 text-xs"
            />
          </div>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'all' | 'success' | 'error')}>
            <SelectTrigger className="w-28 h-9">
              <SelectValue placeholder={t('logs.filter')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('logs.all')}</SelectItem>
              <SelectItem value="success">{t('common.success')}</SelectItem>
              <SelectItem value="error">{t('common.error')}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={providerFilter} onValueChange={setProviderFilter}>
            <SelectTrigger className="w-36 h-9">
              <SelectValue placeholder={t('logs.allProviders')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('logs.allProviders')}</SelectItem>
              {providerOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={modelFilter} onValueChange={setModelFilter}>
            <SelectTrigger className="w-40 h-9">
              <SelectValue placeholder={t('logs.allModels')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('logs.allModels')}</SelectItem>
              {modelOptions.map((m) => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refreshLogs}>
            {t('dashboard.refresh')}
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setShowClearDialog(true)}>
            {t('logs.clearLogs')}
          </Button>
        </div>
      </div>

      {stats && <RequestLogStats stats={stats} />}

      <div ref={containerRef} className="flex-1 mt-4">
        {isLoading ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            {t('common.loading')}
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            {t('logs.noRequestLogs')}
          </div>
        ) : (
          <List
            rowComponent={RowComponent}
            rowCount={filteredLogs.length}
            rowHeight={ITEM_HEIGHT}
            rowProps={rowProps}
            style={{
              width: containerSize.width,
              height: containerSize.height,
            }}
            className="scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
          />
        )}
      </div>

      {selectedLog && (
        <RequestLogDetail log={selectedLog} onClose={() => setSelectedLog(null)} />
      )}

      <Dialog open={showClearDialog} onOpenChange={setShowClearDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-destructive/10 flex items-center justify-center">
                <Trash2 className="h-4 w-4 text-destructive" />
              </div>
              {t('logs.clearConfirm')}
            </DialogTitle>
            <DialogDescription>
              {t('logs.clearConfirmDesc')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowClearDialog(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" onClick={handleClearLogs}>
              {t('logs.clearLogs')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
