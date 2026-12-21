import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';

const GUEST_KEY = '@plotby/guest-enquiries:v1';
const guestRows = async () => JSON.parse(await AsyncStorage.getItem(GUEST_KEY) || '[]');
const saveGuestRows = rows => AsyncStorage.setItem(GUEST_KEY, JSON.stringify(rows));
const currentUser = async () => (await supabase.auth.getUser()).data.user;

export async function listEnquiries() {
  const user = await currentUser();
  if (!user) return guestRows();
  const { data, error } = await supabase.from('enquiries').select('*').eq('created_by', user.id).order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createEnquiry(values) {
  const user = await currentUser();
  const row = { ...values, property_type: 'plot', status: 'pending', created_by: user?.id || null };
  if (!user) {
    const next = { ...row, id: `guest-enquiry:${Date.now()}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const rows = await guestRows(); await saveGuestRows([next, ...rows]); return next;
  }
  const { data, error } = await supabase.from('enquiries').insert(row).select().single();
  if (error) throw error;
  return data;
}

export async function updateEnquiry(id, values) {
  const user = await currentUser();
  if (!user) { const rows = await guestRows(); const next = rows.map(row => row.id === id ? { ...row, ...values, updated_at: new Date().toISOString() } : row); await saveGuestRows(next); return next.find(row => row.id === id); }
  const { data, error } = await supabase.from('enquiries').update(values).eq('id', id).eq('created_by', user.id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteEnquiry(id) {
  const user = await currentUser();
  if (!user) { await saveGuestRows((await guestRows()).filter(row => row.id !== id)); return; }
  const { error } = await supabase.from('enquiries').delete().eq('id', id).eq('created_by', user.id);
  if (error) throw error;
}

export async function getEnquiry(id) { return (await listEnquiries()).find(row => String(row.id) === String(id)) || null; }
