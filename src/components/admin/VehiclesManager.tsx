import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Wrench,
  Upload,
  X,
  AlertCircle,
  Star,
  Search,
  Cog,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
} from 'lucide-react';
import type {
  MaintenanceSchedule,
  Reservation,
  TransmissionType,
  Vehicle,
  VehicleStatus,
} from '../../types/rental';
import { apiFetch, ApiError } from '../../lib/api';
import { addDaysISO, formatMAD, todayISO } from '../../lib/rentalLogic';
import { SafeImage } from '../common/SafeImage';
import { getCategoryBadgeStyle } from '../../i18n/publicCopy';

interface VehiclesManagerProps {
  refreshSignal?: number;
  onDataChanged: () => void;
  onOpenReservation: (id: number) => void;
}

const STATUS_PILL: Record<VehicleStatus, { label: string; dot: string; bg: string; text: string }> = {
  available: { label: 'Disponible', dot: 'bg-emerald-500', bg: 'bg-emerald-50', text: 'text-[#046C4E]' },
  reserved: { label: 'Réservée', dot: 'bg-amber-500', bg: 'bg-amber-50', text: 'text-amber-700' },
  rented: { label: 'Louée', dot: 'bg-teal-500', bg: 'bg-teal-50', text: 'text-teal-700' },
  maintenance: { label: 'Maintenance', dot: 'bg-orange-500', bg: 'bg-orange-50', text: 'text-orange-700' },
};

interface TransmissionFormItem {
  transmission: TransmissionType;
  enabled: boolean;
  daily_price: string;
  total_quantity: number;
  status: VehicleStatus;
  images: string[];
}

const DEFAULT_TRANSMISSIONS_FORM = (): Record<TransmissionType, TransmissionFormItem> => ({
  Manuelle: {
    transmission: 'Manuelle',
    enabled: true,
    daily_price: '',
    total_quantity: 1,
    status: 'available',
    images: [],
  },
  Automatique: {
    transmission: 'Automatique',
    enabled: true,
    daily_price: '',
    total_quantity: 1,
    status: 'available',
    images: [],
  },
});

const EMPTY_FORM = {
  brand: '',
  model: '',
  name: '',
  year: 2026,
  category: 'Économique',
  fuel_type: 'Diesel' as Vehicle['fuel_type'],
  seats: 5,
  doors: 4,
  luggage_capacity: 3,
  air_conditioning: true,
  insurance_info: 'Assurance responsabilité civile incluse',
  description_fr: '',
  description_en: '',
  description_ar: '',
  license_plate: '',
  featured: false,
  active: true,
};

function getPositionOptionLabel(pos: number, total: number): string {
  const midPos = Math.floor((total - 1) / 2) + 1;
  if (pos === 1) return '1 · Premier';
  if (pos === 2) {
    if (total === 2) return '2 · Deuxième (Dernier)';
    if (total === 3) return '2 · Deuxième (Milieu)';
    return '2 · Deuxième';
  }
  if (pos === 3) {
    if (total === 3) return '3 · Troisième (Dernier)';
    return '3 · Troisième';
  }
  if (pos === 4) {
    if (total === 4) return '4 · Quatrième (Dernier)';
    return '4 · Quatrième';
  }
  if (total > 4 && pos === total) return `${pos} · Dernier`;
  if (total >= 5 && pos === midPos) return `${pos} · Milieu`;
  return `${pos} · Position ${pos}`;
}

export function VehiclesManager({ refreshSignal, onDataChanged }: VehiclesManagerProps) {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showInactive, setShowInactive] = useState(false);
  const [filterPickupDate, setFilterPickupDate] = useState('');
  const [filterReturnDate, setFilterReturnDate] = useState('');

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [transForm, setTransForm] = useState<Record<TransmissionType, TransmissionFormItem>>(
    DEFAULT_TRANSMISSIONS_FORM
  );
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [transPendingFiles, setTransPendingFiles] = useState<Record<TransmissionType, File[]>>({
    Manuelle: [],
    Automatique: [],
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [modalPosition, setModalPosition] = useState<number>(1);
  const [initialModalPosition, setInitialModalPosition] = useState<number>(1);
  const [orderSavingId, setOrderSavingId] = useState<number | null>(null);
  const [orderSavedToast, setOrderSavedToast] = useState<string | null>(null);

  // Maintenance drawer state
  const [maintVehicle, setMaintVehicle] = useState<Vehicle | null>(null);
  const [maintList, setMaintList] = useState<MaintenanceSchedule[]>([]);
  const [maintTitle, setMaintTitle] = useState('');
  const [maintTrans, setMaintTrans] = useState<'' | TransmissionType>('');
  const [maintStart, setMaintStart] = useState(todayISO());
  const [maintEnd, setMaintEnd] = useState(addDaysISO(todayISO(), 2));
  const [maintCost, setMaintCost] = useState('0');
  const [maintNotes, setMaintNotes] = useState('');
  const [maintError, setMaintError] = useState<string | null>(null);

  const loadVehicles = async (pDate = filterPickupDate, rDate = filterReturnDate) => {
    setLoading(true);
    try {
      const qs =
        pDate && rDate && pDate <= rDate
          ? `?pickup_date=${encodeURIComponent(pDate)}&return_date=${encodeURIComponent(rDate)}`
          : '';
      const data = await apiFetch<{ vehicles: Vehicle[] }>(`/api/admin/vehicles${qs}`);
      setVehicles(data.vehicles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement véhicules.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if ((filterPickupDate && !filterReturnDate) || (!filterPickupDate && filterReturnDate)) {
      return;
    }
    loadVehicles(filterPickupDate, filterReturnDate);
  }, [filterPickupDate, filterReturnDate, refreshSignal]);

  const categories = useMemo(
    () => Array.from(new Set(vehicles.map((v) => v.category))),
    [vehicles]
  );

  const filtered = useMemo(() => {
    return vehicles.filter((v) => {
      if (!showInactive && !v.active) return false;
      if (catFilter !== 'all' && v.category !== catFilter) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !v.name.toLowerCase().includes(q) &&
          !v.brand.toLowerCase().includes(q) &&
          !v.model.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [vehicles, showInactive, catFilter, statusFilter, search]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setTransForm(DEFAULT_TRANSMISSIONS_FORM());
    setExistingImages([]);
    setPendingFiles([]);
    setTransPendingFiles({ Manuelle: [], Automatique: [] });
    const defaultNewPos = vehicles.length + 1;
    setModalPosition(defaultNewPos);
    setInitialModalPosition(defaultNewPos);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (v: Vehicle) => {
    setEditingId(v.id);
    const currentPos = Math.max(1, vehicles.findIndex((item) => item.id === v.id) + 1);
    setModalPosition(currentPos);
    setInitialModalPosition(currentPos);
    setForm({
      brand: v.brand,
      model: v.model,
      name: v.name,
      year: v.year,
      category: v.category,
      fuel_type: v.fuel_type,
      seats: v.seats,
      doors: v.doors || 4,
      luggage_capacity: v.luggage_capacity,
      air_conditioning: v.air_conditioning,
      insurance_info: v.insurance_info,
      description_fr: v.description_fr,
      description_en: v.description_en,
      description_ar: v.description_ar,
      license_plate: v.license_plate,
      featured: v.featured,
      active: v.active,
    });

    const nextTrans = DEFAULT_TRANSMISSIONS_FORM();
    if (v.transmissions && v.transmissions.length > 0) {
      for (const tName of ['Manuelle', 'Automatique'] as TransmissionType[]) {
        const found = v.transmissions.find((t) => t.transmission === tName);
        if (found) {
          nextTrans[tName] = {
            transmission: tName,
            enabled: Boolean(found.enabled),
            daily_price: String(found.daily_price || v.daily_price || ''),
            total_quantity: found.total_quantity ?? 1,
            status: found.status || 'available',
            images: found.images || [],
          };
        } else {
          nextTrans[tName].daily_price = String(v.daily_price || '');
        }
      }
    } else {
      for (const tName of ['Manuelle', 'Automatique'] as TransmissionType[]) {
        const isPrimary = v.transmission === tName;
        nextTrans[tName] = {
          transmission: tName,
          enabled: isPrimary,
          daily_price: String(v.daily_price || ''),
          total_quantity: isPrimary ? (v.total_quantity ?? 1) : 1,
          status: isPrimary ? v.status : 'available',
          images: [],
        };
      }
    }

    setTransForm(nextTrans);
    setExistingImages(v.images);
    setPendingFiles([]);
    setTransPendingFiles({ Manuelle: [], Automatique: [] });
    setFormError(null);
    setModalOpen(true);
  };

  const handleMoveVehicle = async (vehicleId: number, targetPosition1Based: number) => {
    const currentIdx = vehicles.findIndex((item) => item.id === vehicleId);
    if (currentIdx === -1 || vehicles.length <= 1) return;
    const clampedPos = Math.max(1, Math.min(vehicles.length, Math.round(targetPosition1Based)));
    const targetIdx = clampedPos - 1;
    if (currentIdx === targetIdx) return;

    const previousVehicles = vehicles;
    const reordered = [...vehicles];
    const [movedItem] = reordered.splice(currentIdx, 1);
    reordered.splice(targetIdx, 0, movedItem);
    const optimistic = reordered.map((item, idx) => ({
      ...item,
      display_order: idx + 1,
    }));

    setVehicles(optimistic);
    setOrderSavingId(vehicleId);
    setError(null);

    try {
      const res = await apiFetch<{ ok: boolean; vehicles: Vehicle[] }>(
        '/api/admin/vehicles/order',
        {
          method: 'PUT',
          body: JSON.stringify({ ordered_ids: optimistic.map((item) => item.id) }),
        }
      );
      if (filterPickupDate && filterReturnDate && filterPickupDate <= filterReturnDate) {
        await loadVehicles(filterPickupDate, filterReturnDate);
      } else if (Array.isArray(res.vehicles)) {
        setVehicles(res.vehicles);
      }
      setOrderSavedToast(
        `${movedItem.name} : ${getPositionOptionLabel(clampedPos, optimistic.length)}`
      );
      setTimeout(() => {
        setOrderSavedToast((prev) =>
          prev?.startsWith(movedItem.name) ? null : prev
        );
      }, 3000);
      onDataChanged();
    } catch (err) {
      setVehicles(previousVehicles);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de sauvegarder le nouvel ordre.'
      );
    } finally {
      setOrderSavingId(null);
    }
  };

  const handleToggleFeatured = async (v: Vehicle) => {
    try {
      await apiFetch(`/api/admin/vehicles/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ featured: !v.featured }),
      });
      await loadVehicles();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur mise à jour.');
    }
  };

  const updateTransField = <K extends keyof TransmissionFormItem>(
    tName: TransmissionType,
    key: K,
    val: TransmissionFormItem[K]
  ) => {
    setTransForm((prev) => ({
      ...prev,
      [tName]: {
        ...prev[tName],
        [key]: val,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const transList = (['Manuelle', 'Automatique'] as TransmissionType[]).map((tName) => {
      const item = transForm[tName];
      const fallbackPrice = Number(
        item.daily_price ||
          transForm.Manuelle.daily_price ||
          transForm.Automatique.daily_price ||
          0
      );
      return {
        transmission: tName,
        enabled: item.enabled,
        daily_price: item.enabled ? Number(item.daily_price) : Math.max(1, fallbackPrice || 250),
        total_quantity: Math.max(0, Math.floor(Number(item.total_quantity ?? 0))),
        status: item.status,
        images: item.images,
      };
    });

    const enabledList = transList.filter((t) => t.enabled);
    if (enabledList.length === 0) {
      setFormError('Veuillez activer au moins une transmission (Manuelle ou Automatique).');
      return;
    }
    for (const item of enabledList) {
      if (!Number.isFinite(item.daily_price) || item.daily_price <= 0) {
        setFormError(
          `Veuillez saisir un prix journalier positif pour la transmission ${item.transmission}.`
        );
        return;
      }
    }

    const summaryPrice = Math.min(...enabledList.map((t) => t.daily_price));
    const summaryTrans = enabledList[0].transmission;
    const summaryQty = enabledList.reduce((sum, t) => sum + t.total_quantity, 0);
    const summaryStatus = enabledList[0].status;

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ...form,
        daily_price: summaryPrice,
        transmission: summaryTrans,
        total_quantity: summaryQty,
        status: summaryStatus,
        images: existingImages,
        transmissions: transList,
      };
      if (!editingId || modalPosition !== initialModalPosition) {
        payload.target_position = modalPosition;
      }
      let vehicleId = editingId;
      if (editingId) {
        await apiFetch(`/api/admin/vehicles/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        const res = await apiFetch<{ vehicle: Vehicle }>('/api/admin/vehicles', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        vehicleId = res.vehicle.id;
        setEditingId(res.vehicle.id);
        setExistingImages(res.vehicle.images || []);
        await loadVehicles();
        onDataChanged();
      }

      if (vehicleId && pendingFiles.length > 0) {
        const fd = new FormData();
        pendingFiles.forEach((f) => fd.append('photos', f));
        await apiFetch(`/api/admin/vehicles/${vehicleId}/photos`, {
          method: 'POST',
          body: fd,
        });
      }

      if (vehicleId) {
        for (const tName of ['Manuelle', 'Automatique'] as TransmissionType[]) {
          const files = transPendingFiles[tName];
          if (files.length > 0) {
            const fd = new FormData();
            files.forEach((f) => fd.append('photos', f));
            await apiFetch(
              `/api/admin/vehicles/${vehicleId}/photos?transmission=${encodeURIComponent(tName)}`,
              {
                method: 'POST',
                body: fd,
              }
            );
          }
        }
      }

      setModalOpen(false);
      await loadVehicles();
      onDataChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (v: Vehicle) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/vehicles/${v.id}`, { method: 'DELETE' });
      await loadVehicles();
      onDataChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Suppression impossible.');
    }
  };

  const openMaintenance = async (v: Vehicle) => {
    setMaintVehicle(v);
    setMaintTitle('');
    setMaintTrans('');
    setMaintError(null);
    try {
      const detail = await apiFetch<{
        vehicle: Vehicle;
        maintenance_schedules: MaintenanceSchedule[];
        reservations: Reservation[];
      }>(`/api/admin/vehicles/${v.id}`);
      setMaintList(detail.maintenance_schedules);
    } catch (err) {
      setMaintError(err instanceof ApiError ? err.message : 'Erreur chargement entretien.');
    }
  };

  const handleAddMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintVehicle) return;
    setMaintError(null);
    try {
      await apiFetch(`/api/admin/vehicles/${maintVehicle.id}/maintenance`, {
        method: 'POST',
        body: JSON.stringify({
          title: maintTitle,
          transmission: maintTrans || undefined,
          start_date: maintStart,
          end_date: maintEnd,
          cost: Number(maintCost || 0),
          notes: maintNotes,
          status: 'scheduled',
        }),
      });
      setMaintTitle('');
      setMaintNotes('');
      await openMaintenance(maintVehicle);
      await loadVehicles();
      onDataChanged();
    } catch (err) {
      setMaintError(err instanceof ApiError ? err.message : 'Impossible d’enregistrer l’entretien.');
    }
  };

  const handleCompleteMaintenance = async (mId: number) => {
    setMaintError(null);
    try {
      await apiFetch(`/api/admin/maintenance/${mId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'completed' }),
      });
      if (maintVehicle) await openMaintenance(maintVehicle);
      await loadVehicles();
      onDataChanged();
    } catch (err) {
      setMaintError(err instanceof ApiError ? err.message : 'Impossible de terminer l’entretien.');
    }
  };

  const handleDeleteMaintenance = async (mId: number) => {
    setMaintError(null);
    try {
      await apiFetch(`/api/admin/maintenance/${mId}`, { method: 'DELETE' });
      if (maintVehicle) await openMaintenance(maintVehicle);
      await loadVehicles();
      onDataChanged();
    } catch (err) {
      setMaintError(err instanceof ApiError ? err.message : 'Impossible de supprimer l’entretien.');
    }
  };

  const renderEnabledTransmissions = (v: Vehicle) => {
    const enabled = (v.transmissions || []).filter((t) => t.enabled);
    if (enabled.length === 0) {
      return [
        {
          transmission: v.transmission,
          enabled: true,
          daily_price: v.daily_price,
          total_quantity: v.total_quantity ?? 1,
          reserved_quantity: v.reserved_quantity ?? 0,
          available_quantity: v.available_quantity ?? 0,
          status: v.status,
          images: [],
        },
      ];
    }
    return enabled;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
            Gestion des voitures
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Gérez vos modèles, transmissions (Manuelle / Automatique), stocks et tarifs.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold transition-colors cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter une voiture</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {orderSavedToast && (
        <div
          data-testid="order-saved-toast"
          className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#046C4E] text-xs font-semibold flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Ordre enregistré automatiquement : {orderSavedToast}
          </span>
          <button type="button" onClick={() => setOrderSavedToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou marque..."
            className="w-full min-h-[42px] pl-10 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
          />
        </div>

        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[42px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
        >
          <option value="all">Tous</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[42px] px-3.5 py-2 text-sm border border-slate-200 rounded-xl bg-white"
        >
          <option value="all">Tous</option>
          <option value="available">Disponible</option>
          <option value="reserved">Réservée</option>
          <option value="rented">Louée</option>
          <option value="maintenance">Maintenance</option>
        </select>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="w-4 h-4 accent-[#046C4E]"
          />
          <span>Afficher les voitures inactives</span>
        </label>

        <div className="flex flex-wrap items-center gap-2 border-t sm:border-t-0 sm:border-l border-slate-200 pt-2 sm:pt-0 sm:pl-3 w-full sm:w-auto">
          <span className="text-[11px] font-semibold text-slate-500">Dispo dates :</span>
          <input
            type="date"
            aria-label="Date de départ pour vérifier la disponibilité"
            value={filterPickupDate}
            onChange={(e) => {
              const next = e.target.value;
              setFilterPickupDate(next);
              if (next && (!filterReturnDate || filterReturnDate < next)) {
                setFilterReturnDate(addDaysISO(next, 1));
              }
            }}
            className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-white"
          />
          <input
            type="date"
            aria-label="Date de retour pour vérifier la disponibilité"
            min={filterPickupDate || undefined}
            value={filterReturnDate}
            onChange={(e) => setFilterReturnDate(e.target.value)}
            className="min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-white"
          />
          {(filterPickupDate || filterReturnDate) && (
            <button
              type="button"
              onClick={() => {
                setFilterPickupDate('');
                setFilterReturnDate('');
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            Chargement de la flotte...
          </div>
        ) : (
          filtered.map((v) => {
            const st = STATUS_PILL[v.status] || STATUS_PILL.available;
            const enabledTrans = renderEnabledTransmissions(v);
            return (
              <div
                key={v.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <SafeImage
                    src={v.images[0]}
                    alt={v.name}
                    className="w-20 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-[#0A0A0A] truncate">{v.name}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {v.brand} {v.model} · {v.year}
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getCategoryBadgeStyle(v.category).pill}`}
                      >
                        {v.category}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${st.bg} ${st.text}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Per-transmission breakdown */}
                <div className="space-y-1.5">
                  {enabledTrans.map((opt) => (
                    <div
                      key={opt.transmission}
                      className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#0A0A0A]">{opt.transmission}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-extrabold text-[#046C4E] tabular-nums">
                          {formatMAD(opt.daily_price)}/j
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-semibold">
                          Tot: {opt.total_quantity ?? 1}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold">
                          Rés: {opt.reserved_quantity ?? 0}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            (opt.available_quantity ?? 0) > 0
                              ? 'bg-emerald-50 text-[#046C4E]'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          Disp: {opt.available_quantity ?? 0}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Display Order Control */}
                <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80 space-y-2">
                  {(() => {
                    const total = vehicles.length;
                    const globalPos = Math.max(1, vehicles.findIndex((item) => item.id === v.id) + 1);
                    const middlePos = Math.floor((total - 1) / 2) + 1;
                    const isSavingOrder = orderSavingId === v.id;
                    return (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-600">
                            Ordre d&apos;affichage
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={globalPos <= 1 || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos - 1)}
                              aria-label={`Monter ${v.name}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <select
                              aria-label={`Position d'affichage pour ${v.name}`}
                              value={globalPos}
                              disabled={isSavingOrder}
                              onChange={(e) => handleMoveVehicle(v.id, Number(e.target.value))}
                              className="min-h-[34px] px-2 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white text-[#0A0A0A]"
                            >
                              {vehicles.map((_, idx) => {
                                const pos = idx + 1;
                                return (
                                  <option key={pos} value={pos}>
                                    {getPositionOptionLabel(pos, total)}
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              type="button"
                              disabled={globalPos >= total || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos + 1)}
                              aria-label={`Descendre ${v.name}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={globalPos === 1 || isSavingOrder}
                            onClick={() => handleMoveVehicle(v.id, 1)}
                            className="py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                          >
                            Haut (1er)
                          </button>
                          <button
                            type="button"
                            disabled={globalPos === middlePos || isSavingOrder}
                            onClick={() => handleMoveVehicle(v.id, middlePos)}
                            className="py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                          >
                            Milieu
                          </button>
                          <button
                            type="button"
                            disabled={globalPos === total || isSavingOrder}
                            onClick={() => handleMoveVehicle(v.id, total)}
                            className="py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                          >
                            Bas (Dernier)
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-between text-xs bg-slate-50 rounded-xl px-3 py-2">
                  <span className="text-slate-500 font-medium">
                    Total flotte : <strong className="text-[#0A0A0A]">{v.total_quantity ?? 1}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleFeatured(v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        v.featured ? 'text-[#D9B44A] fill-[#D9B44A]' : 'text-slate-300'
                      }`}
                    />
                    Vedette
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(v)}
                    className="min-h-[40px] rounded-xl border border-slate-200 text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => openMaintenance(v)}
                    className="min-h-[40px] rounded-xl border border-orange-200 bg-orange-50 text-xs font-semibold text-orange-700 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Entretien
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(v)}
                    className="min-h-[40px] rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Suppr.
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                <th className="py-3.5 px-4">Ordre</th>
                <th className="py-3.5 px-4">Voiture</th>
                <th className="py-3.5 px-4">Catégorie</th>
                <th className="py-3.5 px-4">Transmissions & Tarifs</th>
                <th className="py-3.5 px-4 text-center">Flotte (Total / Rés. / Disp.)</th>
                <th className="py-3.5 px-4 text-center">En vedette</th>
                <th className="py-3.5 px-4">Statut</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                    Chargement de la flotte...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    Aucun véhicule trouvé.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => {
                  const st = STATUS_PILL[v.status] || STATUS_PILL.available;
                  const enabledTrans = renderEnabledTransmissions(v);
                  const total = vehicles.length;
                  const globalPos = Math.max(1, vehicles.findIndex((item) => item.id === v.id) + 1);
                  const middlePos = Math.floor((total - 1) / 2) + 1;
                  const isSavingOrder = orderSavingId === v.id;
                  return (
                    <tr
                      key={v.id}
                      data-testid={`admin-vehicle-row-${v.id}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={globalPos <= 1 || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos - 1)}
                              data-testid={`move-up-${v.id}`}
                              title="Monter"
                              aria-label={`Monter ${v.name}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <select
                              data-testid={`order-select-${v.id}`}
                              aria-label={`Ordre d'affichage pour ${v.name}`}
                              value={globalPos}
                              disabled={isSavingOrder}
                              onChange={(e) => handleMoveVehicle(v.id, Number(e.target.value))}
                              className="min-h-[32px] px-2 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white text-[#0A0A0A] focus:outline-none focus:ring-2 focus:ring-[#046C4E]/30 cursor-pointer"
                            >
                              {vehicles.map((_, idx) => {
                                const pos = idx + 1;
                                return (
                                  <option key={pos} value={pos}>
                                    {getPositionOptionLabel(pos, total)}
                                  </option>
                                );
                              })}
                            </select>
                            <button
                              type="button"
                              disabled={globalPos >= total || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos + 1)}
                              data-testid={`move-down-${v.id}`}
                              title="Descendre"
                              aria-label={`Descendre ${v.name}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1 text-[10px]">
                            <button
                              type="button"
                              disabled={globalPos === 1 || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, 1)}
                              data-testid={`move-top-${v.id}`}
                              className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-600 disabled:opacity-35 cursor-pointer"
                            >
                              Haut
                            </button>
                            <button
                              type="button"
                              disabled={globalPos === middlePos || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, middlePos)}
                              data-testid={`move-middle-${v.id}`}
                              className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-600 disabled:opacity-35 cursor-pointer"
                            >
                              Milieu
                            </button>
                            <button
                              type="button"
                              disabled={globalPos === total || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, total)}
                              data-testid={`move-bottom-${v.id}`}
                              className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-600 disabled:opacity-35 cursor-pointer"
                            >
                              Bas
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-3.5">
                          <SafeImage
                            src={v.images[0]}
                            alt={v.name}
                            className="w-16 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                          <div>
                            <div className="font-bold text-[#0A0A0A] text-sm">{v.name}</div>
                            <div className="text-xs text-slate-400">
                              {v.brand} {v.model} · {v.year}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-full border text-xs font-medium ${getCategoryBadgeStyle(v.category).pill}`}
                        >
                          {v.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="space-y-1">
                          {enabledTrans.map((opt) => (
                            <div key={opt.transmission} className="flex items-center gap-2 text-xs">
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold min-w-[82px] text-center">
                                {opt.transmission}
                              </span>
                              <span className="font-bold text-[#046C4E] tabular-nums">
                                {formatMAD(opt.daily_price)}/j
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="space-y-1 inline-flex flex-col items-center">
                          {enabledTrans.map((opt) => (
                            <div
                              key={opt.transmission}
                              className="inline-flex items-center gap-1 text-[11px] tabular-nums"
                            >
                              <span className="text-slate-400 font-semibold w-10 text-left">
                                {opt.transmission === 'Automatique' ? 'Auto' : 'Man.'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0A0A0A] font-bold">
                                {opt.total_quantity ?? 1}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold">
                                {opt.reserved_quantity ?? 0}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold ${
                                  (opt.available_quantity ?? 0) > 0
                                    ? 'bg-emerald-50 text-[#046C4E]'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {opt.available_quantity ?? 0}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleFeatured(v)}
                          aria-label={`Basculer vedette pour ${v.name}`}
                          className="p-1.5 rounded-lg hover:bg-amber-50 cursor-pointer"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              v.featured ? 'text-[#D9B44A] fill-[#D9B44A]' : 'text-slate-300'
                            }`}
                          />
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${st.bg} ${st.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(v)}
                            data-testid={`edit-vehicle-${v.id}`}
                            title="Modifier"
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-[#0A0A0A] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openMaintenance(v)}
                            title="Maintenance"
                            className="p-2 rounded-lg border border-orange-200 text-orange-600 hover:bg-orange-50 cursor-pointer"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(v)}
                            title="Supprimer"
                            className="p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Vehicle Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0A0A0A]/60 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="veh-modal-title"
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-100 flex items-start justify-between">
              <div>
                <h2 id="veh-modal-title" className="text-lg font-extrabold text-[#0A0A0A]">
                  {editingId ? 'Modifier la voiture' : 'Ajouter une voiture'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configurez le modèle et ses transmissions (Manuelle / Automatique) avec tarifs et quantités indépendants.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Marque *</label>
                  <input
                    type="text"
                    required
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Modèle *</label>
                  <input
                    type="text"
                    required
                    value={form.model}
                    onChange={(e) => setForm({ ...form, model: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">
                    Nom d&apos;affichage *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Année *</label>
                  <input
                    type="number"
                    required
                    value={form.year}
                    onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Catégorie</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Économique">Économique</option>
                    <option value="Compacte">Compacte</option>
                    <option value="SUV">SUV</option>
                    <option value="Premium">Premium</option>
                    <option value="Luxe">Luxe</option>
                    <option value="Familiale">Familiale</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Carburant</label>
                  <select
                    value={form.fuel_type}
                    onChange={(e) =>
                      setForm({ ...form, fuel_type: e.target.value as Vehicle['fuel_type'] })
                    }
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Diesel">Diesel</option>
                    <option value="Essence">Essence</option>
                    <option value="Hybride">Hybride</option>
                    <option value="Électrique">Électrique</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Places *</label>
                  <input
                    type="number"
                    required
                    min={2}
                    max={15}
                    value={form.seats}
                    onChange={(e) => setForm({ ...form, seats: Number(e.target.value) })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Portes *</label>
                  <input
                    type="number"
                    required
                    min={2}
                    max={6}
                    value={form.doors}
                    onChange={(e) => setForm({ ...form, doors: Number(e.target.value) })}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0A0A0A] mb-1">
                    Position d&apos;affichage sur le site
                  </label>
                  <select
                    value={modalPosition}
                    onChange={(e) => setModalPosition(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {Array.from(
                      { length: editingId ? Math.max(1, vehicles.length) : vehicles.length + 1 },
                      (_, idx) => {
                        const pos = idx + 1;
                        const totalForModal = editingId
                          ? Math.max(1, vehicles.length)
                          : vehicles.length + 1;
                        return (
                          <option key={pos} value={pos}>
                            {getPositionOptionLabel(pos, totalForModal)}
                          </option>
                        );
                      }
                    )}
                  </select>
                </div>
              </div>

              {/* Independent Manual & Automatic Transmission Configuration */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <Cog className="w-4 h-4 text-[#046C4E]" />
                  <h3 className="text-sm font-extrabold text-[#0A0A0A]">
                    Options de transmission (Manuelle &amp; Automatique)
                  </h3>
                </div>
                <p className="text-[11px] text-slate-500">
                  Activez une ou deux transmissions pour ce modèle. Chaque transmission dispose de son propre prix journalier, quantité physique (privée) et statut de disponibilité.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(['Manuelle', 'Automatique'] as TransmissionType[]).map((tName) => {
                    const item = transForm[tName];
                    const tFiles = transPendingFiles[tName];
                    return (
                      <div
                        key={tName}
                        className={`rounded-2xl border-2 p-4 space-y-3 transition-colors ${
                          item.enabled
                            ? 'border-[#046C4E]/40 bg-emerald-50/40'
                            : 'border-slate-200 bg-slate-50/70 opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              data-testid={`trans-enabled-${tName}`}
                              checked={item.enabled}
                              onChange={(e) => updateTransField(tName, 'enabled', e.target.checked)}
                              className="w-4 h-4 accent-[#046C4E]"
                            />
                            <span className="font-extrabold text-sm text-[#0A0A0A]">
                              Transmission {tName}
                            </span>
                          </label>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              item.enabled
                                ? 'bg-emerald-50 text-[#046C4E]'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {item.enabled ? 'Activée' : 'Désactivée'}
                          </span>
                        </div>

                        {item.enabled && (
                          <div className="space-y-3 pt-1">
                            <div>
                              <label className="block text-[11px] font-bold text-[#0A0A0A] mb-1">
                                Prix par jour (MAD) *
                              </label>
                              <input
                                type="number"
                                min={1}
                                required={item.enabled}
                                data-testid={`trans-price-${tName}`}
                                value={item.daily_price}
                                onChange={(e) =>
                                  updateTransField(tName, 'daily_price', e.target.value)
                                }
                                placeholder="Ex: 350"
                                className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-200 rounded-xl bg-white"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-[#0A0A0A] mb-1">
                                  Quantité (unités) *
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={10000}
                                  required={item.enabled}
                                  data-testid={`trans-qty-${tName}`}
                                  value={item.total_quantity}
                                  onChange={(e) =>
                                    updateTransField(
                                      tName,
                                      'total_quantity',
                                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                                    )
                                  }
                                  className="w-full min-h-[38px] px-3 py-1.5 text-sm border border-slate-200 rounded-xl bg-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-[#0A0A0A] mb-1">
                                  Statut
                                </label>
                                <select
                                  data-testid={`trans-status-${tName}`}
                                  value={item.status}
                                  onChange={(e) =>
                                    updateTransField(
                                      tName,
                                      'status',
                                      e.target.value as VehicleStatus
                                    )
                                  }
                                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-white"
                                >
                                  <option value="available">Disponible</option>
                                  <option value="reserved">Réservée</option>
                                  <option value="rented">Louée</option>
                                  <option value="maintenance">Maintenance</option>
                                </select>
                              </div>
                            </div>

                            {/* Optional per-transmission photos */}
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-slate-600">
                                Photos spécifiques ({tName})
                              </div>
                              {item.images.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {item.images.map((img, i) => (
                                    <div
                                      key={i}
                                      className="relative w-14 h-10 rounded-lg overflow-hidden border border-slate-200"
                                    >
                                      <SafeImage
                                        src={img}
                                        alt={`${tName} ${i + 1}`}
                                        className="w-full h-full object-cover"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateTransField(
                                            tName,
                                            'images',
                                            item.images.filter((_, idx) => idx !== i)
                                          )
                                        }
                                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                                      >
                                        <X className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <label className="flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-xl text-[11px] font-semibold text-slate-600 hover:border-[#046C4E] hover:text-[#046C4E] cursor-pointer bg-white">
                                <Upload className="w-3.5 h-3.5" />
                                <span>
                                  {tFiles.length > 0
                                    ? `${tFiles.length} photo(s) prête(s)`
                                    : `Ajouter photo (${tName})`}
                                </span>
                                <input
                                  type="file"
                                  multiple
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(e) =>
                                    setTransPendingFiles((prev) => ({
                                      ...prev,
                                      [tName]: Array.from(e.target.files || []),
                                    }))
                                  }
                                  className="sr-only"
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-1">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.air_conditioning}
                    onChange={(e) => setForm({ ...form, air_conditioning: e.target.checked })}
                    className="w-4 h-4 accent-[#046C4E]"
                  />
                  <span>Climatisation</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#0A0A0A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                    className="w-4 h-4 accent-[#046C4E]"
                  />
                  <span>En vedette sur l&apos;accueil</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description_fr}
                  onChange={(e) => setForm({ ...form, description_fr: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0A0A0A] mb-1">
                  Informations d&apos;assurance
                </label>
                <textarea
                  rows={2}
                  value={form.insurance_info}
                  onChange={(e) => setForm({ ...form, insurance_info: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              {/* General Model Photos */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#0A0A0A]">
                  Photos principales du modèle
                </label>
                {existingImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {existingImages.map((img, i) => (
                      <div key={i} className="relative w-20 h-14 rounded-lg overflow-hidden border border-slate-200">
                        <SafeImage src={img} alt="Photo" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() =>
                            setExistingImages((prev) => prev.filter((_, idx) => idx !== i))
                          }
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <label className="flex items-center justify-center gap-2 px-4 py-4 border-2 border-dashed border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:border-[#046C4E] hover:text-[#046C4E] cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>
                    {pendingFiles.length > 0
                      ? `${pendingFiles.length} photo(s) prête(s) à importer`
                      : 'Téléverser des photos (JPG, PNG, WEBP)'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setPendingFiles(Array.from(e.target.files || []))}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Maintenance Modal */}
      {maintVehicle && (
        <div
          className="fixed inset-0 z-50 bg-[#0A0A0A]/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#D9B44A]" />
                <span className="font-bold text-sm">Maintenance · {maintVehicle.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setMaintVehicle(null)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {maintError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{maintError}</span>
                </div>
              )}
              <form onSubmit={handleAddMaintenance} className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="text-xs font-bold text-[#0A0A0A]">Bloquer une période d&apos;entretien</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Ex: Vidange & contrôle freins"
                    value={maintTitle}
                    onChange={(e) => setMaintTitle(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                  <select
                    value={maintTrans}
                    onChange={(e) => setMaintTrans(e.target.value as '' | TransmissionType)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">Toutes transmissions</option>
                    <option value="Manuelle">Manuelle uniquement</option>
                    <option value="Automatique">Automatique uniquement</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="date"
                    required
                    value={maintStart}
                    onChange={(e) => setMaintStart(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                  <input
                    type="date"
                    required
                    min={maintStart}
                    value={maintEnd}
                    onChange={(e) => setMaintEnd(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    placeholder="Coût (MAD)"
                    value={maintCost}
                    onChange={(e) => setMaintCost(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold cursor-pointer"
                  >
                    Planifier
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {maintList.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-4">
                    Aucun entretien enregistré pour ce véhicule.
                  </p>
                ) : (
                  maintList.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#0A0A0A]">
                          {m.title}{' '}
                          {m.transmission && (
                            <span className="ms-1 px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 text-[10px]">
                              {m.transmission}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 font-mono">
                          {m.start_date} → {m.end_date} · {formatMAD(m.cost)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {m.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleCompleteMaintenance(m.id)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 text-[#046C4E] font-semibold cursor-pointer"
                          >
                            Terminer
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteMaintenance(m.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
