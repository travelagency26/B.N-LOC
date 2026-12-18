export const ADMIN_LABEL_CLS = 'block text-xs font-bold text-slate-700 mb-1.5';

export const ADMIN_HELPER_CLS = 'text-xs text-slate-700 leading-relaxed';

export const ADMIN_ERROR_MSG_CLS = 'mt-1 text-xs font-medium text-rose-600';

export function adminControlCls(hasError = false, extra = ''): string {
  const stateCls = hasError
    ? 'border-rose-500 hover:border-rose-600 focus:border-rose-600 focus:ring-rose-500/20'
    : 'border-slate-300 hover:border-slate-400 focus:border-[#046C4E] focus:ring-[#046C4E]/20';

  return `w-full min-h-[42px] px-3 py-2 text-sm font-medium bg-white text-[#0A0A0A] placeholder:text-slate-600 placeholder:font-normal border rounded-xl text-ellipsis focus:[text-overflow:clip] transition-colors focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-600 disabled:border-slate-200 disabled:cursor-not-allowed ${stateCls}${
    extra ? ` ${extra}` : ''
  }`;
}

export function adminTextareaCls(hasError = false, extra = ''): string {
  const stateCls = hasError
    ? 'border-rose-500 hover:border-rose-600 focus:border-rose-600 focus:ring-rose-500/20'
    : 'border-slate-300 hover:border-slate-400 focus:border-[#046C4E] focus:ring-[#046C4E]/20';

  return `w-full px-3 py-2.5 text-sm font-medium bg-white text-[#0A0A0A] placeholder:text-slate-600 placeholder:font-normal border rounded-xl transition-colors focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-600 disabled:border-slate-200 disabled:cursor-not-allowed ${stateCls}${
    extra ? ` ${extra}` : ''
  }`;
}
