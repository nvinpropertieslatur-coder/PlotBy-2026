
import { supabase } from './lib/supabase';

async function testConnection() {
  const { data, error } = await supabase
    .from('properties')
    .select('*')
    .limit(5);

  if (error) {
    console.error('Supabase Error:', error.message);
    return;
  }

  console.log('Supabase Connected!');
  console.log('Properties:', data);
}

testConnection();

