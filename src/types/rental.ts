export type Language = 'fr' | 'en' | 'ar';

export type Currency = 'MAD' | 'EUR' | 'USD' | 'GBP';

export type VehicleStatus = 'available' | 'reserved' | 'rented' | 'maintenance';

export type ReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'ongoing'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export type TransmissionType = 'Automatique' | 'Manuelle';

export interface VehicleTransmissionOption {
  id?: number;
  vehicle_id?: number;
  transmission: TransmissionType;
  enabled: boolean;
  daily_price: number;
  status: VehicleStatus;
  manual_status?: VehicleStatus | '';
  images: string[];
  total_quantity?: number;
  reserved_quantity?: number;
  available_quantity?: number;
  is_available_for_dates?: boolean;
  conflict_reason?: string | null;
}

export interface Vehicle {
  id: number;
  slug: string;
  name: string;
  brand: string;
  make?: string;
  model: string;
  year: number;
  category: string;
  daily_price: number;
  transmission: TransmissionType;
  transmissions?: VehicleTransmissionOption[];
  fuel_type: 'Diesel' | 'Essence' | 'Hybride' | 'Électrique';
  seats: number;
  doors: number;
  air_conditioning: boolean;
  luggage_capacity: number;
  insurance_info: string;
  description_fr: string;
  description_en: string;
  description_ar: string;
  notes?: string;
  status: VehicleStatus;
  license_plate: string;
  featured: boolean;
  active: boolean;
  display_order?: number;
  images: string[];
  photo?: string;
  total_quantity?: number;
  reserved_quantity?: number;
  available_quantity?: number;
  is_available_for_dates?: boolean;
  conflict_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InsuranceOption {
  id: number;
  code: string;
  name_fr: string;
  name_en: string;
  name_ar: string;
  description_fr: string;
  description_en: string;
  description_ar: string;
  daily_price: number;
  coverage_details: string;
  active: boolean;
  sort_order: number;
}

export interface AdditionalService {
  id: number;
  code: string;
  name_fr: string;
  name_en: string;
  name_ar: string;
  description_fr: string;
  description_en: string;
  description_ar: string;
  price: number;
  pricing_type: 'per_day' | 'flat';
  active: boolean;
  sort_order: number;
}

export interface Customer {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  country: string;
  driver_license_number: string;
  document_filename: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  total_bookings?: number;
  total_spent?: number;
  last_reservation_date?: string | null;
  last_reservation_status?: ReservationStatus | null;
}

export interface ReservationExtraItem {
  id: number;
  code: string;
  name: string;
  price: number;
  pricing_type: 'per_day' | 'flat';
  line_total: number;
}

export interface Payment {
  id: number;
  reservation_id: number;
  amount: number;
  currency: string;
  method: string;
  status: string;
  reference_note: string;
  paid_at: string;
  created_at: string;
}

export interface NotificationLog {
  id: number;
  reservation_id: number | null;
  channel: 'email' | 'whatsapp';
  recipient: string;
  event_type: string;
  status: 'sent' | 'not_configured' | 'failed';
  details: string;
  created_at: string;
}

export interface Reservation {
  id: number;
  reference: string;
  vehicle_id: number | null;
  transmission?: TransmissionType | '';
  customer_id: number;
  pickup_date: string;
  return_date: string;
  pickup_time?: string;
  return_time?: string;
  pickup_location: string;
  return_location: string;
  flight_number?: string;
  pickup_fee?: number;
  return_fee?: number;
  delivery_fee?: number;
  days_count: number;
  daily_rate: number;
  base_price: number;
  discount_percent?: number;
  discount_amount?: number;
  insurance_option_id: number | null;
  insurance_name: string;
  insurance_price: number;
  insurance_original_price?: number;
  insurance_discount_percent?: number;
  insurance_discount_amount?: number;
  extras: ReservationExtraItem[];
  extras_price: number;
  total_price: number;
  status: ReservationStatus;
  payment_status: PaymentStatus;
  amount_paid?: number;
  notes: string;
  created_at: string;
  updated_at: string;
  // Joined fields
  vehicle_name?: string;
  vehicle_brand?: string;
  vehicle_image?: string;
  vehicle_plate?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  customer_country?: string;
  payments?: Payment[];
  notifications?: NotificationLog[];
}

export interface MaintenanceSchedule {
  id: number;
  vehicle_id: number;
  vehicle_name?: string;
  transmission?: TransmissionType | '';
  title: string;
  start_date: string;
  end_date: string;
  status: 'scheduled' | 'in_progress' | 'completed';
  cost: number;
  notes: string;
  created_at: string;
}

export type DeliveryLocationType = 'Agence' | 'Aéroport' | 'Hôtel' | 'Gare' | 'Ville';

export interface DeliveryLocationItem {
  id: string;
  name: string;
  type: DeliveryLocationType;
  fee: number;
  active: boolean;
}

export interface WebsiteSettings {
  agency_name: string;
  slogan: string;
  logo_url: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  google_maps_url: string;
  opening_hours: string;
  facebook_url: string;
  instagram_url: string;
  currency: string;
  rate_eur: number;
  rate_usd: number;
  rate_gbp: number;
  supported_languages: string[];
  min_rental_days: number;
  deposit_amount_mad: number;
  cancellation_policy_fr: string;
  cancellation_policy_en: string;
  cancellation_policy_ar: string;
  rental_conditions_fr: string;
  rental_conditions_en: string;
  rental_conditions_ar: string;
  airport_delivery_enabled: boolean;
  airport_delivery_fee: number;
  hotel_delivery_enabled: boolean;
  hotel_delivery_fee: number;
  locations: string[];
  delivery_locations: DeliveryLocationItem[];
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

export interface DashboardData {
  stats: {
    total_vehicles: number;
    published_vehicles?: number;
    total_models?: number;
    available_vehicles: number;
    rented_vehicles: number;
    reserved_vehicles: number;
    maintenance_vehicles: number;
    total_reservations: number;
    pending_reservations: number;
    confirmed_reservations: number;
    ongoing_reservations: number;
    completed_reservations: number;
    cancelled_reservations: number;
    monthly_revenue: number;
    total_revenue: number;
    total_customers: number;
  };
  monthly_reservations: Array<{
    month_key: string;
    label: string;
    bookings: number;
    revenue: number;
  }>;
  status_breakdown: Array<{
    status: ReservationStatus;
    label: string;
    count: number;
    color: string;
  }>;
  recent_reservations: Reservation[];
}
