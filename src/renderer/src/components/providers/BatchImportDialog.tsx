import { useState } from 'react'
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
import { Upload, Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import type { Provider, Account } from '@/types/electron'

interface BatchImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  provider: Provider | null
  onImported: (accounts: Account[]) => void
}

export function BatchImportDialog({
  open,
  onOpenChange,
  provider,
  onImported,
}: BatchImportDialogProps) {
  const { t } = useTranslation()
  const [rawInput, setRawInput] = useState('')
  const [namePrefix, setNamePrefix] = useState('')
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [isImporting, setIsImporting] = useState(false)
  const [resultMsg, setResultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setRawInput('')
      setNamePrefix('')
      setResultMsg(null)
    }
    onOpenChange(nextOpen)
  }

  const handleImport = async () => {
    if (!provider) return
    if (!rawInput.trim()) {
      setResultMsg({ type: 'error', text: t('providers.batchEmptyInput') })
      return
    }

    setIsImporting(true)
    setResultMsg(null)

    try {
      const res = await window.electronAPI.accounts.batchImport({
        providerId: provider.id,
        rawInput,
        namePrefix: namePrefix.trim() || provider.name,
        skipDuplicates,
      })

      if (res.imported.length > 0) {
        onImported(res.imported)
      }

      const summary = t('providers.batchImportSummary', {
        imported: res.imported.length,
        skipped: res.skippedDuplicates,
        failed: res.failedLines.length,
      })

      setResultMsg({
        type: res.imported.length > 0 ? 'success' : 'error',
        text: summary,
      })

      if (res.imported.length > 0 && res.failedLines.length === 0) {
        setRawInput('')
      }
    } catch (error) {
      setResultMsg({
        type: 'error',
        text: error instanceof Error ? error.message : t('providers.saveFailed'),
      })
    } finally {
      setIsImporting(false)
    }
  }

  if (!provider) return null

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            {t('providers.batchImportTitle')} - {provider.name}
          </DialogTitle>
          <DialogDescription>{t('providers.batchImportDesc')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label htmlFor="batch-prefix">{t('providers.batchNamePrefix')}</Label>
            <Input
              id="batch-prefix"
              value={namePrefix}
              placeholder={provider.name}
              onChange={(e) => setNamePrefix(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <textarea
              className="flex min-h-[160px] w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              placeholder={t('providers.batchImportPlaceholder')}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value)
                if (resultMsg) setResultMsg(null)
              }}
            />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="rounded border-input"
            />
            <span>{t('providers.batchSkipDuplicates')}</span>
          </label>

          {resultMsg && (
            <div
              className={`flex items-center gap-2 text-xs p-2.5 rounded-md ${
                resultMsg.type === 'success'
                  ? 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300'
                  : 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300'
              }`}
            >
              {resultMsg.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
              )}
              <span>{resultMsg.text}</span>
            </div>
          )}
        </div>

        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => handleClose(false)} disabled={isImporting}>
            {t('common.cancel')}
          </Button>
          <Button onClick={handleImport} disabled={isImporting}>
            {isImporting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t('providers.batchImporting')}
              </>
            ) : (
              <>
                <Upload className="mr-2 h-4 w-4" />
                {t('providers.batchImportAction')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
