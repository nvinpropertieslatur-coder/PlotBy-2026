import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/appnavigator';
import ProfileCompletionPrompt from './src/components/ProfileCompletionPrompt';
import { ThemedAlertHost } from './src/components/modals/themedAlert';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { supabase } from './src/lib/supabase';
import ConnectivityGate from './src/components/ConnectivityGate';

const navigationRef = createNavigationContainerRef();
export default function App() {
 useEffect(() => {
  void supabase.auth.getSession().then(({ data, error }) => {
   if (error) console.error('[Auth] Session restoration failed:', { code: error.code, message: error.message });
   else console.info('[Auth] Session restored on launch:', { available: !!data.session, userId: data.session?.user?.id || null });
  });
  if (Platform.OS === 'web') return;
  if (AppState.currentState === 'active') supabase.auth.startAutoRefresh();
  const subscription = AppState.addEventListener('change', state => {
   if (state === 'active') supabase.auth.startAutoRefresh();
   else supabase.auth.stopAutoRefresh();
  });
  return () => { subscription.remove(); supabase.auth.stopAutoRefresh(); };
 }, []);
 return <SafeAreaProvider><ConnectivityGate><NavigationContainer ref={navigationRef}><AppNavigator /><ProfileCompletionPrompt navigationRef={navigationRef} /></NavigationContainer><ThemedAlertHost /></ConnectivityGate></SafeAreaProvider>;
}
