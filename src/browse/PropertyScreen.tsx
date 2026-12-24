import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigation, useRoute,  } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import { Modal, Pressable, StyleSheet, View , Text} from 'react-native';
import { Layers, List, Map as MapIcon, RefreshCw, SlidersHorizontal, X } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CitySelector } from '@/src/browse/features/location/components/CitySelector';
import type { MaharashtraCity } from '@/src/browse/features/location/types';
import { PropertyMap } from '@/src/browse/features/map/components';
import { isValidPlot, type Plot } from '@/src/browse/features/map/types';
import { mapStyles, type MapStyleId } from '@/src/browse/features/map/tileProvider';
import { AppBottomSheet, AppText } from '@/src/browse/components/ui';
import { PropertyLoadingIndicator } from '@/src/browse/components/ui/PropertyLoadingIndicator';
import { NetworkErrorModal } from '@/src/components/modals';
import { isNetworkError } from '@/src/utils/networkUtils';
import { PlotCard } from '@/src/browse/features/plots/components/PlotCard';
import { PropertyList } from '@/src/browse/features/plots/components/PropertyList';
import { useCityPlots } from '@/src/browse/features/plots/hooks';
import { isPubliclyEligibleProperty } from '@/src/services/propertyService';
import { resetSelectionForPlots } from '@/src/browse/features/plots/selection';
import { colors, spacing } from '@/src/browse/theme';
import SearchBarV1 from '@/src/components/SearchBarV1';
import PropertyPagination from '@/src/components/PropertyPagination';
import { AgricultureEmptyState } from './features/agriculture/AgricultureEmptyState';
import { AgricultureFilterScreen } from './features/agriculture/AgricultureFilterScreen';
import {
  emptyAgricultureFilters,
  matchesAgriculture,
  selectedAgricultureFilters,
} from './features/agriculture/filters';
import {
  propertyToPlot,
  type PropertyRecord,
} from './features/plots/propertyAdapter';
import {
  getPropertyDetails,
  SERVER_PAGINATION_RPC_ENABLED,
} from '@/src/services/propertyService';

type PropertyViewMode = 'map' | 'list';

type PropertyFilters = {
  sort: string;
  minPrice: string;
  maxPrice: string;
  minArea: string;
  maxArea: string;
  city: string;
  locality: string;
  facing: string[];
  verification: 'all' | 'verified' | 'unverified';
  naLayout: string;
  rera: boolean;
  recentlyAdded: string;
  propertyAddedBy: string;
  query: string;
};

const EMPTY_FILTERS: PropertyFilters = {
  sort: 'recommended',
  minPrice: '',
  maxPrice: '',
  minArea: '',
  maxArea: '',
  city: '',
  locality: '',
  facing: [],
  verification: 'all',
  naLayout: 'all',
  rera: false,
  recentlyAdded: '',
  propertyAddedBy: '',
  query: '',
};

const PAGE_SIZE = 10;

const DEFAULT_CITY: MaharashtraCity = {
  id: 'latur',
  name: 'Latur',
  district: 'Latur',
  state: 'Maharashtra',
  latitude: 18.41041667,
  longitude: 76.53328611,
};

const numericFilter = (value: string) =>
  value.trim() ? Number(value) : undefined;

const normalizeNaLayout = (value: unknown) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

function matchesFilters(plot: any, filters: PropertyFilters) {
  const price = plot.finalAmount ?? plot.areaSqft * plot.ratePerSqft;

  const haystack =
    `${plot.title || ''} ${plot.propertyType || ''} ${plot.town || ''} ${plot.locality || ''} ${plot.address || ''} ${plot.pincode || ''} ${plot.length || ''} ${plot.width || ''} ${plot.areaSqft || ''} ${(plot.facing || []).join(' ')} ${plot.land_type || ''} ${plot.landType || ''}`.toLowerCase();

  const minPrice = numericFilter(filters.minPrice);
  const maxPrice = numericFilter(filters.maxPrice);
  const minArea = numericFilter(filters.minArea);
  const maxArea = numericFilter(filters.maxArea);

  const ageDays = (
    {
      '24h': 1,
      '7d': 7,
      '15d': 15,
      '30d': 30,
    } as Record<string, number>
  )[filters.recentlyAdded];

  const createdAt = Date.parse(plot.createdAt || plot.created_at || '');
  const role = String(plot.contact_role || '').trim().toLowerCase();
  const naLayout = normalizeNaLayout(plot.na_layout || plot.naLayout || plot.naType);
  const requestedNaLayout = normalizeNaLayout(filters.naLayout);

  return (
    (minPrice == null || price >= minPrice) &&
    (maxPrice == null || price <= maxPrice) &&
    (minArea == null || plot.areaSqft >= minArea) &&
    (maxArea == null || plot.areaSqft <= maxArea) &&
    (!filters.city.trim() ||
      String(plot.town || '').trim().toLowerCase() ===
        filters.city.trim().toLowerCase()) &&
    (!filters.locality.trim() ||
      haystack.includes(filters.locality.trim().toLowerCase())) &&
    (!filters.query.trim() || haystack.includes(filters.query.trim().toLowerCase())) &&
    (!filters.facing.length ||
      filters.facing.some((value) =>
        (plot.facing || []).some((entry: string) =>
          entry.toLowerCase().startsWith(value.toLowerCase())
        )
      )) &&
    (filters.verification === 'all' ||
      (filters.verification === 'verified'
        ? plot.verified === true
        : plot.verified !== true)) &&
    (!filters.rera || plot.reraRegistered === true) &&
    (filters.naLayout === 'all' || naLayout === requestedNaLayout) &&
    (!ageDays ||
      (Number.isFinite(createdAt) &&
        createdAt >= Date.now() - ageDays * 86400000)) &&
    (!filters.propertyAddedBy ||
      (filters.propertyAddedBy === 'agent'
        ? role === 'agent'
        : filters.propertyAddedBy === 'developer'
          ? ['developer', 'builder'].includes(role)
          : role === 'owner'))
  );
}

function matchesSearchText(record: any, query: string) {
  if (!query.trim()) return true;
  const details = record?.agriculture_details && typeof record.agriculture_details === 'object'
    ? JSON.stringify(record.agriculture_details)
    : '';
  const haystack = `${record?.title || ''} ${record?.property_type || ''} ${record?.city || ''} ${record?.state || ''} ${record?.town || ''} ${record?.address || ''} ${record?.pincode || ''} ${record?.length || ''} ${record?.width || ''} ${record?.total_area || ''} ${record?.area_unit || ''} ${record?.facing || ''} ${record?.land_type || ''} ${details}`.toLowerCase();
  return haystack.includes(query.trim().toLowerCase());
}

function isVerifiedAvailablePlot(plot: any) {
  const verification = String(
    plot.verificationStatus || plot.verification_status || ''
  ).trim().toLowerCase();
  const listingStatus = String(plot.status || '').trim().toLowerCase();

  return (
    (verification === 'verified' || verification === 'approved') &&
    ![
      'sold',
      'sold_out',
      'unavailable',
      'archived',
      'deleted',
      'inactive',
      'draft',
    ].includes(listingStatus)
  );
}

function isEligibleMapRecord(record: any, agriculture: boolean) {
  // Marker rows are validated by the marker service before reaching Map View.
  // Missing eligibility metadata is still rejected as a safety measure.
  const hasEligibilityMetadata = [
    record?.verificationStatus,
    record?.verification_status,
    record?.status,
    record?.listing_status,
  ].some((value) => value !== undefined && value !== null);

  if (!hasEligibilityMetadata) return false;
  if (agriculture) {
    return isPubliclyEligibleProperty(record, 'agricultural_properties');
  }
  return isVerifiedAvailablePlot(record);
}

function sortPlots(plots: readonly any[], sort: string) {
  const next = [...plots];

  if (sort === 'price-asc') {
    return next.sort(
      (a, b) =>
        (a.finalAmount ?? a.areaSqft * a.ratePerSqft) -
        (b.finalAmount ?? b.areaSqft * b.ratePerSqft)
    );
  }

  if (sort === 'price-desc') {
    return next.sort(
      (a, b) =>
        (b.finalAmount ?? b.areaSqft * b.ratePerSqft) -
        (a.finalAmount ?? a.areaSqft * a.ratePerSqft)
    );
  }

  if (sort === 'area-asc') {
    return next.sort((a, b) => a.areaSqft - b.areaSqft);
  }

  if (sort === 'area-desc') {
    return next.sort((a, b) => b.areaSqft - a.areaSqft);
  }

  return next;
}

function countActiveFilters(filters: PropertyFilters) {
  return (
    (filters.sort === 'recommended' ? 0 : 1) +
    (filters.minPrice || filters.maxPrice ? 1 : 0) +
    (filters.minArea || filters.maxArea ? 1 : 0) +
    (filters.city || filters.locality ? 1 : 0) +
    (filters.facing.length ? 1 : 0) +
    (filters.verification === 'all' ? 0 : 1) +
    (filters.naLayout === 'all' ? 0 : 1) +
    (filters.rera ? 1 : 0) +
    (filters.recentlyAdded ? 1 : 0) +
    (filters.propertyAddedBy ? 1 : 0)
  );
}

export default function PropertyScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const route = useRoute();

  const [city, setCity] = useState<MaharashtraCity>();
  const [listSearchQuery, setListSearchQuery] = useState('');
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [debouncedListSearchQuery, setDebouncedListSearchQuery] = useState('');
  const [debouncedMapSearchQuery, setDebouncedMapSearchQuery] = useState('');
  const [category, setCategory] = useState<'plots' | 'agriculture'>('plots');

  const [agricultureFilters, setAgricultureFilters] =
    useState(emptyAgricultureFilters);

  const [showAgricultureFilters, setShowAgricultureFilters] = useState(false);
  const [agricultureCameraPlot, setAgricultureCameraPlot] =
    useState<Plot | null>(null);

  const agricultureSelected = category === 'agriculture';

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedListSearchQuery(listSearchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [listSearchQuery]);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedMapSearchQuery(mapSearchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [mapSearchQuery]);
  const [selectedPlotId, setSelectedPlotId] = useState<string>();

  const [headerHeight, setHeaderHeight] = useState(0);
  const [carouselHeight, setCarouselHeight] = useState(0);

  const [mapStyle, setMapStyle] = useState<MapStyleId>('satellite');
  const [showMapStyles, setShowMapStyles] = useState(false);

  const [viewMode, setViewMode] = useState<PropertyViewMode>('list');
  const activeSearchQuery = viewMode === 'map' ? debouncedMapSearchQuery : debouncedListSearchQuery;
  const activeSearchInput = viewMode === 'map' ? mapSearchQuery : listSearchQuery;
  const setActiveSearchInput = viewMode === 'map' ? setMapSearchQuery : setListSearchQuery;

  const [currentPage, setCurrentPage] = useState(1);
  const [mapVisibleCount, setMapVisibleCount] = useState(PAGE_SIZE);
  const [mapFitRequest, setMapFitRequest] = useState(0);
  const [loadingMoreMarkers, setLoadingMoreMarkers] = useState(false);

  const detailRequests = useRef(new Map<string, Promise<any>>());

  const handleCityChange = useCallback((nextCity: MaharashtraCity) => {
    setCity(nextCity);
    setSelectedPlotId(undefined);
    setAgricultureCameraPlot(null);
  }, []);

  const activeCity = city ?? DEFAULT_CITY;

  const appliedPlotFilters = (
    route.params as { filters?: Partial<PropertyFilters> } | undefined
  )?.filters;

  const filters = useMemo(
    () => ({ ...EMPTY_FILTERS, ...appliedPlotFilters, query: activeSearchQuery }),
    [activeSearchQuery, appliedPlotFilters]
  );

  const locationAwarePlotFilters = useMemo(
    () => ({ ...filters, city: activeCity.name }),
    [activeCity.name, filters]
  );

  const locationAwareAgricultureFilters = useMemo(
    () => ({ ...agricultureFilters, city: activeCity.name, query: activeSearchQuery }),
    [activeCity.name, agricultureFilters, activeSearchQuery]
  );

  const filterKey = JSON.stringify([
    activeCity.id,
    category,
    agricultureSelected ? agricultureFilters : filters,
  ]);

  const [previousFilterKey, setPreviousFilterKey] = useState(filterKey);

  const effectivePage =
    previousFilterKey === filterKey ? currentPage : 1;

  const serverOptions = useMemo(
    () => ({
      // Load the complete active feed for list mode so client-side
      // filtering happens before pagination.
      // The current server RPC does not accept na_layout. For an NA choice,
      // load the property rows directly and filter their saved database field.
      enabled: viewMode === 'map' && filters.naLayout === 'all' && !filters.propertyAddedBy,
      disableMarkerRpc: filters.naLayout !== 'all' || !!filters.propertyAddedBy,
      category: agricultureSelected ? 'agriculture' : 'plots',
      page: effectivePage - 1,
      plotFilters: locationAwarePlotFilters,
      agricultureFilters: locationAwareAgricultureFilters,
      sort: filters.sort,
    }),
    [
      agricultureSelected,
      effectivePage,
      filters.sort,
      locationAwareAgricultureFilters,
      locationAwarePlotFilters,
      viewMode,
      filters.naLayout,
    ]
  );

  const {
    plots: allPlots,
    agriculture,
    loading,
    error,
    refresh,
    serverMeta,
  } = useCityPlots(activeCity.id, serverOptions);

  const agricultureRecords: readonly PropertyRecord[] = agriculture;

  const serverMode =
    SERVER_PAGINATION_RPC_ENABLED && serverOptions.enabled;

  const matchingPlots = useMemo(() => {
    if (serverMode) {
      return agricultureSelected
        ? agricultureRecords
            .map((record) =>
              propertyToPlot(record, { allowMissingCoordinates: true })
            )
            .filter((plot): plot is Plot => plot !== null)
        : allPlots;
    }

    if (!agricultureSelected) {
      return sortPlots(
        allPlots.filter((plot) =>
          matchesFilters(plot, locationAwarePlotFilters)
        ),
        filters.sort
      );
    }

    return agricultureRecords
      .filter((record) =>
        matchesAgriculture(record, locationAwareAgricultureFilters) &&
        matchesSearchText(record, activeSearchQuery)
      )
      .map((record) =>
        propertyToPlot(record, { allowMissingCoordinates: true })
      )
      .filter((plot): plot is Plot => plot !== null);
  }, [
    serverMode,
    agricultureSelected,
    agricultureRecords,
    allPlots,
    locationAwarePlotFilters,
    locationAwareAgricultureFilters,
    activeSearchQuery,
    filters.sort,
  ]);

  const serverCategory = agricultureSelected
    ? serverMeta.agriculture
    : serverMeta.plots;

  const totalItems = serverMode
    ? serverCategory.totalCount
    : matchingPlots.length;

  const eligiblePlotCount = agricultureSelected
    ? matchingPlots.length
    : matchingPlots.filter(isVerifiedAvailablePlot).length;

  const totalPages = Math.max(
    1,
    serverMode
      ? Math.ceil(totalItems / PAGE_SIZE)
      : Math.ceil(eligiblePlotCount / PAGE_SIZE)
  );

  useEffect(() => {
    let active = true;

    if (previousFilterKey !== filterKey) {
      queueMicrotask(() => {
        if (!active) return;

        setPreviousFilterKey(filterKey);
        setCurrentPage(1);
        setMapVisibleCount(PAGE_SIZE);
        setSelectedPlotId(undefined);
      });
    }

    return () => {
      active = false;
    };
  }, [filterKey, previousFilterKey]);

  useEffect(() => {
    let active = true;

    if (
      previousFilterKey === filterKey &&
      currentPage > totalPages &&
      !loading
    ) {
      queueMicrotask(() => {
        if (!active) return;

        setCurrentPage(totalPages);
        setSelectedPlotId(undefined);
      });
    }

    return () => {
      active = false;
    };
  }, [currentPage, filterKey, loading, previousFilterKey, totalPages]);

  const listPlots = useMemo(
    () =>
      serverMode
        ? matchingPlots
        : matchingPlots
            .filter(isVerifiedAvailablePlot)
            .slice(
            (currentPage - 1) * PAGE_SIZE,
            currentPage * PAGE_SIZE
            ),
    [currentPage, matchingPlots, serverMode]
  );

  const listTotalItems = serverMode
    ? totalItems
    : eligiblePlotCount;

  const serverMarkers = useMemo(
    () =>
      (serverMeta.markers[
        agricultureSelected ? 'agriculture' : 'plots'
      ] || [])
        .filter((marker) => isEligibleMapRecord(marker, agricultureSelected))
        .map((marker) =>
          propertyToPlot(marker, { allowMissingCoordinates: true })
        )
        .filter((plot): plot is Plot => plot !== null),
    [agricultureSelected, serverMeta.markers]
  );

  const markerReady =
    serverMeta.markerReady[
      agricultureSelected ? 'agriculture' : 'plots'
    ];

  const validMapPlots = useMemo(
    () =>
      serverMode || markerReady
        ? serverMarkers.filter(isValidPlot)
        : matchingPlots.filter(isValidPlot),
    [markerReady, matchingPlots, serverMarkers, serverMode]
  );

  const mapPlots = useMemo(
    () =>
      serverMode || markerReady
        ? validMapPlots
        : validMapPlots
            .filter((plot) => isEligibleMapRecord(plot, agricultureSelected))
            .slice(0, mapVisibleCount),
    [agricultureSelected, mapVisibleCount, markerReady, serverMode, validMapPlots]
  );

  const hasMore = serverMode
    ? serverCategory.hasMore
    : markerReady
      ? false
      : mapVisibleCount < validMapPlots.length;

  const bottomPadding = 0;

  const mapPadding = useMemo(
    () => ({
      top: headerHeight + spacing.lg,
      bottom: bottomPadding + spacing.xs,
      left: 0,
      right: 0,
    }),
    [headerHeight, bottomPadding]
  );

  const visiblePlots = viewMode === 'map' ? mapPlots : listPlots;

  const activeFilterCount = agricultureSelected
    ? selectedAgricultureFilters(agricultureFilters).length
    : countActiveFilters(filters);

  const openPlot = useCallback(
    async (plotId: string) => {
      const plot = matchingPlots.find((item) => item.id === plotId);

      const sourceTable =
        (plot as any)?.source_table ||
        (agricultureSelected
          ? 'agricultural_properties'
          : 'properties');

      if (plot) {
        navigation.navigate('PropertyDetails', {
          propertyId: plotId,
          plot,
          source: 'home',
          sourceTable,
        });
        return;
      }

      let request = detailRequests.current.get(
        `${sourceTable}:${plotId}`
      );

      if (!request) {
        request = getPropertyDetails(plotId, sourceTable)
          .then((result) => result.property)
          .finally(() =>
            detailRequests.current.delete(`${sourceTable}:${plotId}`)
          );

        detailRequests.current.set(
          `${sourceTable}:${plotId}`,
          request
        );
      }

      const fullProperty = await request;

      navigation.navigate('PropertyDetails', {
        propertyId: plotId,
        plot: fullProperty
          ? propertyToPlot(fullProperty, {
              allowMissingCoordinates: true,
            })
          : undefined,
        source: 'home',
        sourceTable,
      });
    },
    [agricultureSelected, matchingPlots, navigation]
  );

  const resolvedSelection = viewMode === 'map'
    ? selectedPlotId
    : resetSelectionForPlots(visiblePlots, selectedPlotId);

  const selectPlot = (id: string) => {
    if (id === selectedPlotId) {
      setSelectedPlotId(undefined);
      return;
    }
    setSelectedPlotId(id);

    if (agricultureSelected) {
      const plot = mapPlots.find((item) => item.id === id);

      if (plot) {
        setAgricultureCameraPlot(plot);
      }
    }
  };

  const openFilters = () => {
    if (agricultureSelected) {
      setShowAgricultureFilters(true);
    } else {
      navigation.navigate('PropertyFilters', {
        filters,
        candidates: allPlots,
      });
    }
  };

  const selectedStyle = mapStyles.find(
    (style) => style.id === mapStyle
  );

  const clearFilters = () => {
    if (agricultureSelected) {
      setAgricultureFilters(emptyAgricultureFilters);
    } else {
      navigation.setParams({ filters: EMPTY_FILTERS } as never);
    }
  };

  const refreshHome = useCallback(() => {
    setSelectedPlotId(undefined);
    setAgricultureCameraPlot(null);
    setMapFitRequest((request) => request + 1);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (viewMode !== 'map') return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setSelectedPlotId(undefined);
      setAgricultureCameraPlot(null);
      setMapFitRequest((request) => request + 1);
    });
    return () => {
      active = false;
    };
  }, [debouncedMapSearchQuery, viewMode]);

  const changePage = (page: number) => {
    setCurrentPage(page);
    setSelectedPlotId(undefined);
  };

  const pagination = (
    <PropertyPagination
      currentPage={currentPage}
      totalPages={serverMode ? totalPages : Math.max(1, Math.ceil(listTotalItems / PAGE_SIZE))}
      totalItems={listTotalItems}
      pageSize={PAGE_SIZE}
      onPageChange={changePage}
    />
  );

  const loadMoreMarkers = () => {
    if (serverMode || markerReady || !hasMore) return;

    if (
      loadingMoreMarkers ||
      mapVisibleCount >= validMapPlots.length
    ) {
      return;
    }

    setLoadingMoreMarkers(true);

    requestAnimationFrame(() => {
      setMapVisibleCount((count) =>
        Math.min(count + PAGE_SIZE, validMapPlots.length)
      );

      setLoadingMoreMarkers(false);
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.map}>
        <View
          pointerEvents={viewMode === 'map' ? 'auto' : 'none'}
          style={[
            StyleSheet.absoluteFill,
            viewMode === 'list' && styles.hiddenMap,
          ]}
        >
          <PropertyMap
            mapPadding={mapPadding}
            city={activeCity}
            plots={mapPlots}
            selectedPlotId={resolvedSelection}
            fitRequest={mapFitRequest}
            cameraPlot={
              agricultureSelected ? agricultureCameraPlot : undefined
            }
            hideEmptyState={agricultureSelected}
            onSelectPlot={selectPlot}
            tileUrl={selectedStyle?.urlTemplate}
            attribution={selectedStyle?.attribution}
          />
        </View>

        {viewMode === 'list' && (
          <View style={styles.listOverlay}>
            <PropertyList
              plots={listPlots}
              onPressPlot={openPlot}
              headerHeight={headerHeight}
              footer={pagination}
              loading={loading}
              emptyTitle={filters.query ? 'No Results Found' : 'No properties found.'}
              emptyMessage={filters.query ? "We couldn't find any properties matching your search. Try another location or property name." : undefined}
            />
          </View>
        )}

        {viewMode === 'map' &&
          !loading &&
          !error &&
          activeSearchQuery.length > 0 &&
          mapPlots.length === 0 && (
            <View pointerEvents="none" style={styles.mapSearchEmpty}>
              <AppText style={styles.mapSearchEmptyText}>
                No verified properties found
              </AppText>
            </View>
          )}

        <View
          pointerEvents="box-none"
          style={styles.headerContainer}
          onLayout={(event) =>
            setHeaderHeight(event.nativeEvent.layout.height)
          }
        >
          <View style={styles.header}>
            <View style={styles.locationRow}>
              <View style={styles.locationSelector}>
                <CitySelector
                  value={city ?? activeCity}
                  onChange={handleCityChange}
                  borderless
                />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh properties"
                onPress={refreshHome}
                style={styles.filter}
              >
                <RefreshCw size={19} color={colors.primary} />
              </Pressable>

              <Pressable
                accessibilityLabel={`Filters${
                  activeFilterCount
                    ? `, ${activeFilterCount} active`
                    : ''
                }`}
                onPress={openFilters}
                style={styles.filter}
              >
                <SlidersHorizontal size={22} color={colors.primary} />
              </Pressable>
            </View>

            <View style={styles.searchWrapper}>
              <SearchBarV1
                value={activeSearchInput}
                onChangeText={setActiveSearchInput}
                onFilterPress={() => {}}
                placeholder="Search properties or location..."
                showFilter={false}
              />
            </View>
          </View>

          <View style={styles.categories}>
            {(['plots', 'agriculture'] as const).map((item) => (
              <Pressable
                key={item}
                accessibilityRole="tab"
                accessibilityState={{
                  selected: category === item,
                }}
                onPress={() => setCategory(item)}
                style={[
                  styles.category,
                  category === item && styles.activeFilter,
                ]}
              >
                <AppText
                  variant="caption"
                  style={
                    category === item
                      ? styles.selectedStyle
                      : undefined
                  }
                >
                  {item === 'plots'
                    ? 'Plots'
                    : 'Sheti'}
                </AppText>
              </Pressable>
            ))}
          </View>
        </View>

        {viewMode === 'map' && (
          <Pressable
            onPress={() => setShowMapStyles(true)}
            style={[
              styles.layers,
              { top: headerHeight + 25 },
            ]}
          >
            <Layers size={22} color={colors.primary} />
          </Pressable>
        )}

        {viewMode === 'map' && selectedPlotId && mapPlots.some(plot => plot.id === selectedPlotId) && (
          <View style={styles.selectedMapStack}>
            <Pressable
              onPress={() => setViewMode('list')}
              style={styles.viewToggleInStack}
            >
              <List size={18} color={colors.primary} />
              <AppText>List view</AppText>
            </Pressable>
            <PlotCard
              plot={mapPlots.find(plot => plot.id === selectedPlotId)!}
              onPress={() => undefined}
              onPressDetails={() => void openPlot(selectedPlotId)}
              mapVariant
            />
          </View>
        )}

        {!selectedPlotId && <Pressable
          onPress={() =>
            setViewMode((current) =>
              current === 'map' ? 'list' : 'map'
            )
          }
          style={[
            styles.viewToggle,
            {
              bottom:
                viewMode === 'map' &&
                (!agricultureSelected || mapPlots.length > 0)
                  ? spacing.xl
                  : spacing.xl,
            },
          ]}
        >
          {viewMode === 'map' ? (
            <List size={18} color={colors.primary} />
          ) : (
            <MapIcon size={18} color={colors.primary} />
          )}

          <AppText>
            {viewMode === 'map' ? 'List view' : 'Map view'}
          </AppText>
        </Pressable>}

        {agricultureSelected &&
          !loading &&
          !error &&
          matchingPlots.length === 0 && (
            <View
              pointerEvents="box-none"
              style={styles.agricultureEmpty}
            >
              <AgricultureEmptyState
                hasListings={agricultureRecords.length > 0}
                onClear={clearFilters}
              />
            </View>
          )}

        {!agricultureSelected &&
          !loading &&
          !error &&
          matchingPlots.length === 0 && (
            <View >
              

              {activeFilterCount > 0 && (
                <Pressable
                  onPress={clearFilters}
                  style={styles.clearButton}
                >
                  <AppText style={styles.clearText}>
                    Clear filters
                  </AppText>
                </Pressable>
              )}
            </View>
          )}

        {loading && (
          <View
            pointerEvents="none"
            style={[
              styles.loadingOverlay,
              agricultureSelected && viewMode === 'list' && styles.agricultureListLoadingOverlay,
              {
                top: headerHeight + 72,
                bottom:
                  viewMode === 'map' && mapPlots.length > 0
                    ? carouselHeight + spacing.xl
                    : 0,
              },
            ]}
          >
            <PropertyLoadingIndicator />
          </View>
        )}

        {!loading && (
          <View
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              top: headerHeight + 28,
              left: 16,
              maxWidth: '70%',
            }}
          >
            {error ? (
              <Pressable onPress={refresh}>
                <AppText>{error} · Tap to retry</AppText>
              </Pressable>
            ) : (
              agricultureSelected &&
              viewMode === 'map' &&
              matchingPlots.length > 0 && (
                <View style={styles.results}>
                  <AppText variant="caption">
                    {matchingPlots.length} matching{' '}
                    {matchingPlots.length === 1
                      ? 'property'
                      : 'properties'}
                  </AppText>
                </View>
              )
            )}
          </View>
        )}

        <AppBottomSheet
          visible={showMapStyles}
          onClose={() => setShowMapStyles(false)}
          title="Map style"
        >
          {mapStyles.map((style) => (
            <Pressable
              key={style.id}
              disabled={!style.urlTemplate}
              onPress={() => {
                setMapStyle(style.id);
                setShowMapStyles(false);
              }}
              style={styles.styleOption}
            >
              <AppText>{style.label}</AppText>

              {mapStyle === style.id && (
                <AppText style={styles.selectedStyle}>
                  ✓
                </AppText>
              )}
            </Pressable>
          ))}
        </AppBottomSheet>
      </View>

      <Modal
        visible={showAgricultureFilters}
        animationType="slide"
        onRequestClose={() =>
          setShowAgricultureFilters(false)
        }
      >
        {showAgricultureFilters && (
          <AgricultureFilterScreen
            applied={agricultureFilters}
            records={agricultureRecords}
            loading={loading}
            error={error}
            onClose={() =>
              setShowAgricultureFilters(false)
            }
            onApply={(next) => {
              setAgricultureFilters(next);
              setShowAgricultureFilters(false);
            }}
          />
        )}
      </Modal>

      <NetworkErrorModal
        visible={!!error && isNetworkError(new Error(error))}
        loading={loading}
        onRetry={refresh}
        onCancel={() => {}}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  map: {
    flex: 1,
    position: 'relative',
  },
  hiddenMap: {
    opacity: 0,
  },
  listOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  loadingOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agricultureListLoadingOverlay: {
    backgroundColor: 'transparent',
  },
  viewToggle: {
    position: 'absolute',
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  headerContainer: {
    position: 'absolute',
    top: 0,
    paddingTop:0,
    marginTop:0,
    left: 0,
    right: 0,
    gap: 15,
  },
  agricultureEmpty: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categories: {
    flexDirection: 'row',
    gap: 6,
  },
  category: {
    paddingHorizontal: 12,
    minHeight: 38,
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderRadius: 17,
    borderColor: colors.border,
    borderWidth: 1,
  },
  results: {
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 0,
    paddingVertical: 5,
  },
  header: {
    gap: spacing.xs,
    borderRadius: 0,
    backgroundColor: colors.background,
    borderWidth: 0,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 42,
    minWidth: 90,
    marginTop: 3
  },
  locationSelector: {
    flex: 1,
    minWidth: 0,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
    paddingBottom:9,
    padding:5
  },
  searchWrapper: {
    flex: 1,
    minWidth: 0,
    paddingBottom: spacing.sm,
    paddingHorizontal: 5,
  },
  mapSearchEmpty: {
    position: 'absolute',
    top: 180,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  mapSearchEmptyText: {
    color: colors.muted,
  },
  filter: {
    position: 'relative',
    width: 35,
    height: 35,
    borderWidth: 0.5,
    borderColor:'white',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
  },
  activeFilter: {
    borderColor: '#8CFF32',
  },
  layers: {
    position: 'absolute',
    right: spacing.lg,
    top: 90,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  styleOption: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  selectedStyle: {
    color: colors.primary,
  },
  carousel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: spacing.xs,
  },
  selectedMapStack: {
    position: 'absolute',
    left: 0,
    right: spacing.md,
    bottom: spacing.lg,
    zIndex: 5,
    gap: spacing.md,
  },
  viewToggleInStack: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderRadius: 24,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  closeMapCard: {
    position: 'absolute',
    right: spacing.sm,
    top: spacing.sm,
    zIndex: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  empty: {
    position: 'absolute',
    alignSelf: 'center',
    top: '35%',
    width: '82%',
    padding: spacing.xl,
    gap: spacing.sm,
    alignItems: 'center',
    borderRadius: 18,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  clearButton: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 20,
    backgroundColor: colors.primary,
  },
  clearText: {
    color: colors.background,
    fontWeight: '800',
  },
});
