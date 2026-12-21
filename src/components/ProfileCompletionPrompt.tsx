import { useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

const ACTIVE_USE_DELAY_MS = 2 * 60 * 1000;

function needsProfileCompletion(user: User | null) {
  const metadata = user?.user_metadata || {};
  return ![
    metadata.full_name,
    metadata.dob,
    metadata.address,
    metadata.city,
  ].every((value) => typeof value === 'string' && value.trim().length > 0);
}

type NavigationRef = {
  isReady: () => boolean;
  getCurrentRoute: () => { name: string } | undefined;
  navigate: (name: string) => void;
};

export default function ProfileCompletionPrompt({ navigationRef }: { navigationRef: NavigationRef }) {
  const [user, setUser] = useState<User | null>(null);
  const [visible, setVisible] = useState(false);
  const shownForUser = useRef<string | null>(null);
  const userId = user?.id;
  const profileIncomplete = needsProfileCompletion(user);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user || null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        shownForUser.current = null;
        setVisible(false);
      }
      if (event === 'SIGNED_IN' && session?.user.id !== shownForUser.current) {
        setVisible(false);
      }
      if (session?.user && !needsProfileCompletion(session.user)) setVisible(false);
      setUser(session?.user || null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId || !profileIncomplete || shownForUser.current === userId) return;

    let activeUseMs = 0;
    let previousTick = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const elapsed = Math.min(now - previousTick, 1000);
      previousTick = now;

      const routeName = navigationRef.isReady()
        ? navigationRef.getCurrentRoute()?.name
        : undefined;
      const inApp = Boolean(routeName && !['SignIn', 'OTP', 'EditProfile'].includes(routeName));

      if (AppState.currentState === 'active' && inApp) {
        activeUseMs += elapsed;
      }

      if (activeUseMs >= ACTIVE_USE_DELAY_MS) {
        shownForUser.current = userId;
        setVisible(true);
        clearInterval(timer);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [navigationRef, userId, profileIncomplete]);

  const completeProfile = () => {
    setVisible(false);
    if (navigationRef.isReady()) navigationRef.navigate('EditProfile');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => setVisible(false)}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name="person-outline" size={25} color="#7CFF36" />
          </View>
          <Text style={styles.title}>Complete your profile</Text>
          <Text style={styles.message}>
            Add a few details to finish setting up your PlotBy account.
          </Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={completeProfile}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Complete your profile"
          >
            <Text style={styles.primaryText}>Complete profile</Text>
            <Ionicons name="arrow-forward" size={17} color="#071006" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => setVisible(false)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Complete profile later"
          >
            <Text style={styles.secondaryText}>Maybe later</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    padding: 24,
    borderRadius: 24,
    backgroundColor: '#111A15',
    borderWidth: 1,
    borderColor: 'rgba(124, 255, 54, 0.3)',
    alignItems: 'center',
  },
  icon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(124, 255, 54, 0.12)',
    marginBottom: 16,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    color: '#AAB8AF',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 9,
    marginBottom: 22,
  },
  primaryButton: {
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#7CFF36',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  primaryText: {
    color: '#071006',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 7,
  },
  secondaryText: {
    color: '#AAB8AF',
    fontSize: 14,
    fontWeight: '600',
  },
});
