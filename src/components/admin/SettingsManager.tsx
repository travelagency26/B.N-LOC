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

export function SettingsManager() {
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCard, setSavingCard] = useState<string | null>(null);
  const [savedCard, setSavedCard] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Editable string drafts for numeric fields so users can clear/type decimals cleanly
  const [rateEurDraft, setRateEurDraft] = useState('0.09');
  const [rateUsdDraft, setRateUsdDraft] = useState('0.095');
  const [rateGbpDraft, setRateGbpDraft] = useState('0.085');
  const [airportFeeDraft, setAirportFeeDraft] = useState('150');
  const [hotelFeeDraft, setHotelFeeDraft] = useState('100');

  // Add new delivery location form
  const [newLocName, setNewLocName] = useState('');
  const [newLocType, setNewLocType] = useState<DeliveryLocationType>('Aéroport');
  const [newLocFee, setNewLocFee] = useState('0');

  // Inline edit delivery location state
  const [editingLocId, setEditingLocId] = useState<string | null>(null);
  const [editLocName, setEditLocName] = useState('');
  const [editLocType, setEditLocType] = useState<DeliveryLocationType>('Aéroport');
  const [editLocFee, setEditLocFee] = useState('0');

  // Password form
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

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
      // Keep `locations` string array in sync with active `delivery_locations`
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
    const trimmedEmail = settings.email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFeedback({ type: 'err', text: 'Veuillez saisir une adresse e-mail valide.' });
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
    if (
      !Number.isFinite(rate_eur) ||
      rate_eur <= 0 ||
      !Number.isFinite(rate_usd) ||
      rate_usd <= 0 ||
      !Number.isFinite(rate_gbp) ||
      rate_gbp <= 0
    ) {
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
    if (
      !Number.isFinite(airport_delivery_fee) ||
      airport_delivery_fee < 0 ||
      !Number.isFinite(hotel_delivery_fee) ||
      hotel_delivery_fee < 0
    ) {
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
    if (!settings || !newLocName.trim()) return;
    const parsedFee = parseDraftNumber(newLocFee);
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 100000) {
      setFeedback({ type: 'err', text: 'Veuillez saisir un tarif valide en MAD (0 ou plus).' });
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
    if (newPwd !== confirmPwd) {
      setFeedback({ type: 'err', text: 'Les nouveaux mots de passe ne correspondent pas.' });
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
        <p className="text-sm text-slate-500 mt-0.5">
          Configurez votre identité, taux de change, frais de livraison aéroport/hôtel et sécurité.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-[#046C4E]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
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

      {/* 2-Column 5-Card Grid matching screenshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Card 1: Informations de l'entreprise */}
        <form
          noValidate
          onSubmit={handleSaveCompany}
          data-testid="settings-company-form"
          className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-[#0A0A0A] flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-[#0A0A0A]">
              Informations de l&apos;entreprise
            </h2>
          </div>

          {/* Logo Preview + Upload */}
          <div className="flex items-center gap-4">
            <div className="bg-black rounded-xl px-3 py-2 border border-[#D9B44A]/30">
              <img
                src={settings.logo_url}
                alt={settings.agency_name}
                className="h-10 w-auto object-contain"
              />
            </div>
            <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0A0A0A] inline-flex items-center gap-1.5 cursor-pointer">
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
            <div>
              <label htmlFor="set-agency-name" className="block text-xs font-bold text-slate-600 mb-1">Nom</label>
              <input
                id="set-agency-name"
                type="text"
                value={settings.agency_name}
                onChange={(e) => setSettings({ ...settings, agency_name: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-slogan" className="block text-xs font-bold text-slate-600 mb-1">Slogan</label>
              <input
                id="set-slogan"
                type="text"
                value={settings.slogan}
                onChange={(e) => setSettings({ ...settings, slogan: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-phone" className="block text-xs font-bold text-slate-600 mb-1">Téléphone</label>
              <input
                id="set-phone"
                type="text"
                value={settings.phone}
                onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-whatsapp" className="block text-xs font-bold text-slate-600 mb-1">WhatsApp</label>
              <input
                id="set-whatsapp"
                type="text"
                value={settings.whatsapp}
                onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-email" className="block text-xs font-bold text-slate-600 mb-1">E-mail</label>
              <input
                id="set-email"
                type="text"
                inputMode="email"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-city" className="block text-xs font-bold text-slate-600 mb-1">Ville</label>
              <input
                id="set-city"
                type="text"
                value={settings.city}
                onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-address" className="block text-xs font-bold text-slate-600 mb-1">Adresse</label>
            <input
              id="set-address"
              type="text"
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="set-maps" className="block text-xs font-bold text-slate-600 mb-1">URL Google Maps</label>
              <input
                id="set-maps"
                type="text"
                placeholder="https://maps.google.com/..."
                value={settings.google_maps_url}
                onChange={(e) => setSettings({ ...settings, google_maps_url: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-hours" className="block text-xs font-bold text-slate-600 mb-1">
                Horaires d&apos;ouverture
              </label>
              <input
                id="set-hours"
                type="text"
                value={settings.opening_hours}
                onChange={(e) => setSettings({ ...settings, opening_hours: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-facebook" className="block text-xs font-bold text-slate-600 mb-1">Facebook</label>
              <input
                id="set-facebook"
                type="text"
                value={settings.facebook_url}
                onChange={(e) => setSettings({ ...settings, facebook_url: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label htmlFor="set-instagram" className="block text-xs font-bold text-slate-600 mb-1">Instagram</label>
              <input
                id="set-instagram"
                type="text"
                value={settings.instagram_url}
                onChange={(e) => setSettings({ ...settings, instagram_url: e.target.value })}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={savingCard === 'company'}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCard === 'company' ? 'Enregistrement...' : 'Enregistrer'}
            </button>
            {savedCard === 'company' && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#046C4E]">
                <CheckCircle2 className="w-4 h-4" />
                Enregistré
              </span>
            )}
          </div>
        </form>

        {/* Right Column stack: Currency + Delivery + Locations + Security */}
        <div className="space-y-6">
          {/* Card 2: Paramètres de devise */}
          <form
            noValidate
            onSubmit={handleSaveCurrency}
            data-testid="settings-currency-form"
            className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#046C4E] flex items-center justify-center">
                <Coins className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-base text-[#0A0A0A]">Paramètres de devise</h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="set-base-currency" className="block text-xs font-bold text-slate-600 mb-1">Devise de base</label>
                <input
                  id="set-base-currency"
                  type="text"
                  readOnly
                  value="MAD"
                  className="w-full min-h-[40px] px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl font-bold text-[#0A0A0A]"
                />
              </div>
              <div>
                <label htmlFor="set-rate-eur" className="block text-xs font-bold text-slate-600 mb-1">1 MAD → EUR</label>
                <input
                  id="set-rate-eur"
                  type="text"
                  inputMode="decimal"
                  value={rateEurDraft}
                  onChange={(e) => setRateEurDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="set-rate-usd" className="block text-xs font-bold text-slate-600 mb-1">1 MAD → USD</label>
                <input
                  id="set-rate-usd"
                  type="text"
                  inputMode="decimal"
                  value={rateUsdDraft}
                  onChange={(e) => setRateUsdDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="set-rate-gbp" className="block text-xs font-bold text-slate-600 mb-1">1 MAD → GBP</label>
                <input
                  id="set-rate-gbp"
                  type="text"
                  inputMode="decimal"
                  value={rateGbpDraft}
                  onChange={(e) => setRateGbpDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingCard === 'currency'}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCard === 'currency' ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              {savedCard === 'currency' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#046C4E]">
                  <CheckCircle2 className="w-4 h-4" />
                  Enregistré
                </span>
              )}
            </div>
          </form>

          {/* Card 3: Paramètres de livraison aéroport / hôtel */}
          <form
            noValidate
            onSubmit={handleSaveDelivery}
            data-testid="settings-delivery-form"
            className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                <Plane className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-base text-[#0A0A0A]">
                Paramètres de livraison aéroport / hôtel
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0A0A] cursor-pointer">
                  <span>Service aéroport activé</span>
                  <input
                    type="checkbox"
                    checked={settings.airport_delivery_enabled}
                    onChange={(e) =>
                      setSettings({ ...settings, airport_delivery_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#046C4E]"
                  />
                </label>
                <div>
                  <label htmlFor="set-airport-fee" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Frais aéroport par défaut (MAD)
                  </label>
                  <input
                    id="set-airport-fee"
                    type="text"
                    inputMode="decimal"
                    value={airportFeeDraft}
                    onChange={(e) => setAirportFeeDraft(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0A0A] cursor-pointer">
                  <span>Livraison hôtel/riad activée</span>
                  <input
                    type="checkbox"
                    checked={settings.hotel_delivery_enabled}
                    onChange={(e) =>
                      setSettings({ ...settings, hotel_delivery_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#046C4E]"
                  />
                </label>
                <div>
                  <label htmlFor="set-hotel-fee" className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Frais hôtel / riad (MAD)
                  </label>
                  <input
                    id="set-hotel-fee"
                    type="text"
                    inputMode="decimal"
                    value={hotelFeeDraft}
                    onChange={(e) => setHotelFeeDraft(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingCard === 'delivery'}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCard === 'delivery' ? 'Enregistrement...' : 'Enregistrer'}
              </button>
              {savedCard === 'delivery' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#046C4E]">
                  <CheckCircle2 className="w-4 h-4" />
                  Enregistré
                </span>
              )}
            </div>
          </form>
        </div>

        {/* Card 4: Lieux & tarifs de prise en charge / retour */}
        <div
          data-testid="settings-locations-card"
          className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-base text-[#0A0A0A]">
                  Lieux &amp; tarifs de prise en charge / retour
                </h2>
                <p className="text-[11px] text-slate-500">
                  Frais calculés séparément pour le départ et le retour · Total livraison = tarif départ + tarif retour (MAD).
                </p>
              </div>
            </div>
            {savedCard === 'locations' && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#046C4E] shrink-0">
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
                  className="flex items-center justify-between gap-2.5 p-2.5 sm:p-3 rounded-xl border border-slate-200 text-xs bg-white"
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
                        className="flex-1 min-w-[140px] min-h-[34px] px-2.5 py-1 text-xs border border-[#046C4E] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#046C4E]/20"
                      />
                      <select
                        value={editLocType}
                        onChange={(e) => setEditLocType(e.target.value as DeliveryLocationType)}
                        aria-label="Type du lieu"
                        className="min-h-[34px] px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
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
                          className="w-24 min-h-[34px] ps-2.5 pe-10 py-1 text-xs border border-[#046C4E] rounded-lg tabular-nums font-semibold"
                        />
                        <span className="absolute end-2 text-[10px] font-bold text-slate-400 pointer-events-none">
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
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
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
                            className="h-7 px-1.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-[#0A0A0A] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#046C4E]/30"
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
                              className="p-0.5 rounded text-slate-500 hover:text-[#0A0A0A] hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || idx === list.length - 1}
                              onClick={() => handleMoveLocation(idx, idx + 1)}
                              aria-label={`Descendre ${loc.name}`}
                              title="Descendre"
                              className="p-0.5 rounded text-slate-500 hover:text-[#0A0A0A] hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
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
                            <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                              {loc.type}
                            </span>
                            <span
                              data-testid={`location-fee-badge-${idx}`}
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                                (loc.fee || 0) === 0
                                  ? 'bg-emerald-50 text-[#046C4E]'
                                  : 'bg-amber-50 text-amber-800'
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
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0A0A0A] hover:bg-slate-100 cursor-pointer"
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
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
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

          <form onSubmit={handleAddLocation} className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              required
              placeholder="Ex: Aéroport Essaouira"
              value={newLocName}
              onChange={(e) => setNewLocName(e.target.value)}
              className="flex-1 min-w-[150px] min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <select
              value={newLocType}
              onChange={(e) => setNewLocType(e.target.value as DeliveryLocationType)}
              className="min-h-[40px] px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white"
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
                value={newLocFee}
                onChange={(e) => setNewLocFee(e.target.value)}
                aria-label="Tarif du nouveau lieu en MAD"
                placeholder="0"
                className="w-24 min-h-[40px] ps-3 pe-10 py-2 text-xs border border-slate-200 rounded-xl tabular-nums font-semibold"
              />
              <span className="absolute end-2.5 text-[10px] font-bold text-slate-400 pointer-events-none">
                MAD
              </span>
            </div>
            <button
              type="submit"
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Ajouter un lieu
            </button>
          </form>
        </div>

        {/* Card 5: Sécurité */}
        <form
          onSubmit={handlePasswordChange}
          className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-[#0A0A0A]">Sécurité</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Mot de passe actuel
              </label>
              <input
                type="password"
                required
                value={currentPwd}
                onChange={(e) => setCurrentPwd(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nouveau mot de passe
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Confirmer le nouveau mot de passe
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingCard === 'security'}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {savingCard === 'security' ? 'Mise à jour...' : 'Enregistrer'}
          </button>
        </form>
      </div>
    </div>
  );
}
