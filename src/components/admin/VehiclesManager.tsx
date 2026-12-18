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
  ChevronUp,
  ChevronDown,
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
import {
  ADMIN_LABEL_CLS,
  ADMIN_HELPER_CLS,
  ADMIN_ERROR_MSG_CLS,
  adminControlCls,
  adminTextareaCls,
} from './adminFormStyles';

interface VehiclesManagerProps {
  refreshSignal?: number;
  onDataChanged: () => void;
  onOpenReservation: (id: number) => void;
}

const STATUS_PILL: Record<VehicleStatus, { label: string; dot: string; bg: string; text: string }> = {
  available: {
    label: 'Disponible',
    dot: 'bg-emerald-500',
    bg: 'bg-emerald-50 border border-emerald-200',
    text: 'text-emerald-700',
  },
  reserved: {
    label: 'Réservée',
    dot: 'bg-amber-500',
    bg: 'bg-amber-50 border border-amber-200',
    text: 'text-amber-700',
  },
  rented: {
    label: 'Louée',
    dot: 'bg-teal-500',
    bg: 'bg-teal-50 border border-teal-200',
    text: 'text-teal-700',
  },
  maintenance: {
    label: 'Maintenance',
    dot: 'bg-orange-500',
    bg: 'bg-orange-50 border border-orange-200',
    text: 'text-orange-700',
  },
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
  const [fieldErrors, setFieldErrors] = useState<{
    brand?: string;
    model?: string;
    name?: string;
    year?: string;
    seats?: string;
    doors?: string;
    price_Manuelle?: string;
    price_Automatique?: string;
    qty_Manuelle?: string;
    qty_Automatique?: string;
  }>({});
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
  const [maintFieldErrors, setMaintFieldErrors] = useState<{
    title?: string;
    start?: string;
    end?: string;
  }>({});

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

  const MAX_FEATURED = 8;
  const featuredCount = useMemo(
    () => vehicles.filter((v) => v.featured && v.active).length,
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
    setFieldErrors({});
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
    setFieldErrors({});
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
      setOrderSavedToast(`${movedItem.name} : #${clampedPos}`);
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
    if (!v.featured && v.active && featuredCount >= MAX_FEATURED) {
      setError(
        'Maximum 8 véhicules peuvent être mis en vedette sur la page d’accueil. Désélectionnez-en un autre d’abord.'
      );
      return;
    }
    setError(null);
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

    const nextErrors: typeof fieldErrors = {};
    if (!form.brand.trim()) nextErrors.brand = 'La marque est requise.';
    if (!form.model.trim()) nextErrors.model = 'Le modèle est requis.';
    if (!form.name.trim()) nextErrors.name = "Le nom d'affichage est requis.";
    if (!Number.isFinite(form.year) || form.year < 1980 || form.year > 2100) {
      nextErrors.year = 'Veuillez saisir une année valide.';
    }
    if (!Number.isFinite(form.seats) || form.seats < 2 || form.seats > 15) {
      nextErrors.seats = 'Entre 2 et 15 places.';
    }
    if (!Number.isFinite(form.doors) || form.doors < 2 || form.doors > 6) {
      nextErrors.doors = 'Entre 2 et 6 portes.';
    }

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
    for (const item of enabledList) {
      const rawPrice = transForm[item.transmission].daily_price.trim();
      if (!rawPrice || !Number.isFinite(item.daily_price) || item.daily_price <= 0) {
        if (item.transmission === 'Manuelle') {
          nextErrors.price_Manuelle = 'Prix journalier positif requis.';
        } else {
          nextErrors.price_Automatique = 'Prix journalier positif requis.';
        }
      }
      if (!Number.isFinite(item.total_quantity) || item.total_quantity < 0) {
        if (item.transmission === 'Manuelle') {
          nextErrors.qty_Manuelle = 'Quantité valide requise.';
        } else {
          nextErrors.qty_Automatique = 'Quantité valide requise.';
        }
      }
    }

    setFieldErrors(nextErrors);
    if (enabledList.length === 0) {
      setFormError('Veuillez activer au moins une transmission (Manuelle ou Automatique).');
      return;
    }
    if (Object.keys(nextErrors).length > 0) {
      setFormError('Veuillez remplir les champs obligatoires signalés en rouge.');
      return;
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
    setMaintFieldErrors({});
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
    const nextMaintErrs: typeof maintFieldErrors = {};
    if (!maintTitle.trim()) nextMaintErrs.title = "L'intitulé de l'entretien est requis.";
    if (!maintStart) nextMaintErrs.start = 'Date de début requise.';
    if (!maintEnd) nextMaintErrs.end = 'Date de fin requise.';
    else if (maintStart && maintEnd < maintStart) nextMaintErrs.end = 'Date de fin invalide.';
    setMaintFieldErrors(nextMaintErrs);
    if (Object.keys(nextMaintErrs).length > 0) return;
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
      setMaintFieldErrors({});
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
            Gestion des voitures
          </h1>
          <p className="text-sm text-slate-700 mt-0.5">
            Gérez vos modèles, transmissions (Manuelle / Automatique), stocks et tarifs.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-sm font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Ajouter une voiture</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-3">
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
          className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between gap-3"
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

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-3.5 sm:p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou marque..."
            className={adminControlCls(false, 'pl-10')}
          />
        </div>

        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[42px] px-3.5 py-2 text-sm font-medium border border-slate-300 hover:border-slate-400 rounded-xl bg-white text-[#0A0A0A] transition-colors focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
        >
          <option value="all">Toutes catégories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[42px] px-3.5 py-2 text-sm font-medium border border-slate-300 hover:border-slate-400 rounded-xl bg-white text-[#0A0A0A] transition-colors focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
        >
          <option value="all">Tous statuts</option>
          <option value="available">Disponible</option>
          <option value="reserved">Réservée</option>
          <option value="rented">Louée</option>
          <option value="maintenance">Maintenance</option>
        </select>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="w-4 h-4 accent-[#046C4E]"
          />
          <span>Afficher les voitures inactives</span>
        </label>

        <div className="flex flex-wrap items-center gap-2 border-t sm:border-t-0 sm:border-l border-slate-200 pt-2 sm:pt-0 sm:pl-3 w-full sm:w-auto">
          <span className="text-xs font-semibold text-slate-700">Dispo dates :</span>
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
            className="min-h-[42px] px-3 py-2 text-sm font-medium border border-slate-300 hover:border-slate-400 rounded-xl bg-white text-[#0A0A0A] transition-colors focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
          />
          <input
            type="date"
            aria-label="Date de retour pour vérifier la disponibilité"
            min={filterPickupDate || undefined}
            value={filterReturnDate}
            onChange={(e) => setFilterReturnDate(e.target.value)}
            className="min-h-[42px] px-3 py-2 text-sm font-medium border border-slate-300 hover:border-slate-400 rounded-xl bg-white text-[#0A0A0A] transition-colors focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
          />
          {(filterPickupDate || filterReturnDate) && (
            <button
              type="button"
              onClick={() => {
                setFilterPickupDate('');
                setFilterReturnDate('');
              }}
              className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-semibold cursor-pointer"
            >
              Réinitialiser
            </button>
          )}
        </div>
      </div>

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
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3"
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
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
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

                <div className="space-y-1.5">
                  {enabledTrans.map((opt) => (
                    <div
                      key={opt.transmission}
                      className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#0A0A0A]">{opt.transmission}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-extrabold text-[#046C4E] tabular-nums">
                          {formatMAD(opt.daily_price)}/j
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                        <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold">
                          Tot: {opt.total_quantity ?? 1}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold">
                          Rés: {opt.reserved_quantity ?? 0}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            (opt.available_quantity ?? 0) > 0
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          Disp: {opt.available_quantity ?? 0}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-200 flex items-center justify-between gap-2">
                  {(() => {
                    const total = vehicles.length;
                    const globalPos = Math.max(1, vehicles.findIndex((item) => item.id === v.id) + 1);
                    const isSavingOrder = orderSavingId === v.id;
                    return (
                      <>
                        <span className="text-[11px] font-bold text-slate-500">
                          Ordre
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          <select
                            aria-label={`Position d'affichage pour ${v.name}`}
                            value={globalPos}
                            disabled={isSavingOrder}
                            onChange={(e) => handleMoveVehicle(v.id, Number(e.target.value))}
                            className="min-h-[30px] px-2.5 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white text-[#0A0A0A] focus:outline-none focus:border-[#046C4E] cursor-pointer"
                          >
                            {vehicles.map((_, idx) => {
                              const pos = idx + 1;
                              return (
                                <option key={pos} value={pos}>
                                  #{pos}
                                </option>
                              );
                            })}
                          </select>
                          <div className="flex flex-col items-center justify-center leading-none">
                            <button
                              type="button"
                              disabled={globalPos <= 1 || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos - 1)}
                              aria-label={`Monter ${v.name}`}
                              className="p-0.5 text-slate-500 hover:text-[#0A0A0A] disabled:text-slate-300 disabled:cursor-default cursor-pointer transition-colors"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={globalPos >= total || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos + 1)}
                              aria-label={`Descendre ${v.name}`}
                              className="p-0.5 text-slate-500 hover:text-[#0A0A0A] disabled:text-slate-300 disabled:cursor-default cursor-pointer transition-colors"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  <span className="text-slate-500 font-medium">
                    Total flotte : <strong className="text-[#0A0A0A] tabular-nums">{v.total_quantity ?? 1}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleFeatured(v)}
                    title={
                      v.featured
                        ? "Retirer de la page d'accueil"
                        : v.active && featuredCount >= MAX_FEATURED
                          ? "Maximum 8 véhicules en vedette sur la page d'accueil"
                          : "Afficher sur la page d'accueil (max 8)"
                    }
                    className={`inline-flex items-center gap-1 text-xs font-semibold text-slate-700 ${
                      !v.featured && v.active && featuredCount >= MAX_FEATURED
                        ? 'opacity-50 cursor-not-allowed'
                        : 'cursor-pointer'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${
                        v.featured ? 'text-[#D9B44A] fill-[#D9B44A]' : 'text-slate-300'
                      }`}
                    />
                    Vedette ({featuredCount}/{MAX_FEATURED})
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(v)}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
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
                    className="min-h-[40px] rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center justify-center gap-1 cursor-pointer"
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

      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <th className="py-3.5 px-4">Ordre</th>
                <th className="py-3.5 px-4">Voiture</th>
                <th className="py-3.5 px-4">Catégorie</th>
                <th className="py-3.5 px-4">Transmissions & Tarifs</th>
                <th className="py-3.5 px-4 text-center">Flotte (Total / Rés. / Disp.)</th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">
                  <span>En vedette</span>
                  <span className="ml-1 text-[11px] font-bold text-[#D9B44A] tabular-nums">
                    ({featuredCount}/{MAX_FEATURED})
                  </span>
                </th>
                <th className="py-3.5 px-4">Statut</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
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
                  const isSavingOrder = orderSavingId === v.id;
                  return (
                    <tr
                      key={v.id}
                      data-testid={`admin-vehicle-row-${v.id}`}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <select
                            data-testid={`order-select-${v.id}`}
                            aria-label={`Ordre d'affichage pour ${v.name}`}
                            value={globalPos}
                            disabled={isSavingOrder}
                            onChange={(e) => handleMoveVehicle(v.id, Number(e.target.value))}
                            className="min-h-[30px] px-2.5 py-1 text-xs font-bold border border-slate-200 rounded-lg bg-white text-[#0A0A0A] focus:outline-none focus:border-[#046C4E] cursor-pointer"
                          >
                            {vehicles.map((_, idx) => {
                              const pos = idx + 1;
                              return (
                                <option key={pos} value={pos}>
                                  #{pos}
                                </option>
                              );
                            })}
                          </select>
                          <div className="flex flex-col items-center justify-center leading-none">
                            <button
                              type="button"
                              disabled={globalPos <= 1 || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos - 1)}
                              data-testid={`move-up-${v.id}`}
                              title="Monter"
                              aria-label={`Monter ${v.name}`}
                              className="p-0.5 text-slate-500 hover:text-[#0A0A0A] disabled:text-slate-300 disabled:cursor-default cursor-pointer transition-colors"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={globalPos >= total || isSavingOrder}
                              onClick={() => handleMoveVehicle(v.id, globalPos + 1)}
                              data-testid={`move-down-${v.id}`}
                              title="Descendre"
                              aria-label={`Descendre ${v.name}`}
                              className="p-0.5 text-slate-500 hover:text-[#0A0A0A] disabled:text-slate-300 disabled:cursor-default cursor-pointer transition-colors"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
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
                            <div className="text-xs text-slate-500">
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
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-semibold min-w-[82px] text-center">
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
                              <span className="text-slate-500 font-semibold w-10 text-left">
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
                                    ? 'bg-emerald-50 text-emerald-700'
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
                          title={
                            v.featured
                              ? "Retirer de la page d'accueil"
                              : v.active && featuredCount >= MAX_FEATURED
                                ? "Maximum 8 véhicules en vedette sur la page d'accueil"
                                : "Afficher sur la page d'accueil (max 8)"
                          }
                          className={`p-1.5 rounded-lg transition-colors ${
                            !v.featured && v.active && featuredCount >= MAX_FEATURED
                              ? 'opacity-50 cursor-not-allowed'
                              : 'hover:bg-amber-50 cursor-pointer'
                          }`}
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
                            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#046C4E] hover:text-[#046C4E] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openMaintenance(v)}
                            title="Maintenance"
                            className="p-2 rounded-lg border border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 cursor-pointer"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(v)}
                            title="Supprimer"
                            className="p-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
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

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[12px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="veh-modal-title"
        >
          <div className="bg-white text-[#0A0A0A] border border-slate-200 shadow-2xl rounded-t-2xl sm:rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 sm:px-6 py-4 bg-[#0A0A0A] text-white flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="veh-modal-title" className="text-lg font-extrabold text-[#D9B44A]">
                  {editingId ? 'Modifier la voiture' : 'Ajouter une voiture'}
                </h2>
                <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                  Configurez le modèle et ses transmissions (Manuelle / Automatique) avec tarifs et quantités indépendants.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              noValidate
              className="p-5 sm:p-6 overflow-y-auto overflow-x-hidden space-y-5"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Marque <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.brand}
                    placeholder="Ex: Dacia"
                    onChange={(e) => {
                      setForm({ ...form, brand: e.target.value });
                      if (fieldErrors.brand) setFieldErrors((p) => ({ ...p, brand: undefined }));
                    }}
                    className={adminControlCls(Boolean(fieldErrors.brand))}
                  />
                  {fieldErrors.brand && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{fieldErrors.brand}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Modèle <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.model}
                    placeholder="Ex: Sandero Stepway"
                    onChange={(e) => {
                      setForm({ ...form, model: e.target.value });
                      if (fieldErrors.model) setFieldErrors((p) => ({ ...p, model: undefined }));
                    }}
                    className={adminControlCls(Boolean(fieldErrors.model))}
                  />
                  {fieldErrors.model && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{fieldErrors.model}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Nom d&apos;affichage <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    placeholder="Ex: Dacia Sandero"
                    onChange={(e) => {
                      setForm({ ...form, name: e.target.value });
                      if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                    }}
                    className={adminControlCls(Boolean(fieldErrors.name))}
                  />
                  {fieldErrors.name && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{fieldErrors.name}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Année <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    value={form.year}
                    placeholder="Ex: 2026"
                    onChange={(e) => {
                      setForm({ ...form, year: Number(e.target.value) });
                      if (fieldErrors.year) setFieldErrors((p) => ({ ...p, year: undefined }));
                    }}
                    className={adminControlCls(Boolean(fieldErrors.year), 'tabular-nums')}
                  />
                  {fieldErrors.year && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{fieldErrors.year}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>Catégorie</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className={adminControlCls(false)}
                  >
                    <option value="Économique">Économique</option>
                    <option value="Compacte">Compacte</option>
                    <option value="SUV">SUV</option>
                    <option value="Premium">Premium</option>
                    <option value="Luxe">Luxe</option>
                    <option value="Familiale">Familiale</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>Carburant</label>
                  <select
                    value={form.fuel_type}
                    onChange={(e) =>
                      setForm({ ...form, fuel_type: e.target.value as Vehicle['fuel_type'] })
                    }
                    className={adminControlCls(false)}
                  >
                    <option value="Diesel">Diesel</option>
                    <option value="Essence">Essence</option>
                    <option value="Hybride">Hybride</option>
                    <option value="Électrique">Électrique</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Places <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={2}
                    max={15}
                    value={form.seats}
                    placeholder="Ex: 5"
                    onChange={(e) => {
                      setForm({ ...form, seats: Number(e.target.value) });
                      if (fieldErrors.seats) setFieldErrors((p) => ({ ...p, seats: undefined }));
                    }}
                    className={adminControlCls(Boolean(fieldErrors.seats), 'tabular-nums')}
                  />
                  {fieldErrors.seats && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{fieldErrors.seats}</p>
                  )}
                </div>
                <div className="min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Portes <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={2}
                    max={6}
                    value={form.doors}
                    placeholder="Ex: 4"
                    onChange={(e) => {
                      setForm({ ...form, doors: Number(e.target.value) });
                      if (fieldErrors.doors) setFieldErrors((p) => ({ ...p, doors: undefined }));
                    }}
                    className={adminControlCls(Boolean(fieldErrors.doors), 'tabular-nums')}
                  />
                  {fieldErrors.doors && (
                    <p className={ADMIN_ERROR_MSG_CLS}>{fieldErrors.doors}</p>
                  )}
                </div>
                <div className="sm:col-span-2 min-w-0">
                  <label className={ADMIN_LABEL_CLS}>
                    Position d&apos;affichage sur le site
                  </label>
                  <select
                    value={modalPosition}
                    onChange={(e) => setModalPosition(Number(e.target.value))}
                    className={adminControlCls(false)}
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

              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <Cog className="w-4 h-4 text-[#046C4E]" />
                  <h3 className="text-sm font-extrabold text-[#0A0A0A]">
                    Options de transmission (Manuelle &amp; Automatique)
                  </h3>
                </div>
                <p className={ADMIN_HELPER_CLS}>
                  Activez une ou deux transmissions pour ce modèle. Chaque transmission dispose de son propre prix journalier, quantité physique (privée) et statut de disponibilité.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(['Manuelle', 'Automatique'] as TransmissionType[]).map((tName) => {
                    const item = transForm[tName];
                    const tFiles = transPendingFiles[tName];
                    const priceErr =
                      tName === 'Manuelle'
                        ? fieldErrors.price_Manuelle
                        : fieldErrors.price_Automatique;
                    const qtyErr =
                      tName === 'Manuelle'
                        ? fieldErrors.qty_Manuelle
                        : fieldErrors.qty_Automatique;
                    return (
                      <div
                        key={tName}
                        className={`min-w-0 rounded-2xl border p-4 space-y-3 transition-colors ${
                          item.enabled
                            ? 'border-[#046C4E]/45 bg-emerald-50/40'
                            : 'border-slate-200 bg-slate-50 opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              data-testid={`trans-enabled-${tName}`}
                              checked={item.enabled}
                              onChange={(e) => {
                                updateTransField(tName, 'enabled', e.target.checked);
                                setFieldErrors((p) => ({
                                  ...p,
                                  ...(tName === 'Manuelle'
                                    ? { price_Manuelle: undefined, qty_Manuelle: undefined }
                                    : { price_Automatique: undefined, qty_Automatique: undefined }),
                                }));
                              }}
                              className="w-4 h-4 accent-[#046C4E]"
                            />
                            <span className="font-extrabold text-sm text-[#0A0A0A]">
                              Transmission {tName}
                            </span>
                          </label>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              item.enabled
                                ? 'bg-emerald-50 text-[#046C4E] border-emerald-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {item.enabled ? 'Activée' : 'Désactivée'}
                          </span>
                        </div>

                        {item.enabled && (
                          <div className="space-y-3 pt-1">
                            <div className="min-w-0">
                              <label className={ADMIN_LABEL_CLS}>
                                Prix par jour (MAD) <span className="text-rose-600">*</span>
                              </label>
                              <input
                                type="number"
                                min={1}
                                required={item.enabled}
                                data-testid={`trans-price-${tName}`}
                                value={item.daily_price}
                                onChange={(e) => {
                                  updateTransField(tName, 'daily_price', e.target.value);
                                  setFieldErrors((p) => ({
                                    ...p,
                                    ...(tName === 'Manuelle'
                                      ? { price_Manuelle: undefined }
                                      : { price_Automatique: undefined }),
                                  }));
                                }}
                                placeholder="Ex: 350"
                                className={adminControlCls(Boolean(priceErr), 'tabular-nums')}
                              />
                              {priceErr && <p className={ADMIN_ERROR_MSG_CLS}>{priceErr}</p>}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="min-w-0">
                                <label className={ADMIN_LABEL_CLS}>
                                  Quantité (unités) <span className="text-rose-600">*</span>
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={10000}
                                  required={item.enabled}
                                  data-testid={`trans-qty-${tName}`}
                                  value={item.total_quantity}
                                  placeholder="Ex: 1"
                                  onChange={(e) => {
                                    updateTransField(
                                      tName,
                                      'total_quantity',
                                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                                    );
                                    setFieldErrors((p) => ({
                                      ...p,
                                      ...(tName === 'Manuelle'
                                        ? { qty_Manuelle: undefined }
                                        : { qty_Automatique: undefined }),
                                    }));
                                  }}
                                  className={adminControlCls(Boolean(qtyErr), 'tabular-nums')}
                                />
                                {qtyErr && <p className={ADMIN_ERROR_MSG_CLS}>{qtyErr}</p>}
                              </div>

                              <div className="min-w-0">
                                <label className={ADMIN_LABEL_CLS}>Statut</label>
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
                                  className={adminControlCls(false)}
                                >
                                  <option value="available">Disponible</option>
                                  <option value="reserved">Réservée</option>
                                  <option value="rented">Louée</option>
                                  <option value="maintenance">Maintenance</option>
                                </select>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="text-xs font-semibold text-slate-700">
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
                              <label className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:border-[#046C4E] hover:text-[#046C4E] cursor-pointer bg-white transition-colors">
                                <Upload className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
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

                {(() => {
                  const otherFeaturedCount = vehicles.filter(
                    (item) => item.id !== editingId && item.featured && item.active
                  ).length;
                  const modalFeaturedLimitReached =
                    !form.featured && form.active && otherFeaturedCount >= MAX_FEATURED;
                  return (
                    <label
                      className={`flex items-center gap-2.5 text-xs font-semibold text-[#0A0A0A] ${
                        modalFeaturedLimitReached ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={form.featured}
                        disabled={modalFeaturedLimitReached}
                        onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                        className="w-4 h-4 accent-[#046C4E]"
                      />
                      <span>
                        En vedette sur l&apos;accueil
                        {modalFeaturedLimitReached ? ` (max ${MAX_FEATURED}/${MAX_FEATURED} atteint)` : ''}
                      </span>
                    </label>
                  );
                })()}
              </div>

              <div className="min-w-0">
                <label className={ADMIN_LABEL_CLS}>Description</label>
                <textarea
                  rows={2}
                  value={form.description_fr}
                  placeholder="Décrivez les points forts et équipements du véhicule..."
                  onChange={(e) => setForm({ ...form, description_fr: e.target.value })}
                  className={adminTextareaCls()}
                />
              </div>

              <div className="min-w-0">
                <label className={ADMIN_LABEL_CLS}>
                  Informations d&apos;assurance
                </label>
                <textarea
                  rows={2}
                  value={form.insurance_info}
                  placeholder="Ex: Assurance responsabilité civile incluse"
                  onChange={(e) => setForm({ ...form, insurance_info: e.target.value })}
                  className={adminTextareaCls()}
                />
              </div>

              <div className="space-y-2">
                <label className={ADMIN_LABEL_CLS}>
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
                <label className="flex items-center justify-center gap-2 px-4 py-4 border-2 border-dashed border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:border-[#046C4E] hover:text-[#046C4E] cursor-pointer bg-slate-50 transition-colors">
                  <Upload className="w-4 h-4 shrink-0" />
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

              <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0A0A0A] transition-colors text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {maintVehicle && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[12px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white text-[#0A0A0A] border border-slate-200 shadow-2xl rounded-t-2xl sm:rounded-2xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Wrench className="w-4 h-4 text-[#D9B44A] shrink-0" />
                <span className="font-bold text-sm truncate">Maintenance · {maintVehicle.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setMaintVehicle(null)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto overflow-x-hidden space-y-5">
              {maintError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{maintError}</span>
                </div>
              )}
              <form
                onSubmit={handleAddMaintenance}
                noValidate
                className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200"
              >
                <div className="text-xs font-bold text-[#0A0A0A]">Bloquer une période d&apos;entretien</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className={ADMIN_LABEL_CLS}>
                      Motif <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Vidange & contrôle freins"
                      value={maintTitle}
                      onChange={(e) => {
                        setMaintTitle(e.target.value);
                        if (maintFieldErrors.title) {
                          setMaintFieldErrors((p) => ({ ...p, title: undefined }));
                        }
                      }}
                      className={adminControlCls(Boolean(maintFieldErrors.title))}
                    />
                    {maintFieldErrors.title && (
                      <p className={ADMIN_ERROR_MSG_CLS}>{maintFieldErrors.title}</p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <label className={ADMIN_LABEL_CLS}>Transmission</label>
                    <select
                      value={maintTrans}
                      onChange={(e) => setMaintTrans(e.target.value as '' | TransmissionType)}
                      className={adminControlCls(false)}
                    >
                      <option value="">Toutes transmissions</option>
                      <option value="Manuelle">Manuelle uniquement</option>
                      <option value="Automatique">Automatique uniquement</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className={ADMIN_LABEL_CLS}>
                      Du <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={maintStart}
                      onChange={(e) => {
                        setMaintStart(e.target.value);
                        if (maintFieldErrors.start) {
                          setMaintFieldErrors((p) => ({ ...p, start: undefined }));
                        }
                      }}
                      className={adminControlCls(Boolean(maintFieldErrors.start))}
                    />
                    {maintFieldErrors.start && (
                      <p className={ADMIN_ERROR_MSG_CLS}>{maintFieldErrors.start}</p>
                    )}
                  </div>
                  <div className="min-w-0">
                    <label className={ADMIN_LABEL_CLS}>
                      Au <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={maintStart}
                      value={maintEnd}
                      onChange={(e) => {
                        setMaintEnd(e.target.value);
                        if (maintFieldErrors.end) {
                          setMaintFieldErrors((p) => ({ ...p, end: undefined }));
                        }
                      }}
                      className={adminControlCls(Boolean(maintFieldErrors.end))}
                    />
                    {maintFieldErrors.end && (
                      <p className={ADMIN_ERROR_MSG_CLS}>{maintFieldErrors.end}</p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="min-w-0">
                    <label className={ADMIN_LABEL_CLS}>Coût (MAD)</label>
                    <input
                      type="number"
                      placeholder="Ex: 500"
                      value={maintCost}
                      onChange={(e) => setMaintCost(e.target.value)}
                      className={adminControlCls(false, 'tabular-nums')}
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white transition-colors text-xs font-bold cursor-pointer"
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
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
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
                        <div className="text-slate-500 font-mono tabular-nums">
                          {m.start_date} → {m.end_date} · {formatMAD(m.cost)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {m.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleCompleteMaintenance(m.id)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold cursor-pointer"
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
