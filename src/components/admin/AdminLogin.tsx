import { useState } from 'react';
import { Lock, Mail, ArrowLeft, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { apiFetch, ApiError, setAdminAuthToken } from '../../lib/api';
import type { AdminUser } from '../../types/rental';
import { renderBrandGold } from '../common/BrandGoldText';

interface AdminLoginProps {
  onSuccess: (user: AdminUser) => void;
  onBackToSite: () => void;
}

export function AdminLogin({ onSuccess, onBackToSite }: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextErrs: typeof fieldErrors = {};
    if (!email.trim()) nextErrs.email = "L'adresse e-mail est requise.";
    else if (!email.includes('@')) nextErrs.email = 'Adresse e-mail invalide.';
    if (!password) nextErrs.password = 'Le mot de passe est requis.';
    setFieldErrors(nextErrs);
    if (Object.keys(nextErrs).length > 0) return;

    setLoading(true);
    try {
      const data = await apiFetch<{ user: AdminUser; token?: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (data.token) {
        setAdminAuthToken(data.token);
      }
      onSuccess(data.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Erreur de connexion au serveur.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bn-admin-surface min-h-screen bg-[linear-gradient(90deg,#8399A2,#EEF2F3)] text-[#0A0A0A] flex flex-col items-center justify-center p-4">
      <div className="text-center mb-6 space-y-2">
        <div className="inline-block bg-[#0A0A0A] rounded-xl px-4 py-2.5 border border-[#D9B44A]/40">
          <img
            src="/assets/bnloc-logo-wide-2x.png"
            alt="BN.LOC"
            width={104}
            height={48}
            loading="eager"
            decoding="async"
            className="h-12 w-auto object-contain"
          />
        </div>
        <div className="text-sm font-semibold tracking-wide">
          <span className="text-[#B9932C] font-bold">BN.LOC</span>{' '}
          <span className="text-[#B9932C]">·</span>{' '}
          <span className="text-white">Location de Voiture</span>
        </div>
      </div>

      <div className="w-full max-w-md bg-[#FAFAFA] text-[#0A0A0A] rounded-2xl border border-slate-200 shadow-xs p-6 sm:p-8">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-extrabold text-[#0A0A0A]">
            Administrator Login
          </h1>
          <p className="text-xs text-slate-700 mt-1.5">
            {renderBrandGold('Accès sécurisé au tableau de bord de gestion BN.LOC', 'BN.LOC', 'text-[#B9932C] font-bold')}
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="min-w-0">
            <label
              htmlFor="admin-email"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Adresse email <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                }}
                placeholder="email@exemple.com"
                className={`w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm font-medium bg-white text-[#0A0A0A] placeholder:text-slate-600 placeholder:font-normal border rounded-xl transition-colors focus:outline-none focus:ring-2 ${
                  fieldErrors.email
                    ? 'border-rose-500 hover:border-rose-600 focus:border-rose-600 focus:ring-rose-500/20'
                    : 'border-slate-300 hover:border-slate-400 focus:border-[#046C4E] focus:ring-[#046C4E]/20'
                }`}
              />
            </div>
            {fieldErrors.email && (
              <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.email}</p>
            )}
          </div>

          <div className="min-w-0">
            <label
              htmlFor="admin-password"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              Mot de passe <span className="text-rose-600">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                }}
                placeholder="Saisissez votre mot de passe"
                className={`w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm font-medium bg-white text-[#0A0A0A] placeholder:text-slate-600 placeholder:font-normal border rounded-xl transition-colors focus:outline-none focus:ring-2 ${
                  fieldErrors.password
                    ? 'border-rose-500 hover:border-rose-600 focus:border-rose-600 focus:ring-rose-500/20'
                    : 'border-slate-300 hover:border-slate-400 focus:border-[#046C4E] focus:ring-[#046C4E]/20'
                }`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-[#0A0A0A] cursor-pointer p-1 transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.password}</p>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold disabled:opacity-60 cursor-pointer transition-colors"
          >
            {loading ? 'Connexion...' : 'Sign In'}
          </button>

          <button
            type="button"
            onClick={onBackToSite}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 text-xs font-semibold text-black hover:opacity-80 pt-1 cursor-pointer transition-opacity"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-black" />
            <span className="text-black">Retour au site public</span>{' '}
            <span className="text-[#B9932C] font-bold">BN.LOC</span>
          </button>
        </form>
      </div>
    </div>
  );
}
