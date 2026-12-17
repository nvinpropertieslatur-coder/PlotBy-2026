import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';

const TABLES = ['properties', 'agricultural_properties'];
const listeners = new Set();
let channel = null;
let appStateSubscription = null;
let retryTimer = null;
let retryAttempt = 0;
let wasConnected = false;
let needsRefresh = false;

function emit(event) {
  listeners.forEach(listener => {
    try { listener(event); } catch (error) { console.warn('[Properties] Realtime listener failed:', error?.message || error); }
  });
}

function connect() {
  if (channel || listeners.size === 0) return;
  const subscriptions = TABLES.reduce((current, table) => current.on(
    'postgres_changes', { event: '*', schema: 'public', table }, payload => emit({
      kind: 'change', table, eventType: payload.eventType,
      record: payload.new || null, oldRecord: payload.old || null,
    }),
  ), supabase.channel('plotby-property-sync'));
  channel = subscriptions.subscribe(status => {
    if (status === 'SUBSCRIBED') {
      const recovered = needsRefresh;
      wasConnected = true;
      needsRefresh = false;
      retryAttempt = 0;
      clearTimeout(retryTimer);
      retryTimer = null;
      if (recovered) emit({ kind: 'reconnected' });
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      if (wasConnected) needsRefresh = true;
      wasConnected = false;
      if (listeners.size === 0) return;
      const failedChannel = channel;
      channel = null;
      if (failedChannel) void supabase.removeChannel(failedChannel);
      clearTimeout(retryTimer);
      const delay = Math.min(1000 * (2 ** retryAttempt), 30000);
      retryAttempt += 1;
      retryTimer = setTimeout(connect, delay);
    }
  });
}

function stop() {
  clearTimeout(retryTimer);
  retryTimer = null;
  if (channel) void supabase.removeChannel(channel);
  channel = null;
  wasConnected = false;
  needsRefresh = false;
  retryAttempt = 0;
  appStateSubscription?.remove();
  appStateSubscription = null;
}

export function subscribeToPropertyChanges(listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        emit({ kind: 'foreground' });
        connect();
      }
    });
  }
  connect();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
}
