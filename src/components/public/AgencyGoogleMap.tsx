import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Building2, ExternalLink, Loader2, MapPin, Plane, TrainFront } from 'lucide-react';
import type { Language, WebsiteSettings } from '../../types/rental';

type PublicLanguage = Language;

const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';
const DEFAULT_FALLBACK_ADDRESS =
  'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000';
const DEFAULT_FALLBACK_MAPS_URL = 'https://maps.app.goo.gl/j8e2zXNxcrYMU4MJ9';

type HubId = 'agency' | 'rak' | 'train' | 'aga' | 'cmn';

interface HubConfig {
  id: HubId;
  label: Record<PublicLanguage, string>;
  query: string;
  badge: Record<PublicLanguage, string>;
  icon: 'agency' | 'airport' | 'train';
}

interface ResolvedHubPlace {
  id: HubId;
  displayName: string;
  formattedAddress: string;
  location: google.maps.LatLngLiteral;
  googleMapsURI: string | null;
}

interface AgencyGoogleMapProps {
  settings: WebsiteSettings | null;
  lang: PublicLanguage;
}

function isQuotaError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object'
        ? JSON.stringify(err)
        : String(err);
  return /RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|QuotaExceeded|OverQuotaMapError|\b429\b/i.test(text);
}

const LABELS: Record<
  PublicLanguage,
  {
    mapTitle: string;
    loading: string;
    loadError: string;
    missingKey: string;
    notFound: string;
    openInMaps: string;
    freeDelivery: string;
    retry: string;
  }
> = {
  fr: {
    mapTitle: 'Carte interactive des points de prise en charge',
    loading: 'Chargement de Google Maps...',
    loadError: "Impossible de charger la carte interactive pour le moment.",
    missingKey: 'La clé Google Maps n’est pas encore configurée pour cet environnement.',
    notFound: 'Emplacement introuvable via Google Maps. Utilisez le lien direct ci-dessous.',
    openInMaps: 'Ouvrir dans Google Maps',
    freeDelivery: 'Livraison gratuite',
    retry: 'Réessayer',
  },
  en: {
    mapTitle: 'Interactive Pickup & Agency Map',
    loading: 'Loading Google Maps...',
    loadError: 'Unable to load the interactive map right now.',
    missingKey: 'Google Maps API key is not configured for this environment yet.',
    notFound: 'Location could not be resolved on Google Maps. Use the direct link below.',
    openInMaps: 'Open in Google Maps',
    freeDelivery: 'Free delivery',
    retry: 'Retry',
  },
  ar: {
    mapTitle: 'خريطة تفاعلية للوكالة ونقاط التسليم',
    loading: 'جاري تحميل خرائط جوجل...',
    loadError: 'تعذر تحميل الخريطة التفاعلية حالياً.',
    missingKey: 'مفتاح Google Maps غير مهيأ لهذه البيئة بعد.',
    notFound: 'تعذر تحديد الموقع عبر خرائط جوجل. استخدم الرابط المباشر أدناه.',
    openInMaps: 'فتح في خرائط جوجل',
    freeDelivery: 'توصيل مجاني',
    retry: 'إعادة المحاولة',
  },
};

function getHubIcon(icon: HubConfig['icon']) {
  if (icon === 'airport') return Plane;
  if (icon === 'train') return TrainFront;
  return Building2;
}

function HubMarker({
  hub,
  resolved,
  isSelected,
  onSelect,
  openInMapsLabel,
}: {
  hub: HubConfig;
  resolved: ResolvedHubPlace;
  isSelected: boolean;
  onSelect: (id: HubId) => void;
  openInMapsLabel: string;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const handleClick = useCallback(() => {
    onSelect(hub.id);
  }, [hub.id, onSelect]);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={resolved.location}
        title={resolved.displayName}
        onClick={handleClick}
        zIndex={isSelected ? 20 : hub.id === 'agency' ? 10 : 5}
      >
        <Pin
          background={hub.id === 'agency' ? '#D9B44A' : isSelected ? '#10B981' : '#0A0A0A'}
          borderColor={hub.id === 'agency' ? '#0A0A0A' : '#D9B44A'}
          glyphColor={hub.id === 'agency' ? '#0A0A0A' : '#FFFFFF'}
          scale={isSelected ? 1.2 : 1.0}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => onSelect(hub.id)}
        >
          <div className="text-slate-900 p-1 space-y-1.5" style={{ maxWidth: 230 }}>
            <div className="text-xs font-extrabold tracking-tight text-slate-950">
              {resolved.displayName}
            </div>
            {resolved.formattedAddress && (
              <p className="text-[11px] leading-snug text-slate-600">
                {resolved.formattedAddress}
              </p>
            )}
            {resolved.googleMapsURI && (
              <a
                href={resolved.googleMapsURI}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline"
              >
                <span>{openInMapsLabel}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapCameraSync({
  target,
}: {
  target: google.maps.LatLngLiteral | null;
}) {
  const map = useMap();
  const lastTargetKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map || !target) return;
    const key = `${target.lat.toFixed(6)},${target.lng.toFixed(6)}`;
    if (lastTargetKeyRef.current === key) return;
    lastTargetKeyRef.current = key;
    map.panTo(target);
    map.setZoom(14);
  }, [map, target]);

  return null;
}

function AgencyMapInner({
  hubs,
  selectedHubId,
  onSelectHub,
  lang,
  fallbackMapsUrl,
  fallbackAddress,
}: {
  hubs: HubConfig[];
  selectedHubId: HubId;
  onSelectHub: (id: HubId) => void;
  lang: PublicLanguage;
  fallbackMapsUrl: string;
  fallbackAddress: string;
}) {
  const labels = LABELS[lang];
  const loadingStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [resolvedMap, setResolvedMap] = useState<Record<string, ResolvedHubPlace>>({});
  const [resolvingId, setResolvingId] = useState<HubId | null>(null);
  const [errorByHub, setErrorByHub] = useState<Record<string, string>>({});
  const [retryTick, setRetryTick] = useState(0);

  const cacheRef = useRef<Record<string, ResolvedHubPlace>>({});
  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const lastFetchedKeyRef = useRef<string>('');

  const activeHub = hubs.find((h) => h.id === selectedHubId) || hubs[0];
  const activeQuery = activeHub.query;
  const activeId = activeHub.id;
  const requestKey = `${activeId}::${activeQuery}::${lang}::${retryTick}`;

  useEffect(() => {
    if (!placesLib) return;
    const cached = cacheRef.current[activeId];
    if (cached && lastFetchedKeyRef.current.startsWith(`${activeId}::`)) {
      return;
    }
    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;

    const run = async () => {
      setResolvingId(activeId);
      setErrorByHub((prev) => {
        if (!prev[activeId]) return prev;
        const next = { ...prev };
        delete next[activeId];
        return next;
      });

      try {
        // Places API (New) Text Search — minimal field mask to control costs
        const { places } = await placesLib.Place.searchByText({
          textQuery: activeQuery,
          fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'],
          maxResultCount: 1,
          language: lang,
          region: 'MA',
          internalUsageAttributionIds: [ATTRIBUTION_ID],
        } as google.maps.places.SearchByTextRequest);

        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;

        const first = places?.[0];
        const loc = first?.location;
        if (!first || !loc) {
          setErrorByHub((prev) => ({ ...prev, [activeId]: labels.notFound }));
          return;
        }

        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          setErrorByHub((prev) => ({ ...prev, [activeId]: labels.notFound }));
          return;
        }

        const placeData: ResolvedHubPlace = {
          id: activeId,
          displayName: first.displayName || activeHub.label[lang],
          formattedAddress: first.formattedAddress || '',
          location: { lat, lng },
          googleMapsURI: first.googleMapsURI || (activeId === 'agency' ? fallbackMapsUrl : null),
        };

        cacheRef.current[activeId] = placeData;
        setResolvedMap((prev) => ({ ...prev, [activeId]: placeData }));
      } catch (err) {
        if (cancelled) return;
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setErrorByHub((prev) => ({ ...prev, [activeId]: labels.loadError }));
      } finally {
        if (!cancelled) setResolvingId(null);
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
      }
    };

    if (inFlightRef.current?.key === requestKey) {
      inFlightRef.current.promise.catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    const promise = run();
    inFlightRef.current = { key: requestKey, promise };

    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    activeId,
    activeQuery,
    activeHub.label,
    lang,
    requestKey,
    fallbackMapsUrl,
    labels.loadError,
    labels.notFound,
  ]);

  const activeResolved = resolvedMap[activeId] || null;
  const fallbackCenter = activeResolved?.location || resolvedMap.agency?.location || null;
  const activeError = errorByHub[activeId];
  const resolvedList = Object.values(resolvedMap);

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="rounded-2xl border border-white/15 bg-[#0E0F12]/90 p-6 text-center space-y-3">
        <MapPin className="w-6 h-6 text-[#D9B44A] mx-auto" />
        <p className="text-sm text-slate-300">{labels.loadError}</p>
        <p className="text-xs text-slate-400">{fallbackAddress}</p>
        <a
          href={fallbackMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9B44A] text-[#0A0A0A] text-xs font-bold hover:bg-[#E6C766] transition-colors"
        >
          <span>{labels.openInMaps}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Pickup / Agency Hub Selector */}
      <div className="flex flex-wrap gap-2">
        {hubs.map((hub) => {
          const Icon = getHubIcon(hub.icon);
          const isActive = hub.id === selectedHubId;
          return (
            <button
              key={hub.id}
              type="button"
              onClick={() => onSelectHub(hub.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 border transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#D9B44A] text-[#0A0A0A] border-[#D9B44A] shadow-md'
                  : 'bg-[#111216]/90 text-slate-200 border-white/15 hover:border-[#D9B44A]/60 hover:text-white'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#0A0A0A]' : 'text-[#D9B44A]'}`} />
              <span>{hub.label[lang]}</span>
            </button>
          );
        })}
      </div>

      {/* Explicit-height Map Frame (prevents 0x0 collapse) + Lenis wheel isolation */}
      <div
        data-lenis-prevent
        className="relative w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden border border-white/15 bg-[#0E0F12] shadow-2xl"
        aria-label={labels.mapTitle}
      >
        {fallbackCenter ? (
          <GoogleMap
            defaultCenter={fallbackCenter}
            defaultZoom={14}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={[ATTRIBUTION_ID]}
            gestureHandling="cooperative"
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={true}
            className="w-full h-full"
          >
            <MapCameraSync target={activeResolved?.location || null} />
            {resolvedList.map((place) => {
              const hubConfig = hubs.find((h) => h.id === place.id);
              if (!hubConfig) return null;
              return (
                <HubMarker
                  key={place.id}
                  hub={hubConfig}
                  resolved={place}
                  isSelected={place.id === selectedHubId}
                  onSelect={onSelectHub}
                  openInMapsLabel={labels.openInMaps}
                />
              );
            })}
          </GoogleMap>
        ) : activeError ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3">
            <MapPin className="w-7 h-7 text-[#D9B44A]" />
            <p className="text-sm text-slate-200 max-w-md">{activeError}</p>
            <p className="text-xs text-slate-400 max-w-md">{fallbackAddress}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  lastFetchedKeyRef.current = '';
                  setRetryTick((n) => n + 1);
                }}
                className="px-4 py-2 rounded-xl border border-white/20 text-white text-xs font-semibold hover:border-[#D9B44A]/70 transition-colors cursor-pointer"
              >
                {labels.retry}
              </button>
              <a
                href={fallbackMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D9B44A] text-[#0A0A0A] text-xs font-bold hover:bg-[#E6C766] transition-colors"
              >
                <span>{labels.openInMaps}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 text-slate-300 text-sm">
            <Loader2 className="w-6 h-6 text-[#D9B44A] animate-spin" />
            <span>{labels.loading}</span>
          </div>
        )}

        {fallbackCenter && resolvingId && (
          <div className="absolute top-3 left-3 bg-[#0A0A0A]/85 backdrop-blur-sm border border-white/15 rounded-xl px-3 py-1.5 inline-flex items-center gap-2 text-xs text-slate-200 pointer-events-none">
            <Loader2 className="w-3.5 h-3.5 text-[#D9B44A] animate-spin" />
            <span>{labels.loading}</span>
          </div>
        )}

        {fallbackCenter && activeError && (
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm bg-[#0A0A0A]/90 backdrop-blur-sm border border-amber-400/40 rounded-xl px-3 py-2 text-xs text-amber-100">
            {activeError}
          </div>
        )}
      </div>

      {/* Selected Hub Details Bar */}
      {activeResolved && (
        <div className="rounded-xl border border-white/10 bg-[#111216]/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-white">{activeResolved.displayName}</span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#34D399]">
                {activeHub.badge[lang]}
              </span>
            </div>
            {activeResolved.formattedAddress && (
              <div className="text-slate-400 mt-0.5 truncate">{activeResolved.formattedAddress}</div>
            )}
          </div>
          {activeResolved.googleMapsURI && (
            <a
              href={activeResolved.googleMapsURI}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[#D9B44A] hover:text-[#E6C766] font-bold whitespace-nowrap shrink-0"
            >
              <span>{labels.openInMaps}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}

export function AgencyGoogleMap({ settings, lang }: AgencyGoogleMapProps) {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const labels = LABELS[lang];
  const [selectedHubId, setSelectedHubId] = useState<HubId>('agency');

  const agencyAddress = [settings?.address || DEFAULT_FALLBACK_ADDRESS, settings?.city || 'Marrakech']
    .filter(Boolean)
    .join(', ');
  const fallbackMapsUrl = settings?.google_maps_url || DEFAULT_FALLBACK_MAPS_URL;

  const hubs = useMemo<HubConfig[]>(
    () => [
      {
        id: 'agency',
        label: { fr: 'Agence BN.LOC', en: 'BN.LOC Agency', ar: 'وكالة BN.LOC' },
        query: agencyAddress,
        badge: { fr: 'Livraison gratuite', en: 'Free pickup', ar: 'استلام مجاني' },
        icon: 'agency',
      },
      {
        id: 'rak',
        label: {
          fr: 'Aéroport Marrakech (RAK)',
          en: 'Marrakech Airport (RAK)',
          ar: 'مطار مراكش المنارة (RAK)',
        },
        query: 'Marrakech Menara Airport (RAK), Morocco',
        badge: { fr: 'Livraison gratuite', en: 'Free delivery', ar: 'توصيل مجاني' },
        icon: 'airport',
      },
      {
        id: 'train',
        label: {
          fr: 'Gare de Marrakech',
          en: 'Marrakech Train Station',
          ar: 'محطة قطار مراكش',
        },
        query: 'Gare de Marrakech, Morocco',
        badge: { fr: 'Livraison gratuite', en: 'Free delivery', ar: 'توصيل مجاني' },
        icon: 'train',
      },
      {
        id: 'aga',
        label: {
          fr: 'Aéroport Agadir (AGA)',
          en: 'Agadir Airport (AGA)',
          ar: 'مطار أكادير المسيرة (AGA)',
        },
        query: 'Agadir Al Massira Airport (AGA), Morocco',
        badge: { fr: '+600 DH', en: '+600 DH', ar: '+600 درهم' },
        icon: 'airport',
      },
      {
        id: 'cmn',
        label: {
          fr: 'Aéroport Casablanca (CMN)',
          en: 'Casablanca Airport (CMN)',
          ar: 'مطار محمد الخامس (CMN)',
        },
        query: 'Mohammed V International Airport (CMN), Casablanca, Morocco',
        badge: { fr: '+700 DH', en: '+700 DH', ar: '+700 درهم' },
        icon: 'airport',
      },
    ],
    [agencyAddress]
  );

  if (!apiKey) {
    return (
      <div className="rounded-2xl border border-white/15 bg-[#0E0F12]/90 p-5 text-center space-y-2.5">
        <p className="text-xs sm:text-sm text-slate-300">{labels.missingKey}</p>
        <a
          href={fallbackMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D9B44A] hover:text-[#E6C766]"
        >
          <span>{labels.openInMaps}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      libraries={['places', 'marker']}
      language={lang}
      region="MA"
    >
      <AgencyMapInner
        hubs={hubs}
        selectedHubId={selectedHubId}
        onSelectHub={setSelectedHubId}
        lang={lang}
        fallbackMapsUrl={fallbackMapsUrl}
        fallbackAddress={agencyAddress}
      />
    </APIProvider>
  );
}
