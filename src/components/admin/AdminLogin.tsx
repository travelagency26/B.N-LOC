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
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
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
    <div className="min-h-screen bg-[#0A0A0A] flex flex-col items-center justify-center p-4">
      {/* Brand header above card (matching screenshot) */}
      <div className="text-center mb-6 space-y-2">
        <div className="inline-block bg-black rounded-xl px-3.5 py-2 border border-[#D9B44A]/35 shadow-lg">
          <img
            src="/assets/aistudio/bn_loc_logo_black_text_dots_a6826463.png"
            alt="BN.LOC"
            className="h-12 w-auto object-contain"
          />
        </div>
        <div className="text-sm font-semibold text-[#D9B44A] tracking-wide">
          BN.LOC · Location de Voiture
        </div>
      </div>

      {/* Centered white rounded-2xl login card */}
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 sm:p-8">
        <div className="text-center mb-6">
          <h1 className="text-xl font-extrabold text-[#0A0A0A]">
            Administrator Login
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {renderBrandGold('Accès sécurisé au tableau de bord de gestion BN.LOC', 'BN.LOC', 'text-[#B9932C] font-bold')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Adresse email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@exemple.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Mot de passe
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold disabled:opacity-60 transition-colors cursor-pointer shadow-xs"
          >
            {loading ? 'Connexion...' : 'Sign In'}
          </button>

          <button
            type="button"
            onClick={onBackToSite}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#0A0A0A] pt-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {renderBrandGold('Retour au site public BN.LOC', 'BN.LOC', 'text-[#B9932C] font-bold')}
          </button>
        </form>
      </div>
    </div>
  );
}
