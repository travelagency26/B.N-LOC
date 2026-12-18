import { useEffect, useState } from 'react';
import {
  Save,
  Plus,
  Trash2,
  Upload,
  CheckCircle2,
  AlertCircle,
  Lock,
  Building2,
  Coins,
  Plane,
  MapPin,
  Pencil,
  Check,
  X,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import type {
  DeliveryLocationItem,
  DeliveryLocationType,
  WebsiteSettings,
} from '../../types/rental';
import { apiFetch, ApiError } from '../../lib/api';
import { renderBrandGold } from '../common/BrandGoldText';
import {
  ADMIN_LABEL_CLS,
  ADMIN_HELPER_CLS,
  ADMIN_ERROR_MSG_CLS,
  adminControlCls,
} from './adminFormStyles';

export function SettingsManager() {
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCard, setSavingCard] = useState<string | null>(null);
  const [savedCard, setSavedCard] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [rateEurDraft, setRateEurDraft] = useState('0.09');
  const [rateUsdDraft, setRateUsdDraft] = useState('0.095');
  const [rateGbpDraft, setRateGbpDraft] = useState('0.085');
  const [airportFeeDraft, setAirportFeeDraft] = useState('150');
  const [hotelFeeDraft, setHotelFeeDraft] = useState('100');

  const [newLocName, setNewLocName] = useState('');
  const [newLocType, setNewLocType] = useState<DeliveryLocationType>('Aéroport');
  const [newLocFee, setNewLocFee] = useState('0');

  const [editingLocId, setEditingLocId] = useState<string | null>(null);
  const [editLocName, setEditLocName] = useState('');
  const [editLocType, setEditLocType] = useState<DeliveryLocationType>('Aéroport');
  const [editLocFee, setEditLocFee] = useState('0');

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  const [companyErrors, setCompanyErrors] = useState<{
    agency_name?: string;
    email?: string;
  }>({});
  const [currencyErrors, setCurrencyErrors] = useState<{
    rate_eur?: string;
    rate_usd?: string;
    rate_gbp?: string;
  }>({});
  const [deliveryErrors, setDeliveryErrors] = useState<{
    airport_fee?: string;
    hotel_fee?: string;
  }>({});
  const [locationAddErrors, setLocationAddErrors] = useState<{
    name?: string;
    fee?: string;
  }>({});
  const [securityErrors, setSecurityErrors] = useState<{
    current?: string;
    next?: string;
    confirm?: string;
  }>({});

  const syncDraftsFromSettings = (s: WebsiteSettings) => {
    setRateEurDraft(String(s.rate_eur ?? 0.09));
    setRateUsdDraft(String(s.rate_usd ?? 0.095));
    setRateGbpDraft(String(s.rate_gbp ?? 0.085));
    setAirportFeeDraft(String(s.airport_delivery_fee ?? 0));
    setHotelFeeDraft(String(s.hotel_delivery_fee ?? 0));
  };

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ settings: WebsiteSettings }>('/api/admin/settings');
      setSettings(data.settings);
      syncDraftsFromSettings(data.settings);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur chargement des paramètres.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const parseDraftNumber = (raw: string): number => {
    const normalized = raw.trim().replace(',', '.');
    if (normalized === '') return Number.NaN;
    return Number(normalized);
  };

  const persistSettings = async (cardKey: string, partial: Partial<WebsiteSettings>) => {
    if (!settings) return;
    setSavingCard(cardKey);
    setSavedCard(null);
    setFeedback(null);
    try {
      const payload: Partial<WebsiteSettings> = { ...partial };
      if (partial.delivery_locations) {
        payload.locations = partial.delivery_locations
          .filter((l) => l.active)
          .map((l) => l.name);
      }
      const res = await apiFetch<{ settings: WebsiteSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setSettings((prev) => {
        if (!prev) return res.settings;
        const next: WebsiteSettings = { ...prev };
        for (const key of Object.keys(payload) as Array<keyof WebsiteSettings>) {
          const assign = <K extends keyof WebsiteSettings>(k: K) => {
            next[k] = res.settings[k];
          };
          assign(key);
        }
        if (cardKey === 'locations' || cardKey === 'delivery') {
          next.delivery_locations = res.settings.delivery_locations;
          next.locations = res.settings.locations;
          next.hotel_delivery_fee = res.settings.hotel_delivery_fee;
          next.airport_delivery_fee = res.settings.airport_delivery_fee;
        }
        return next;
      });
      if (cardKey === 'currency') {
        setRateEurDraft(String(res.settings.rate_eur ?? 0.09));
        setRateUsdDraft(String(res.settings.rate_usd ?? 0.095));
        setRateGbpDraft(String(res.settings.rate_gbp ?? 0.085));
      } else if (cardKey === 'delivery' || cardKey === 'locations') {
        setAirportFeeDraft(String(res.settings.airport_delivery_fee ?? 0));
        setHotelFeeDraft(String(res.settings.hotel_delivery_fee ?? 0));
      }
      setSavedCard(cardKey);
      setFeedback({ type: 'ok', text: 'Paramètres enregistrés avec succès.' });
      window.setTimeout(() => {
        setSavedCard((cur) => (cur === cardKey ? null : cur));
      }, 3500);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erreur lors de la sauvegarde.',
      });
    } finally {
      setSavingCard(null);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const nextErrors: { agency_name?: string; email?: string } = {};
    if (!settings.agency_name.trim()) {
      nextErrors.agency_name = 'Veuillez saisir le nom de l’entreprise.';
    }
    const trimmedEmail = settings.email.trim();
    if (!trimmedEmail) {
      nextErrors.email = 'Veuillez saisir une adresse e-mail.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Veuillez saisir une adresse e-mail valide.';
    }
    setCompanyErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({ type: 'err', text: 'Veuillez corriger les champs obligatoires en rouge.' });
      return;
    }
    await persistSettings('company', {
      agency_name: settings.agency_name,
      slogan: settings.slogan,
      phone: settings.phone,
      whatsapp: settings.whatsapp,
      email: trimmedEmail,
      city: settings.city,
      address: settings.address,
      google_maps_url: settings.google_maps_url,
      opening_hours: settings.opening_hours,
      facebook_url: settings.facebook_url,
      instagram_url: settings.instagram_url,
    });
  };

  const handleSaveCurrency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const rate_eur = parseDraftNumber(rateEurDraft);
    const rate_usd = parseDraftNumber(rateUsdDraft);
    const rate_gbp = parseDraftNumber(rateGbpDraft);
    const nextErrors: { rate_eur?: string; rate_usd?: string; rate_gbp?: string } = {};
    if (!Number.isFinite(rate_eur) || rate_eur <= 0) {
      nextErrors.rate_eur = 'Taux > 0 requis.';
    }
    if (!Number.isFinite(rate_usd) || rate_usd <= 0) {
      nextErrors.rate_usd = 'Taux > 0 requis.';
    }
    if (!Number.isFinite(rate_gbp) || rate_gbp <= 0) {
      nextErrors.rate_gbp = 'Taux > 0 requis.';
    }
    setCurrencyErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({
        type: 'err',
        text: 'Veuillez saisir des taux de change valides supérieurs à 0.',
      });
      return;
    }
    await persistSettings('currency', {
      currency: settings.currency,
      rate_eur,
      rate_usd,
      rate_gbp,
    });
  };

  const handleSaveDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const airport_delivery_fee = parseDraftNumber(airportFeeDraft);
    const hotel_delivery_fee = parseDraftNumber(hotelFeeDraft);
    const nextErrors: { airport_fee?: string; hotel_fee?: string } = {};
    if (!Number.isFinite(airport_delivery_fee) || airport_delivery_fee < 0) {
      nextErrors.airport_fee = 'Montant valide requis (0 ou plus).';
    }
    if (!Number.isFinite(hotel_delivery_fee) || hotel_delivery_fee < 0) {
      nextErrors.hotel_fee = 'Montant valide requis (0 ou plus).';
    }
    setDeliveryErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({
        type: 'err',
        text: 'Veuillez saisir des frais de livraison valides (0 ou plus).',
      });
      return;
    }
    await persistSettings('delivery', {
      airport_delivery_enabled: settings.airport_delivery_enabled,
      airport_delivery_fee,
      hotel_delivery_enabled: settings.hotel_delivery_enabled,
      hotel_delivery_fee,
    });
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    const fd = new FormData();
    fd.append('logo', file);
    try {
      const res = await apiFetch<{ settings: WebsiteSettings }>('/api/admin/settings/logo', {
        method: 'POST',
        body: fd,
      });
      setSettings(res.settings);
      setFeedback({ type: 'ok', text: 'Logo mis à jour avec succès.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erreur téléversement logo.',
      });
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    const nextErrors: { name?: string; fee?: string } = {};
    if (!newLocName.trim()) {
      nextErrors.name = 'Veuillez saisir un nom de lieu.';
    }
    const parsedFee = parseDraftNumber(newLocFee);
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 100000) {
      nextErrors.fee = 'Tarif MAD invalide.';
    }
    setLocationAddErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({ type: 'err', text: 'Veuillez vérifier les informations du lieu à ajouter.' });
      return;
    }
    const item: DeliveryLocationItem = {
      id: `loc-${Date.now()}`,
      name: newLocName.trim(),
      type: newLocType,
      fee: Math.round(parsedFee),
      active: true,
    };
    const next = [...(settings.delivery_locations || []), item];
    setNewLocName('');
    setNewLocFee('0');
    setLocationAddErrors({});
    await persistSettings('locations', { delivery_locations: next });
  };

  const handleToggleLocation = async (id: string) => {
    if (!settings) return;
    const next = (settings.delivery_locations || []).map((l) =>
      l.id === id ? { ...l, active: !l.active } : l
    );
    await persistSettings('locations', { delivery_locations: next });
  };

  const handleDeleteLocation = async (id: string) => {
    if (!settings) return;
    if (editingLocId === id) setEditingLocId(null);
    const next = (settings.delivery_locations || []).filter((l) => l.id !== id);
    await persistSettings('locations', { delivery_locations: next });
  };

  const startEditLocation = (loc: DeliveryLocationItem) => {
    setEditingLocId(loc.id);
    setEditLocName(loc.name);
    setEditLocType(loc.type);
    setEditLocFee(String(loc.fee ?? 0));
  };

  const cancelEditLocation = () => {
    setEditingLocId(null);
    setEditLocName('');
    setEditLocFee('0');
  };

  const handleSaveEditLocation = async (id: string) => {
    if (!settings || !editLocName.trim()) return;
    const parsedFee = parseDraftNumber(editLocFee);
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 100000) {
      setFeedback({ type: 'err', text: 'Veuillez saisir un tarif valide en MAD (0 ou plus).' });
      return;
    }
    const next = (settings.delivery_locations || []).map((l) =>
      l.id === id
        ? { ...l, name: editLocName.trim(), type: editLocType, fee: Math.round(parsedFee) }
        : l
    );
    setEditingLocId(null);
    await persistSettings('locations', { delivery_locations: next });
  };

  const handleMoveLocation = async (fromIndex: number, toIndex: number) => {
    if (!settings) return;
    const list = [...(settings.delivery_locations || [])];
    if (
      fromIndex < 0 ||
      fromIndex >= list.length ||
      toIndex < 0 ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const [moved] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, moved);
    await persistSettings('locations', { delivery_locations: list });
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const nextErrors: { current?: string; next?: string; confirm?: string } = {};
    if (!currentPwd.trim()) {
      nextErrors.current = 'Veuillez saisir votre mot de passe actuel.';
    }
    if (!newPwd) {
      nextErrors.next = 'Veuillez saisir un nouveau mot de passe.';
    } else if (newPwd.length < 8) {
      nextErrors.next = 'Minimum 8 caractères requis.';
    }
    if (!confirmPwd) {
      nextErrors.confirm = 'Veuillez confirmer le nouveau mot de passe.';
    } else if (newPwd !== confirmPwd) {
      nextErrors.confirm = 'Les nouveaux mots de passe ne correspondent pas.';
    }
    setSecurityErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFeedback({ type: 'err', text: 'Veuillez vérifier les champs de sécurité.' });
      return;
    }
    setSavingCard('security');
    try {
      await apiFetch('/api/admin/password', {
        method: 'PUT',
        body: JSON.stringify({ current_password: currentPwd, new_password: newPwd }),
      });
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setSecurityErrors({});
      setFeedback({ type: 'ok', text: 'Mot de passe administrateur mis à jour.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erreur modification mot de passe.',
      });
    } finally {
      setSavingCard(null);
    }
  };

  if (loading || !settings) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
          Paramètres de l&apos;entreprise
        </h1>
        <p className="text-sm text-slate-700 mt-0.5">
          Configurez votre identité, taux de change, frais de livraison aéroport/hôtel et sécurité.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          noValidate
          onSubmit={handleSaveCompany}
          data-testid="settings-company-form"
          className="min-w-0 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4 overflow-hidden"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#B9932C] flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-[#0A0A0A]">
              Informations de l&apos;entreprise
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-4 min-h-[56px]">
            <div className="w-[136px] h-[68px] bg-black rounded-xl p-1.5 border border-[#D9B44A]/55 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <img
                src={
                  !settings.logo_url || settings.logo_url === '/assets/bnloc-logo-wide-2x.png'
                    ? '/assets/aistudio/Max_a_keep_logo_as_was__re__1__12b2e2f0.png'
                    : settings.logo_url
                }
                alt={settings.agency_name || 'BN.LOC'}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src =
                    '/assets/aistudio/Max_a_keep_logo_as_was__re__1__12b2e2f0.png';
                }}
                className="w-full h-full object-contain"
              />
            </div>
            <label className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-[#0A0A0A] transition-colors text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#046C4E]" />
              <span>Changer le logo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleLogoUpload(e.target.files?.[0])}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label htmlFor="set-agency-name" className={ADMIN_LABEL_CLS}>
                Nom <span className="text-rose-600">*</span>
              </label>
              <input
                id="set-agency-name"
                type="text"
                required
                placeholder="Ex: BN.LOC"
                value={settings.agency_name}
                onChange={(e) => {
                  setSettings({ ...settings, agency_name: e.target.value });
                  if (companyErrors.agency_name) {
                    setCompanyErrors((prev) => ({ ...prev, agency_name: undefined }));
                  }
                }}
                aria-invalid={Boolean(companyErrors.agency_name)}
                className={adminControlCls(Boolean(companyErrors.agency_name))}
              />
              {companyErrors.agency_name && (
                <p className={ADMIN_ERROR_MSG_CLS}>{companyErrors.agency_name}</p>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor="set-slogan" className={ADMIN_LABEL_CLS}>Slogan</label>
              <input
                id="set-slogan"
                type="text"
                placeholder="Ex: Location de Voiture"
                value={settings.slogan}
                onChange={(e) => setSettings({ ...settings, slogan: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="set-phone" className={ADMIN_LABEL_CLS}>Téléphone</label>
              <input
                id="set-phone"
                type="text"
                placeholder="Ex: +212 600 000 000"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="set-whatsapp" className={ADMIN_LABEL_CLS}>WhatsApp</label>
              <input
                id="set-whatsapp"
                type="text"
                placeholder="Ex: +212 600 000 000"
                value={settings.whatsapp}
                onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="set-email" className={ADMIN_LABEL_CLS}>
                E-mail <span className="text-rose-600">*</span>
              </label>
              <input
                id="set-email"
                type="text"
                inputMode="email"
                required
                placeholder="Ex: contact@bnloc.com"
                value={settings.email}
                onChange={(e) => {
                  setSettings({ ...settings, email: e.target.value });
                  if (companyErrors.email) {
                    setCompanyErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
                aria-invalid={Boolean(companyErrors.email)}
                className={adminControlCls(Boolean(companyErrors.email))}
              />
              {companyErrors.email && (
                <p className={ADMIN_ERROR_MSG_CLS}>{companyErrors.email}</p>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor="set-city" className={ADMIN_LABEL_CLS}>Ville</label>
              <input
                id="set-city"
                type="text"
                placeholder="Ex: Marrakech"
                value={settings.city}
                onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
          </div>

          <div className="min-w-0">
            <label htmlFor="set-address" className={ADMIN_LABEL_CLS}>Adresse</label>
            <input
              id="set-address"
              type="text"
              placeholder="Ex: Imm 9, Jardins Abrar, Marrakech 40000"
              title={settings.address || undefined}
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              className={adminControlCls(false)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="min-w-0">
              <label htmlFor="set-maps" className={ADMIN_LABEL_CLS}>URL Google Maps</label>
              <input
                id="set-maps"
                type="text"
                placeholder="https://maps.google.com/..."
                title={settings.google_maps_url || undefined}
                value={settings.google_maps_url}
                onChange={(e) => setSettings({ ...settings, google_maps_url: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="set-hours" className={ADMIN_LABEL_CLS}>
                Horaires d&apos;ouverture
              </label>
              <input
                id="set-hours"
                type="text"
                placeholder="Ex: 24h/24 et 7j/7"
                value={settings.opening_hours}
                onChange={(e) => setSettings({ ...settings, opening_hours: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="set-facebook" className={ADMIN_LABEL_CLS}>Facebook</label>
              <input
                id="set-facebook"
                type="text"
                placeholder="https://www.facebook.com/..."
                title={settings.facebook_url || undefined}
                value={settings.facebook_url}
                onChange={(e) => setSettings({ ...settings, facebook_url: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="set-instagram" className={ADMIN_LABEL_CLS}>Instagram</label>
              <input
                id="set-instagram"
                type="text"
                placeholder="https://www.instagram.com/..."
                title={settings.instagram_url || undefined}
                value={settings.instagram_url}
                onChange={(e) => setSettings({ ...settings, instagram_url: e.target.value })}
                className={adminControlCls(false)}
              />
            </div>
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-3 min-h-[44px]">
            <button
              type="submit"
              disabled={savingCard === 'company'}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCard === 'company' ? 'Enregistrement...' : 'Enregistrer'}
            </button>
            {savedCard === 'company' && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Enregistré
              </span>
            )}
          </div>
        </form>

        <div className="space-y-6 min-w-0">
          <form
            noValidate
            onSubmit={handleSaveCurrency}
            data-testid="settings-currency-form"
            className="min-w-0 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4 overflow-hidden"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#046C4E] flex items-center justify-center shrink-0">
                <Coins className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-base text-[#0A0A0A]">Paramètres de devise</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="min-w-0">
                <label htmlFor="set-base-currency" className={ADMIN_LABEL_CLS}>Devise de base</label>
                <input
                  id="set-base-currency"
                  type="text"
                  readOnly
                  value="MAD"
                  className="w-full min-h-[42px] px-3 py-2 text-sm bg-slate-100 border border-slate-300 rounded-xl font-bold text-[#046C4E] cursor-default focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="set-rate-eur" className={ADMIN_LABEL_CLS}>
                  1 MAD → EUR <span className="text-rose-600">*</span>
                </label>
                <input
                  id="set-rate-eur"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="Ex: 0.09"
                  value={rateEurDraft}
                  onChange={(e) => {
                    setRateEurDraft(e.target.value);
                    if (currencyErrors.rate_eur) {
                      setCurrencyErrors((prev) => ({ ...prev, rate_eur: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(currencyErrors.rate_eur)}
                  className={adminControlCls(Boolean(currencyErrors.rate_eur), 'tabular-nums')}
                />
                {currencyErrors.rate_eur && (
                  <p className={ADMIN_ERROR_MSG_CLS}>{currencyErrors.rate_eur}</p>
                )}
              </div>
              <div className="min-w-0">
                <label htmlFor="set-rate-usd" className={ADMIN_LABEL_CLS}>
                  1 MAD → USD <span className="text-rose-600">*</span>
                </label>
                <input
                  id="set-rate-usd"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="Ex: 0.095"
                  value={rateUsdDraft}
                  onChange={(e) => {
                    setRateUsdDraft(e.target.value);
                    if (currencyErrors.rate_usd) {
                      setCurrencyErrors((prev) => ({ ...prev, rate_usd: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(currencyErrors.rate_usd)}
                  className={adminControlCls(Boolean(currencyErrors.rate_usd), 'tabular-nums')}
                />
                {currencyErrors.rate_usd && (
                  <p className={ADMIN_ERROR_MSG_CLS}>{currencyErrors.rate_usd}</p>
                )}
              </div>
              <div className="min-w-0">
                <label htmlFor="set-rate-gbp" className={ADMIN_LABEL_CLS}>
                  1 MAD → GBP <span className="text-rose-600">*</span>
                </label>
                <input
                  id="set-rate-gbp"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="Ex: 0.085"
                  value={rateGbpDraft}
                  onChange={(e) => {
                    setRateGbpDraft(e.target.value);
                    if (currencyErrors.rate_gbp) {
                      setCurrencyErrors((prev) => ({ ...prev, rate_gbp: undefined }));
                    }
                  }}
                  aria-invalid={Boolean(currencyErrors.rate_gbp)}
                  className={adminControlCls(Boolean(currencyErrors.rate_gbp), 'tabular-nums')}
                />
                {currencyErrors.rate_gbp && (
                  <p className={ADMIN_ERROR_MSG_CLS}>{currencyErrors.rate_gbp}</p>
                )}
              </div>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3 min-h-[44px]">
              <button
                type="submit"
                disabled={savingCard === 'currency'}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCard === 'currency' ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              {savedCard === 'currency' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  Enregistré
                </span>
              )}
            </div>
          </form>

          <form
            noValidate
            onSubmit={handleSaveDelivery}
            data-testid="settings-delivery-form"
            className="min-w-0 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4 overflow-hidden"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#B9932C] flex items-center justify-center shrink-0">
                <Plane className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-base text-[#0A0A0A]">
                Paramètres de livraison aéroport / hôtel
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0A0A] cursor-pointer">
                  <span>Service aéroport activé</span>
                  <input
                    type="checkbox"
                    checked={settings.airport_delivery_enabled}
                    onChange={(e) =>
                      setSettings({ ...settings, airport_delivery_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#046C4E] shrink-0"
                  />
                </label>
                <div>
                  <label htmlFor="set-airport-fee" className={ADMIN_LABEL_CLS}>
                    Frais aéroport par défaut (MAD) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="set-airport-fee"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Ex: 0"
                    value={airportFeeDraft}
                    onChange={(e) => {
                      setAirportFeeDraft(e.target.value);
                      if (deliveryErrors.airport_fee) {
                        setDeliveryErrors((prev) => ({ ...prev, airport_fee: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(deliveryErrors.airport_fee)}
                    className={adminControlCls(Boolean(deliveryErrors.airport_fee), 'tabular-nums')}
                  />
                  {deliveryErrors.airport_fee && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{deliveryErrors.airport_fee}</p>
                  )}
                </div>
              </div>

              <div className="min-w-0 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0A0A] cursor-pointer">
                  <span>Livraison hôtel/riad activée</span>
                  <input
                    type="checkbox"
                    checked={settings.hotel_delivery_enabled}
                    onChange={(e) =>
                      setSettings({ ...settings, hotel_delivery_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#046C4E] shrink-0"
                  />
                </label>
                <div>
                  <label htmlFor="set-hotel-fee" className={ADMIN_LABEL_CLS}>
                    Frais hôtel / riad (MAD) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="set-hotel-fee"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Ex: 0"
                    value={hotelFeeDraft}
                    onChange={(e) => {
                      setHotelFeeDraft(e.target.value);
                      if (deliveryErrors.hotel_fee) {
                        setDeliveryErrors((prev) => ({ ...prev, hotel_fee: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(deliveryErrors.hotel_fee)}
                    className={adminControlCls(Boolean(deliveryErrors.hotel_fee), 'tabular-nums')}
                  />
                  {deliveryErrors.hotel_fee && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{deliveryErrors.hotel_fee}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3 min-h-[44px]">
              <button
                type="submit"
                disabled={savingCard === 'delivery'}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCard === 'delivery' ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              {savedCard === 'delivery' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  Enregistré
                </span>
              )}
            </div>
          </form>
        </div>

        <div
          data-testid="settings-locations-card"
          className="min-w-0 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2.5 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#B9932C] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="font-bold text-base text-[#0A0A0A]">
                  Lieux &amp; tarifs de prise en charge / retour
                </h2>
                <p className={ADMIN_HELPER_CLS}>
                  Frais calculés séparément pour le départ et le retour · Total livraison = tarif départ + tarif retour (MAD).
                </p>
              </div>
            </div>
            {savedCard === 'locations' && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                Enregistré
              </span>
            )}
          </div>

          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {(settings.delivery_locations || []).map((loc, idx, list) => {
              const isEditing = editingLocId === loc.id;
              const isBusy = savingCard === 'locations';

              return (
                <div
                  key={loc.id}
                  data-testid={`location-row-${idx}`}
                  className="flex items-center justify-between gap-2.5 p-2.5 sm:p-3 rounded-xl border border-slate-200 text-xs bg-slate-50"
                >
                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        value={editLocName}
                        onChange={(e) => setEditLocName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEditLocation(loc.id);
                          } else if (e.key === 'Escape') {
                            cancelEditLocation();
                          }
                        }}
                        autoFocus
                        aria-label="Nom du lieu"
                        className="flex-1 min-w-[140px] min-h-[34px] px-2.5 py-1 text-xs bg-white text-[#0A0A0A] border border-[#046C4E] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#046C4E]/20"
                      />
                      <select
                        value={editLocType}
                        onChange={(e) => setEditLocType(e.target.value as DeliveryLocationType)}
                        aria-label="Type du lieu"
                        className="min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white text-[#0A0A0A]"
                      >
                        <option value="Aéroport">Aéroport</option>
                        <option value="Agence">Agence</option>
                        <option value="Hôtel">Hôtel</option>
                        <option value="Gare">Gare</option>
                        <option value="Ville">Ville</option>
                      </select>
                      <div className="relative flex items-center">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editLocFee}
                          onChange={(e) => setEditLocFee(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEditLocation(loc.id);
                            } else if (e.key === 'Escape') {
                              cancelEditLocation();
                            }
                          }}
                          aria-label="Tarif en MAD"
                          data-testid="edit-location-fee-input"
                          className="w-24 min-h-[34px] ps-2.5 pe-10 py-1 text-xs bg-white text-[#0A0A0A] border border-[#046C4E] rounded-lg tabular-nums font-semibold"
                        />
                        <span className="absolute end-2 text-[10px] font-bold text-slate-600 pointer-events-none">
                          MAD
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy || !editLocName.trim()}
                          onClick={() => handleSaveEditLocation(loc.id)}
                          aria-label="Enregistrer le lieu"
                          data-testid="save-location-edit-btn"
                          className="p-1.5 rounded-lg bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-50 text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditLocation}
                          aria-label="Annuler la modification"
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-[#0A0A0A] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            value={idx}
                            disabled={isBusy}
                            onChange={(e) => handleMoveLocation(idx, Number(e.target.value))}
                            aria-label={`Position de ${loc.name}`}
                            title="Ordre d'affichage"
                            className="h-7 px-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-[#0A0A0A] cursor-pointer focus:outline-none focus:border-[#046C4E]"
                          >
                            {list.map((_, pos) => (
                              <option key={pos} value={pos}>
                                #{pos + 1}
                              </option>
                            ))}
                          </select>
                          <div className="flex flex-col">
                            <button
                              type="button"
                              disabled={isBusy || idx === 0}
                              onClick={() => handleMoveLocation(idx, idx - 1)}
                              aria-label={`Monter ${loc.name}`}
                              title="Monter"
                              className="p-0.5 rounded text-slate-400 hover:text-[#0A0A0A] hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || idx === list.length - 1}
                              onClick={() => handleMoveLocation(idx, idx + 1)}
                              aria-label={`Descendre ${loc.name}`}
                              title="Descendre"
                              className="p-0.5 rounded text-slate-400 hover:text-[#0A0A0A] hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="font-bold text-[#0A0A0A] truncate">
                            {renderBrandGold(loc.name, 'BN.LOC', 'text-[#B9932C] font-bold')}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="inline-block px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700 text-[10px] font-semibold">
                              {loc.type}
                            </span>
                            <span
                              data-testid={`location-fee-badge-${idx}`}
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums border ${
                                (loc.fee || 0) === 0
                                  ? 'bg-emerald-50 text-[#046C4E] border-emerald-200'
                                  : 'bg-amber-50 text-[#B9932C] border-amber-200'
                              }`}
                            >
                              {(loc.fee || 0) === 0 ? 'Gratuit (0 MAD)' : `${loc.fee} MAD`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => startEditLocation(loc)}
                          aria-label={`Modifier ${loc.name}`}
                          title="Modifier le lieu et le tarif"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#046C4E] hover:bg-slate-200 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="checkbox"
                          checked={loc.active}
                          disabled={isBusy}
                          onChange={() => handleToggleLocation(loc.id)}
                          aria-label={`Activer ${loc.name}`}
                          className="w-4 h-4 accent-[#046C4E] cursor-pointer"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteLocation(loc.id)}
                          aria-label={`Supprimer ${loc.name}`}
                          title="Supprimer"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <form noValidate onSubmit={handleAddLocation} className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap gap-2 items-start">
              <div className="flex-1 min-w-[160px]">
                <input
                  type="text"
                  required
                  placeholder="Ex: Aéroport Essaouira"
                  value={newLocName}
                  onChange={(e) => {
                    setNewLocName(e.target.value);
                    if (locationAddErrors.name) {
                      setLocationAddErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  aria-label="Nom du nouveau lieu"
                  aria-invalid={Boolean(locationAddErrors.name)}
                  className={adminControlCls(Boolean(locationAddErrors.name))}
                />
                {locationAddErrors.name && (
                  <p className={ADMIN_ERROR_MSG_CLS}>{locationAddErrors.name}</p>
                )}
              </div>
              <select
                value={newLocType}
                onChange={(e) => setNewLocType(e.target.value as DeliveryLocationType)}
                aria-label="Type du nouveau lieu"
                className="min-h-[42px] px-3 py-2 text-sm font-medium border border-slate-300 hover:border-slate-400 rounded-xl bg-white text-[#0A0A0A] focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20 transition-colors"
              >
                <option value="Aéroport">Aéroport</option>
                <option value="Agence">Agence</option>
                <option value="Hôtel">Hôtel</option>
                <option value="Gare">Gare</option>
                <option value="Ville">Ville</option>
              </select>
              <div className="w-28">
                <div className="relative flex items-center">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newLocFee}
                    onChange={(e) => {
                      setNewLocFee(e.target.value);
                      if (locationAddErrors.fee) {
                        setLocationAddErrors((prev) => ({ ...prev, fee: undefined }));
                      }
                    }}
                    aria-label="Tarif du nouveau lieu en MAD"
                    placeholder="Ex: 0"
                    aria-invalid={Boolean(locationAddErrors.fee)}
                    className={adminControlCls(Boolean(locationAddErrors.fee), 'pe-11 tabular-nums font-semibold')}
                  />
                  <span className="absolute end-3 text-[11px] font-bold text-slate-600 pointer-events-none">
                    MAD
                  </span>
                </div>
                {locationAddErrors.fee && (
                  <p className={ADMIN_ERROR_MSG_CLS}>{locationAddErrors.fee}</p>
                )}
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter un lieu
              </button>
            </div>
          </form>
        </div>

        <form
          noValidate
          onSubmit={handlePasswordChange}
          className="min-w-0 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4 overflow-hidden"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200">
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-[#0A0A0A]">Sécurité</h2>
          </div>

          <div className="space-y-3.5">
            <div>
              <label htmlFor="sec-current-pwd" className={ADMIN_LABEL_CLS}>
                Mot de passe actuel <span className="text-rose-600">*</span>
              </label>
              <input
                id="sec-current-pwd"
                type="password"
                required
                placeholder="••••••••"
                value={currentPwd}
                onChange={(e) => {
                  setCurrentPwd(e.target.value);
                  if (securityErrors.current) {
                    setSecurityErrors((prev) => ({ ...prev, current: undefined }));
                  }
                }}
                aria-invalid={Boolean(securityErrors.current)}
                className={adminControlCls(Boolean(securityErrors.current))}
              />
              {securityErrors.current && (
                <p className={ADMIN_ERROR_MSG_CLS}>{securityErrors.current}</p>
              )}
            </div>
            <div>
              <label htmlFor="sec-new-pwd" className={ADMIN_LABEL_CLS}>
                Nouveau mot de passe <span className="text-rose-600">*</span>
              </label>
              <input
                id="sec-new-pwd"
                type="password"
                required
                minLength={8}
                placeholder="Minimum 8 caractères"
                value={newPwd}
                onChange={(e) => {
                  setNewPwd(e.target.value);
                  if (securityErrors.next) {
                    setSecurityErrors((prev) => ({ ...prev, next: undefined }));
                  }
                }}
                aria-invalid={Boolean(securityErrors.next)}
                className={adminControlCls(Boolean(securityErrors.next))}
              />
              {securityErrors.next && (
                <p className={ADMIN_ERROR_MSG_CLS}>{securityErrors.next}</p>
              )}
            </div>
            <div>
              <label htmlFor="sec-confirm-pwd" className={ADMIN_LABEL_CLS}>
                Confirmer le nouveau mot de passe <span className="text-rose-600">*</span>
              </label>
              <input
                id="sec-confirm-pwd"
                type="password"
                required
                minLength={8}
                placeholder="Répétez le nouveau mot de passe"
                value={confirmPwd}
                onChange={(e) => {
                  setConfirmPwd(e.target.value);
                  if (securityErrors.confirm) {
                    setSecurityErrors((prev) => ({ ...prev, confirm: undefined }));
                  }
                }}
                aria-invalid={Boolean(securityErrors.confirm)}
                className={adminControlCls(Boolean(securityErrors.confirm))}
              />
              {securityErrors.confirm && (
                <p className={ADMIN_ERROR_MSG_CLS}>{securityErrors.confirm}</p>
              )}
            </div>
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-3 min-h-[44px]">
            <button
              type="submit"
              disabled={savingCard === 'security'}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors disabled:opacity-60 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCard === 'security' ? 'Mise à jour...' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
