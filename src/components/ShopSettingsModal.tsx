import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { ShopSettings } from '../types/tailor';

interface ShopSettingsModalProps {
  settings: ShopSettings;
  onClose: () => void;
  onSave: (next: ShopSettings) => Promise<void>;
}

export function ShopSettingsModal({ settings, onClose, onSave }: ShopSettingsModalProps) {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-settings-title"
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
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[82vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shop Name (English)
              </label>
              <input
                type="text"
                value={form.shop_name_en}
                onChange={(e) => setForm({ ...form, shop_name_en: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shop Name (Urdu)
              </label>
              <input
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
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Proprietor (پروپرائیٹر)
              </label>
              <input
                type="text"
                dir="rtl"
                value={form.proprietor_name}
                onChange={(e) => setForm({ ...form, proprietor_name: e.target.value })}
                className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Chief Executive (چیف ایگزیکٹو)
              </label>
              <input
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
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Primary Phone
              </label>
              <input
                type="text"
                value={form.phone_primary}
                onChange={(e) => setForm({ ...form, phone_primary: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Secondary Phone
              </label>
              <input
                type="text"
                value={form.phone_secondary}
                onChange={(e) => setForm({ ...form, phone_secondary: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Address Bar (Urdu)
            </label>
            <input
              type="text"
              dir="rtl"
              value={form.address_ur}
              onChange={(e) => setForm({ ...form, address_ur: e.target.value })}
              className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tagline / Specialty (Urdu)
            </label>
            <input
              type="text"
              dir="rtl"
              value={form.tagline_ur}
              onChange={(e) => setForm({ ...form, tagline_ur: e.target.value })}
              className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bottom Notice Banner (Urdu)
            </label>
            <input
              type="text"
              dir="rtl"
              value={form.footer_note_ur}
              onChange={(e) => setForm({ ...form, footer_note_ur: e.target.value })}
              className="w-full px-3 py-1.5 text-sm font-urdu border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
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
              disabled={saving}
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
