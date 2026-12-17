
import { supabase } from './supabase';

// Fetch regular properties
export async function getRegularProperties() {
  const { data, error } = await supabase
    .from('properties')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data || []).map(item => ({
    ...item,
    property_category: 'Regular Property',
    dashboard_status: item.status || 'active',
  }));
}

// Fetch agricultural properties
export async function getAgriculturalProperties() {
  const { data, error } = await supabase
    .from('agricultural_properties')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data || []).map(item => ({
    ...item,
    property_category: 'Agricultural Property',
    dashboard_status: item.verification_status || 'pending',
  }));
}

// Fetch both categories
export async function getAllProperties() {
  const [regular, agricultural] = await Promise.all([
    getRegularProperties(),
    getAgriculturalProperties(),
  ]);

  return [...regular, ...agricultural].sort(
    (a, b) =>
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
}
