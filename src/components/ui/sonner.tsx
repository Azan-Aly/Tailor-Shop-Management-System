import type { ComponentProps } from 'react';
import { Toaster as Sonner } from 'sonner';

type ToasterProps = ComponentProps<typeof Sonner>;

export function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      position="top-center"
      richColors
      className="toaster group no-print"
      toastOptions={{
        classNames: {
          toast:
            'group toast bg-white text-slate-950 border border-slate-200 shadow-lg rounded-lg font-sans',
          title: 'text-xs font-semibold text-slate-950',
          description: 'text-[11px] text-slate-600',
          actionButton:
            'bg-red-700 hover:bg-red-800 text-white text-xs font-semibold px-3 py-1.5 rounded-md',
          cancelButton:
            'bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium px-2.5 py-1.5 rounded-md',
        },
      }}
      {...props}
    />
  );
}
