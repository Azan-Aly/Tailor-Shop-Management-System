import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { FolderOpen, HardDrive, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { tailorApi, type BackupStatus } from '../lib/api';
import type { ShopSettings } from '../types/tailor';

interface ShopSettingsModalProps {
  settings: ShopSettings;
  onClose: () => void;
  onSave: (next: ShopSettings) => Promise<void>;
}

export function ShopSettingsModal({ settings, onClose, onSave }: ShopSettingsModalProps) {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [backupStatus, setBackupStatus] = useState<BackupStatus | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    tailorApi
      .getBackupStatus()
      .then(setBackupStatus)
      .catch(() => undefined);
    closeButtonRef.current?.focus();
  }, []);

  function handleDialogKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;

    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  async function handleChooseFolder() {
    if (backingUp) return;
    try {
      setBackingUp(true);
      const res = await tailorApi.chooseBackupFolder();
      setBackupStatus(res.status);
      if (res.selected) {
        if (res.status.lastSecondaryError) {
          toast.error(`Backup folder saved, but backup failed: ${res.status.lastSecondaryError}`);
        } else {
          toast.success(`Backup saved to ${res.status.secondaryDir}`);
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to set backup folder.');
    } finally {
      setBackingUp(false);
    }
  }

  async function handleBackupNow() {
    if (backingUp) return;
    try {
      setBackingUp(true);
      const status = await tailorApi.runBackupNow();
      setBackupStatus(status);
      if (status.lastPrimaryError && status.lastSecondaryError) {
        toast.error(`Backup failed: ${status.lastPrimaryError}`);
      } else if (status.lastPrimaryError) {
        toast.warning(`Drive backup saved, but local backup failed: ${status.lastPrimaryError}`);
      } else if (status.lastSecondaryError) {
        toast.warning(`Local backup saved, but drive folder failed: ${status.lastSecondaryError}`);
      } else {
        toast.success('Database backup completed.');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Backup failed.');
    } finally {
      setBackingUp(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSave(form);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to save shop settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      ref={dialogRef}
      className="no-print fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-settings-title"
      onKeyDown={handleDialogKeyDown}
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-xl shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div>
            <h2 id="shop-settings-title" className="font-display text-base font-semibold text-slate-900">
              Shop Slip Header Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize the bilingual header, proprietors, and footer note on the slip.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            ref={closeButtonRef}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-shop-name-en" className="block text-xs font-medium text-slate-700 mb-1">
                Shop Name (English)
              </label>
              <input
                id="settings-shop-name-en"
                type="text"
                value={form.shop_name_en}
                onChange={(e) => setForm({ ...form, shop_name_en: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                required
              />
            </div>

            <div>
              <label htmlFor="settings-shop-name-ur" className="block text-xs font-medium text-slate-700 mb-1">
                Shop Name (Urdu)
              </label>
              <input
                id="settings-shop-name-ur"
                type="text"
                dir="rtl"
                value={form.shop_name_ur}
                onChange={(e) => setForm({ ...form, shop_name_ur: e.target.value })}
                className="w-full px-3 py-1.5 text-base font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-proprietor" className="block text-xs font-medium text-slate-700 mb-1">
                Proprietor (پروپرائیٹر)
              </label>
              <input
                id="settings-proprietor"
                type="text"
                dir="rtl"
                value={form.proprietor_name}
                onChange={(e) => setForm({ ...form, proprietor_name: e.target.value })}
                className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label htmlFor="settings-executive" className="block text-xs font-medium text-slate-700 mb-1">
                Chief Executive (چیف ایگزیکٹو)
              </label>
              <input
                id="settings-executive"
                type="text"
                dir="rtl"
                value={form.executive_name}
                onChange={(e) => setForm({ ...form, executive_name: e.target.value })}
                className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="settings-phone-primary" className="block text-xs font-medium text-slate-700 mb-1">
                Primary Phone
              </label>
              <input
                id="settings-phone-primary"
                type="text"
                value={form.phone_primary}
                onChange={(e) => setForm({ ...form, phone_primary: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label htmlFor="settings-phone-secondary" className="block text-xs font-medium text-slate-700 mb-1">
                Secondary Phone
              </label>
              <input
                id="settings-phone-secondary"
                type="text"
                value={form.phone_secondary}
                onChange={(e) => setForm({ ...form, phone_secondary: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <div>
            <label htmlFor="settings-address-ur" className="block text-xs font-medium text-slate-700 mb-1">
              Address Bar (Urdu)
            </label>
            <input
              id="settings-address-ur"
              type="text"
              dir="rtl"
              value={form.address_ur}
              onChange={(e) => setForm({ ...form, address_ur: e.target.value })}
              className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="settings-tagline-ur" className="block text-xs font-medium text-slate-700 mb-1">
              Tagline / Specialty (Urdu)
            </label>
            <input
              id="settings-tagline-ur"
              type="text"
              dir="rtl"
              value={form.tagline_ur}
              onChange={(e) => setForm({ ...form, tagline_ur: e.target.value })}
              className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="settings-footer-note" className="block text-xs font-medium text-slate-700 mb-1">
              Bottom Notice Banner (Urdu)
            </label>
            <input
              id="settings-footer-note"
              type="text"
              dir="rtl"
              value={form.footer_note_ur}
              onChange={(e) => setForm({ ...form, footer_note_ur: e.target.value })}
              className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <HardDrive className="w-3.5 h-3.5 text-emerald-700" />
                <span>Automatic Daily Backup</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleChooseFolder}
                  aria-disabled={backingUp}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 disabled:opacity-50"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>Choose Folder</span>
                </button>
                <button
                  type="button"
                  onClick={handleBackupNow}
                  aria-disabled={backingUp}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${backingUp ? 'animate-spin' : ''}`} />
                  <span>{backingUp ? 'Backing up...' : 'Backup Now'}</span>
                </button>
              </div>
            </div>

            <div className="text-[11px] text-slate-600 space-y-1">
              <div className="truncate" title={backupStatus?.primaryDir ?? undefined}>
                <span className="font-medium text-slate-700">Local Folder:</span>{' '}
                {backupStatus?.primaryDir || 'Loading...'}
              </div>
              {backupStatus?.lastBackupAt && (
                <div>
                  <span className="font-medium text-slate-700">Last Local Backup:</span>{' '}
                  {new Date(backupStatus.lastBackupAt).toLocaleString()}
                </div>
              )}
              {backupStatus?.lastPrimaryError && (
                <div className="text-red-600 font-medium">
                  Local backup error: {backupStatus.lastPrimaryError}
                </div>
              )}
              <div className="truncate pt-0.5" title={backupStatus?.secondaryDir ?? undefined}>
                <span className="font-medium text-slate-700">Secondary Drive Folder:</span>{' '}
                {backupStatus?.secondaryDir || 'Not set (click Choose Folder, e.g. D:\\ChiefTailorsBackups)'}
              </div>
              {backupStatus?.secondaryDir && backupStatus?.lastSecondaryBackupAt && (
                <div>
                  <span className="font-medium text-slate-700">Last Drive Backup:</span>{' '}
                  {new Date(backupStatus.lastSecondaryBackupAt).toLocaleString()}
                </div>
              )}
              {backupStatus?.lastSecondaryError && (
                <div className="text-red-600 font-medium">
                  Secondary folder error: {backupStatus.lastSecondaryError}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              aria-disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-md hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
