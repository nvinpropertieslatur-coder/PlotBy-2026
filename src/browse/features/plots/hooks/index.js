import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  getAgriculturePropertiesPage,
  getProperties,
  getPropertiesPage,
  getPropertyMarkers,
  SERVER_PAGINATION_RPC_ENABLED,
} from '../../../../services/propertyService';
import { supabase } from '../../../../lib/supabase';
import { propertyToPlot } from '../propertyAdapter';
import { isAgriculture } from '../../agriculture/filters';

const PAGE_SIZE = 10;
const EMPTY_FILTERS = {};
const uniqueById = rows => [...new Map((rows || []).filter(row => row?.id != null).map(row => [String(row.id), row])).values()];

export function useCityPlots(cityId, options = {}) {
  const [results, setResults] = useState({ plots: [], agriculture: [] }), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [serverMeta, setServerMeta] = useState({ plots: { totalCount: 0, page: 0, hasMore: false }, agriculture: { totalCount: 0, page: 0, hasMore: false }, markers: { plots: [], agriculture: [] }, markerReady: { plots: false, agriculture: false } });
  const generation = useRef(0), focused = useRef(false);
  const serverEnabled = options?.enabled === true;
  const serverCategory = options?.category === 'agriculture' ? 'agriculture' : 'plots';
  const serverPage = Number(options?.page) || 0;
  const serverPlotFilters = options?.plotFilters || EMPTY_FILTERS;
  const serverAgricultureFilters = options?.agricultureFilters || EMPTY_FILTERS;
  const serverSort = options?.sort || 'recommended';
  const load = useCallback(async () => {
    const request = ++generation.current;
    setResults(current => ({ ...current, plots: [] })); setLoading(true); setError('');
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
      const markerResult = await getPropertyMarkers({ agriculture: markerCategory === 'agriculture', filters: markerFilters, sort: serverSort }).catch(reason => {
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
  }, [cityId, serverEnabled, serverCategory, serverPage, serverPlotFilters, serverAgricultureFilters, serverSort]);
  useFocusEffect(useCallback(() => {
    focused.current = true; void load();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    return () => { focused.current = false; generation.current++; listener.remove(); };
  }, [load]));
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
  useEffect(() => {
    if (!focused.current) return undefined;
    const channelName = `shared-property-listings-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase.channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'properties' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agricultural_properties' }, load)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);
  return { ...results, loading, error, refresh: load, pageSize: PAGE_SIZE, serverMeta };
}
