import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ArrowRightLeft, X } from 'lucide-react'
import type { LegacyChat2ApiDetectionResult } from '../../../../shared/types'
import {
  CHAT2API_MIGRATION_DISMISSED_KEY,
  Chat2ApiMigrationDialog,
} from './Chat2ApiMigrationDialog'

export function Chat2ApiMigrationBanner() {
  const { t } = useTranslation()
  const [detection, setDetection] = useState<LegacyChat2ApiDetectionResult | null>(null)
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(CHAT2API_MIGRATION_DISMISSED_KEY) === '1'
    } catch {
      return false
    }
  })
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    if (dismissed) return
    let cancelled = false

    const detect = async () => {
      try {
        if (!window.electronAPI?.migration?.detectChat2Api) return
        const result = await window.electronAPI.migration.detectChat2Api()
        if (!cancelled && result.detected && !result.hasCurrentData) {
          setDetection(result)
        }
      } catch {
        // Silent fail on background detection
      }
    }

    void detect()
    return () => {
      cancelled = true
    }
  }, [dismissed])

  const handleDismiss = () => {
    setDismissed(true)
    try {
      localStorage.setItem(CHAT2API_MIGRATION_DISMISSED_KEY, '1')
    } catch {
      // ignore storage errors
    }
  }

  if (dismissed || !detection?.detected || detection.hasCurrentData) {
    return null
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 shrink-0 rounded-lg bg-[var(--accent-primary)]/15 flex items-center justify-center">
            <ArrowRightLeft className="h-4 w-4 text-[var(--accent-primary)]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              {t('migration.bannerTitle')}
            </p>
            <p className="text-xs text-muted-foreground">
              {detection.summary
                ? t('migration.bannerDescWithCount', {
                    accounts: detection.summary.accountsCount,
                    providers: detection.summary.customProvidersCount,
                  })
                : t('migration.bannerDescGeneric')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            {t('migration.bannerAction')}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={handleDismiss}
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Chat2ApiMigrationDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initialDetection={detection}
        onMigrated={() => setDismissed(true)}
      />
    </>
  )
}
