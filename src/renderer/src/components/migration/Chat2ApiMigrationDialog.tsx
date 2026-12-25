import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  ArrowRightLeft,
  CheckCircle2,
  FolderSearch,
  KeyRound,
  ShieldCheck,
  Upload,
  AlertTriangle,
} from 'lucide-react'
import type {
  LegacyChat2ApiDetectionResult,
  LegacyChat2ApiMigrationResult,
} from '../../../../shared/types'

export const CHAT2API_MIGRATION_DISMISSED_KEY = 'quota2api-chat2api-migration-dismissed'

interface Chat2ApiMigrationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialDetection?: LegacyChat2ApiDetectionResult | null
  onMigrated?: (result: LegacyChat2ApiMigrationResult) => void
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

export function Chat2ApiMigrationDialog({
  open,
  onOpenChange,
  initialDetection,
  onMigrated,
}: Chat2ApiMigrationDialogProps) {
  const { t } = useTranslation()
  const { toast } = useToast()

  const [sourceDir, setSourceDir] = useState('')
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const [rawDataBase64, setRawDataBase64] = useState<string | undefined>(undefined)
  const [encryptionKey, setEncryptionKey] = useState('')
  const [mode, setMode] = useState<'merge' | 'overwrite'>('merge')
  const [detection, setDetection] = useState<LegacyChat2ApiDetectionResult | null>(
    initialDetection || null
  )
  const [isDetecting, setIsDetecting] = useState(false)
  const [isMigrating, setIsMigrating] = useState(false)
  const [result, setResult] = useState<LegacyChat2ApiMigrationResult | null>(null)

  const runDetect = async (opts?: {
    sourceDir?: string
    rawDataBase64?: string
    encryptionKey?: string
  }) => {
    if (!window.electronAPI?.migration?.detectChat2Api) return
    setIsDetecting(true)
    setResult(null)
    try {
      const detected = await window.electronAPI.migration.detectChat2Api({
        sourceDir: opts?.rawDataBase64 ? undefined : (opts?.sourceDir ?? (sourceDir.trim() || undefined)),
        rawDataBase64: opts?.rawDataBase64 ?? rawDataBase64,
        encryptionKey: (opts?.encryptionKey ?? encryptionKey).trim() || undefined,
      })
      setDetection(detected)
      if (!opts?.rawDataBase64 && !sourceDir && detected.sourceDir) {
        setSourceDir(detected.sourceDir)
      }
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : t('migration.detectFailed'),
        variant: 'destructive',
      })
    } finally {
      setIsDetecting(false)
    }
  }

  useEffect(() => {
    if (!open) return
    setResult(null)
    if (initialDetection) {
      setDetection(initialDetection)
      if (!sourceDir && initialDetection.sourceDir) {
        setSourceDir(initialDetection.sourceDir)
      }
    } else {
      void runDetect()
    }
  }, [open])

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const buffer = await file.arrayBuffer()
      const base64 = arrayBufferToBase64(buffer)
      setUploadedFileName(file.name)
      setRawDataBase64(base64)
      await runDetect({ rawDataBase64: base64, encryptionKey })
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : t('migration.readFileFailed'),
        variant: 'destructive',
      })
    } finally {
      event.target.value = ''
    }
  }

  const handleClearUpload = () => {
    setUploadedFileName(null)
    setRawDataBase64(undefined)
    void runDetect({ sourceDir: sourceDir.trim() || undefined, rawDataBase64: undefined, encryptionKey })
  }

  const handleMigrate = async () => {
    if (!window.electronAPI?.migration?.runChat2Api) return
    setIsMigrating(true)
    try {
      const migrationResult = await window.electronAPI.migration.runChat2Api({
        sourceDir: rawDataBase64 ? undefined : sourceDir.trim() || undefined,
        rawDataBase64,
        encryptionKey: encryptionKey.trim() || undefined,
        mode,
      })
      setResult(migrationResult)

      if (!migrationResult.success) {
        toast({
          title: t('common.error'),
          description: migrationResult.error || t('migration.failed'),
          variant: 'destructive',
        })
        return
      }

      localStorage.setItem(CHAT2API_MIGRATION_DISMISSED_KEY, '1')
      onMigrated?.(migrationResult)
      toast({
        title: t('common.success'),
        description: t('migration.successToast', {
          accounts: migrationResult.imported.accountsAdded,
          providers:
            migrationResult.imported.customProvidersAdded +
            migrationResult.imported.customProvidersUpdated,
        }),
      })
      setTimeout(() => {
        window.location.reload()
      }, 1600)
    } catch (error) {
      toast({
        title: t('common.error'),
        description: error instanceof Error ? error.message : t('migration.failed'),
        variant: 'destructive',
      })
    } finally {
      setIsMigrating(false)
    }
  }

  const canRunMigration = Boolean(detection?.detected && detection?.canAutoDecrypt && !isMigrating)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-[var(--accent-primary)]" />
            {t('migration.dialogTitle')}
          </DialogTitle>
          <DialogDescription>{t('migration.dialogDesc')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Read-only safety notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] p-3 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
            <span>{t('migration.readOnlyNotice')}</span>
          </div>

          {/* Source directory or uploaded file */}
          <div className="space-y-2">
            <Label htmlFor="chat2api-source-dir">{t('migration.sourceLabel')}</Label>
            <div className="flex gap-2">
              <Input
                id="chat2api-source-dir"
                value={uploadedFileName ? `${t('migration.uploadedFile')}: ${uploadedFileName}` : sourceDir}
                disabled={Boolean(uploadedFileName)}
                onChange={(e) => setSourceDir(e.target.value)}
                placeholder="~/.chat2api"
              />
              {uploadedFileName ? (
                <Button variant="outline" size="sm" onClick={handleClearUpload} type="button">
                  {t('common.clear')}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void runDetect()}
                  disabled={isDetecting}
                  type="button"
                  className="shrink-0"
                >
                  <FolderSearch className="h-4 w-4 mr-1.5" />
                  {isDetecting ? t('migration.detecting') : t('migration.detect')}
                </Button>
              )}
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t('migration.sourceHelp')}</span>
              <label className="relative inline-flex items-center gap-1 cursor-pointer text-[var(--accent-primary)] hover:underline">
                <Upload className="h-3.5 w-3.5" />
                <span>{t('migration.uploadDataFile')}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Encryption key (shown when needed or user wants to supply one) */}
          {(detection?.requiresEncryptionKey || encryptionKey) && (
            <div className="space-y-2">
              <Label htmlFor="chat2api-encryption-key" className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5" />
                {t('migration.encryptionKeyLabel')}
              </Label>
              <div className="flex gap-2">
                <Input
                  id="chat2api-encryption-key"
                  type="password"
                  value={encryptionKey}
                  onChange={(e) => setEncryptionKey(e.target.value)}
                  placeholder={t('migration.encryptionKeyPlaceholder')}
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void runDetect({ encryptionKey })}
                  disabled={isDetecting || !encryptionKey.trim()}
                  type="button"
                  className="shrink-0"
                >
                  {t('migration.verifyKey')}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t('migration.encryptionKeyHelp')}</p>
            </div>
          )}

          {/* Detection status / preview */}
          {detection && (
            <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] p-3.5 space-y-2">
              {detection.detected && detection.canAutoDecrypt && detection.summary ? (
                <>
                  <div className="flex items-center gap-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{t('migration.detectedReady')}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground pt-1">
                    <div>
                      {t('migration.summaryAccounts')}:{' '}
                      <span className="font-medium text-foreground">
                        {detection.summary.accountsCount}
                      </span>
                    </div>
                    <div>
                      {t('migration.summaryCustomProviders')}:{' '}
                      <span className="font-medium text-foreground">
                        {detection.summary.customProvidersCount}
                      </span>
                    </div>
                    <div>
                      {t('migration.summaryApiKeys')}:{' '}
                      <span className="font-medium text-foreground">
                        {detection.summary.apiKeysCount}
                      </span>
                    </div>
                    <div>
                      {t('migration.summaryPrompts')}:{' '}
                      <span className="font-medium text-foreground">
                        {detection.summary.systemPromptsCount}
                      </span>
                    </div>
                  </div>
                </>
              ) : detection.detected && detection.requiresEncryptionKey ? (
                <div className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{t('migration.keyRequiredNotice')}</span>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  {detection.error || t('migration.notFound')}
                </div>
              )}
            </div>
          )}

          {/* Mode selector */}
          <div className="space-y-2">
            <Label htmlFor="chat2api-migration-mode">{t('migration.modeLabel')}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as 'merge' | 'overwrite')}>
              <SelectTrigger id="chat2api-migration-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="merge">{t('migration.modeMerge')}</SelectItem>
                <SelectItem value="overwrite">{t('migration.modeOverwrite')}</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {mode === 'merge' ? t('migration.modeMergeHelp') : t('migration.modeOverwriteHelp')}
            </p>
          </div>

          {/* Warnings after migration */}
          {result?.warnings && result.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 space-y-1">
              {result.warnings.map((warning, idx) => (
                <p key={idx}>{warning}</p>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isMigrating}>
            {t('common.cancel')}
          </Button>
          <Button onClick={handleMigrate} disabled={!canRunMigration}>
            {isMigrating ? t('migration.migrating') : t('migration.startMigrate')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
