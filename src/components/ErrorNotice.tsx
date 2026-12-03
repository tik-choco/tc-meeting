import type { ComponentChildren } from 'preact';
import { AlertCircle, X } from 'lucide-preact';
import { useLocale } from '../hooks/useLocale';
import { errorKey } from '../i18n';
export function ErrorNotice({ error, onDismiss, action }: { error: unknown; onDismiss?: () => void; action?: ComponentChildren }) {
  const { t } = useLocale();
  if (!error) return null;
  return <div class="notice danger" role="alert"><AlertCircle size={18} aria-hidden="true" /><span>{t(errorKey(error))}{action && <span class="notice-action">{action}</span>}</span>{onDismiss && <button class="icon-button" aria-label={t('dismiss')} onClick={onDismiss}><X size={16} /></button>}</div>;
}
