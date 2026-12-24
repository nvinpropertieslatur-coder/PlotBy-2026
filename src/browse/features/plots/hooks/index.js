import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  getAgriculturePropertiesPage,
  getProperties,
  getPropertiesPage,
  getPropertyMarkers,
  normalizePropertyRecord,
  isPubliclyEligibleProperty,
  SERVER_PAGINATION_RPC_ENABLED,
} from '../../../../services/propertyService';
import { subscribeToPropertyChanges } from '../../../../services/propertyRealtimeService';
import { supabase } from '../../../../lib/supabase';
import { propertyToPlot } from '../propertyAdapter';
import { isAgriculture } from '../../agriculture/filters';

const PAGE_SIZE = 10;
const EMPTY_FILTERS = {};
const uniqueById = rows => [...new Map((rows || []).filter(row => row?.id != null).map(row => [String(row.id), row])).values()];

export function useCityPlots(cityId, options = {}) {
  const [results, setResults] = useState({ plots: [], agriculture: [] }), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const resultsRef = useRef(results);
  useEffect(() => { resultsRef.current = results; }, [results]);
  const [serverMeta, setServerMeta] = useState({ plots: { totalCount: 0, page: 0, hasMore: false }, agriculture: { totalCount: 0, page: 0, hasMore: false }, markers: { plots: [], agriculture: [] }, markerReady: { plots: false, agriculture: false } });
  const generation = useRef(0), focused = useRef(false);
  const serverEnabled = options?.enabled === true;
  const serverCategory = options?.category === 'agriculture' ? 'agriculture' : 'plots';
  const serverPage = Number(options?.page) || 0;
  const serverPlotFilters = options?.plotFilters || EMPTY_FILTERS;
  const serverAgricultureFilters = options?.agricultureFilters || EMPTY_FILTERS;
  const serverSort = options?.sort || 'recommended';
  const disableMarkerRpc = options?.disableMarkerRpc === true;
  const load = useCallback(async () => {
    const request = ++generation.current;
    const activeResultKey = serverCategory === 'agriculture' ? 'agriculture' : 'plots';
    setResults(current => ({ ...current, [activeResultKey]: [] })); setLoading(true); setError('');
    const markerCategory = serverCategory === 'agriculture' ? 'agriculture' : 'plots';
    setServerMeta(current => ({ ...current, markers: { ...current.markers, [markerCategory]: [] }, markerReady: { ...current.markerReady, [markerCategory]: false } }));
    try {
      if (SERVER_PAGINATION_RPC_ENABLED && serverEnabled) {
        const category = serverCategory;
        const page = Math.max(0, serverPage);
        const filters = category === 'agriculture' ? serverAgricultureFilters : serverPlotFilters;
        const sort = serverSort;
        const [listing, markers] = await Promise.all([
          category === 'agriculture'
            ? getAgriculturePropertiesPage({ filters, page, pageSize: PAGE_SIZE, sort })
            : getPropertiesPage({ filters, page, pageSize: PAGE_SIZE, sort }),
          getPropertyMarkers({ agriculture: category === 'agriculture', filters, sort }),
        ]);
        if (request !== generation.current) return;
        const rows = uniqueById(listing.rows);
        const markerRows = uniqueById(markers);
        setResults(current => category === 'agriculture'
          ? { ...current, agriculture: rows }
          : { ...current, plots: rows.map(row => propertyToPlot(row, { allowMissingCoordinates: true })).filter(Boolean) });
        setServerMeta(current => ({
          ...current,
          [category]: { totalCount: listing.totalCount, page, hasMore: (page + 1) * PAGE_SIZE < listing.totalCount },
          markers: { ...current.markers, [category]: markerRows },
        }));
        return;
      }
      const rows = await getProperties();
      const markerFilters = markerCategory === 'agriculture' ? serverAgricultureFilters : serverPlotFilters;
      const markerResult = disableMarkerRpc ? null : await getPropertyMarkers({ agriculture: markerCategory === 'agriculture', filters: markerFilters, sort: serverSort }).catch(reason => {
        console.warn('[Properties] Marker RPC unavailable; using legacy listing markers:', reason?.message || reason);
        return null;
      });
      const agriculture = rows.filter(isAgriculture);
      const plots = rows.filter(row => !isAgriculture(row)).map(row => propertyToPlot(row, { allowMissingCoordinates: true }))
        .filter(plot => !!plot && plot.cityId === cityId.toLowerCase());
      const combinedForCity = [
        ...plots,
        ...agriculture.map(row => propertyToPlot(row, { allowMissingCoordinates: true })).filter(Boolean),
      ];
      const validCoordinateCount = combinedForCity.filter(plot => Number.isFinite(plot.latitude) && Number.isFinite(plot.longitude) && Math.abs(plot.latitude) <= 90 && Math.abs(plot.longitude) <= 180).length;
      console.info(`[Properties] Loaded ${rows.length} shared record(s); ${validCoordinateCount} have valid coordinates and ${combinedForCity.length - validCoordinateCount} cannot be mapped.`);
      if (request === generation.current) {
        setResults({ plots, agriculture });
        if (markerResult) setServerMeta(current => ({
          ...current,
          markers: { ...current.markers, [markerCategory]: uniqueById(markerResult) },
          markerReady: { ...current.markerReady, [markerCategory]: true },
        }));
      }
    } catch (reason) {
      console.error('[Properties] Map/List refresh failed:', reason instanceof Error ? reason.message : reason);
      if (request === generation.current) { setResults({ plots: [], agriculture: [] }); setError(reason instanceof Error ? reason.message : 'Unable to load properties'); }
    } finally { if (request === generation.current) setLoading(false); }
  }, [cityId, serverEnabled, serverCategory, serverPage, serverPlotFilters, serverAgricultureFilters, serverSort, disableMarkerRpc]);
  useFocusEffect(useCallback(() => {
    focused.current = true; void load();
    const unsubscribe = subscribeToPropertyChanges(event => {
      if (event.kind === 'foreground' || event.kind === 'reconnected' || event.eventType === 'INSERT') { void load(); return; }
      const row = event.eventType === 'DELETE' ? event.oldRecord : event.record;
      if (!row?.id) return;
      const table = event.table;
      const id = String(row.id);
      if (event.eventType === 'DELETE') {
        setResults(current => table === 'properties'
          ? { ...current, plots: current.plots.filter(item => String(item.id) !== id) }
          : { ...current, agriculture: current.agriculture.filter(item => String(item.id) !== id) });
        setServerMeta(current => ({ ...current, markers: { ...current.markers, [table === 'properties' ? 'plots' : 'agriculture']: current.markers[table === 'properties' ? 'plots' : 'agriculture'].filter(item => String(item.id) !== id) } }));
        return;
      }
      const normalized = normalizePropertyRecord(row, table);
      const listingStatus = String((table === 'agricultural_properties' ? normalized.listing_status : normalized.status) || '').toLowerCase();
      const inactiveAgriculture = table === 'agricultural_properties' && listingStatus !== 'active';
      if (inactiveAgriculture || !isPubliclyEligibleProperty(normalized, table)) {
        const category = table === 'properties' ? 'plots' : 'agriculture';
        setResults(current => table === 'properties'
          ? { ...current, plots: current.plots.filter(item => String(item.id) !== id) }
          : { ...current, agriculture: current.agriculture.filter(item => String(item.id) !== id) });
        setServerMeta(current => ({ ...current, markers: { ...current.markers, [category]: current.markers[category].filter(item => String(item.id) !== id) } }));
        return;
      }
      const found = table === 'properties'
        ? resultsRef.current.plots.some(item => String(item.id) === id)
        : resultsRef.current.agriculture.some(item => String(item.id) === id);
      setResults(current => {
        if (table === 'properties') {
          return { ...current, plots: found ? current.plots.map(item => String(item.id) === id ? propertyToPlot(normalized, { allowMissingCoordinates: true }) : item) : current.plots };
        }
        return { ...current, agriculture: found ? current.agriculture.map(item => String(item.id) === id ? normalized : item) : current.agriculture };
      });
      const category = table === 'properties' ? 'plots' : 'agriculture';
      setServerMeta(current => ({ ...current, markers: { ...current.markers, [category]: current.markers[category].map(item => String(item.id) === id ? { ...item, ...normalized } : item) } }));
      if (!found && String(normalized.city || '').trim().toLowerCase().replace(/\s+/g, '-') === cityId.toLowerCase()) void load();
    });
    return () => { focused.current = false; generation.current++; unsubscribe(); };
  }, [load, cityId]));
  useEffect(() => {
    let timer;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      generation.current++; setResults({ plots: [], agriculture: [] }); setError('');
      clearTimeout(timer);
      if (focused.current) timer = setTimeout(() => { void load(); }, 0);
    });
    return () => { clearTimeout(timer); subscription.unsubscribe(); };
  }, [load]);
  return { ...results, loading, error, refresh: load, pageSize: PAGE_SIZE, serverMeta };
}
