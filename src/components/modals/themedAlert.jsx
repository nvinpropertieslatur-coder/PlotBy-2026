import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

let currentAlert = null;
const listeners = new Set();

function publish(nextAlert) {
  currentAlert = nextAlert;
  listeners.forEach((listener) => listener(nextAlert));
}

export const Alert = {
  alert(title, message, buttons, options = {}) {
    const safeButtons = Array.isArray(buttons) && buttons.length
      ? buttons
      : [{ text: 'OK', style: 'default' }];
    publish({ title: title || 'PlotBy', message: message || '', buttons: safeButtons, options });
  },
};

export function ThemedAlertHost() {
  const [alert, setAlert] = useState(currentAlert);

  useEffect(() => {
    listeners.add(setAlert);
    return () => listeners.delete(setAlert);
  }, []);

  const close = () => {
    const dismissedAlert = currentAlert;
    publish(null);
    dismissedAlert?.options?.onDismiss?.();
  };

  const choose = (button) => {
    const dismissedAlert = currentAlert;
    publish(null);
    button?.onPress?.();
    if (!button?.onPress) dismissedAlert?.options?.onDismiss?.();
  };

  const titleText = String(alert?.title || '').toLowerCase();
  const tone = /success|sent|saved|complete|updated|deleted/.test(titleText)
    ? 'success'
    : /warning|select|permission/.test(titleText)
      ? 'warning'
      : /check|required|invalid|expired|denied|unable|error|failed|unavailable/.test(titleText)
      ? 'error'
      : 'neutral';
  const iconName = tone === 'success' ? 'checkmark' : tone === 'warning' ? 'warning' : tone === 'error' ? 'alert-circle' : 'information';
  const iconColor = tone === 'success' ? '#7CFF00' : tone === 'warning' ? '#F5C451' : tone === 'error' ? '#FF6B6B' : '#B0B0B0';

  return (
    <Modal
      visible={Boolean(alert)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={close}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close alert" />
        {!!alert && (
          <View style={styles.card} accessibilityViewIsModal>
            <Pressable style={styles.close} onPress={close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={20} color="#B0B0B0" />
            </Pressable>
            <View style={[styles.iconWrap, tone === 'error' && styles.errorIconWrap, tone === 'warning' && styles.warningIconWrap]}>
              <Ionicons name={iconName} size={24} color={iconColor} />
            </View>
            <Text accessibilityRole="header" style={styles.title}>{alert.title}</Text>
            {!!alert.message && <Text style={styles.message}>{alert.message}</Text>}
            <View style={styles.actions}>
              {alert.buttons.map((button, index) => {
                const secondary = button.style === 'cancel' || alert.buttons.length > 1 && index === 0;
                const danger = button.style === 'destructive';
                return (
                  <Pressable
                    key={`${button.text || 'action'}-${index}`}
                    style={({ pressed }) => [
                      styles.button,
                      secondary && styles.secondaryButton,
                      danger && styles.dangerButton,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => choose(button)}
                    accessibilityRole="button"
                    accessibilityLabel={button.text || 'Continue'}
                  >
                    {button.isPending ? <ActivityIndicator color="#000" /> : (
                      <Text style={[styles.buttonText, secondary && styles.secondaryText, danger && styles.dangerText]}>
                        {button.text || 'Continue'}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22, backgroundColor: 'rgba(0,0,0,0.76)' },
  card: { width: '100%', maxWidth: 400, padding: 22, paddingTop: 24, alignItems: 'center', backgroundColor: '#121212', borderRadius: 18, borderWidth: 1, borderColor: '#263326' },
  close: { position: 'absolute', top: 10, right: 10, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1B1B1B' },
  iconWrap: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', marginBottom: 14, backgroundColor: 'rgba(124,255,0,0.12)', borderWidth: 1, borderColor: 'rgba(124,255,0,0.2)' },
  errorIconWrap: { backgroundColor: 'rgba(255,107,107,0.1)', borderColor: 'rgba(255,107,107,0.2)' },
  warningIconWrap: { backgroundColor: 'rgba(245,196,81,0.1)', borderColor: 'rgba(245,196,81,0.2)' },
  title: { width: '100%', paddingHorizontal: 8, color: '#FFFFFF', fontSize: 19, fontWeight: '700', textAlign: 'center' },
  message: { width: '100%', marginTop: 8, marginBottom: 20, color: '#B0B0B0', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  actions: { width: '100%', gap: 10 },
  button: { minHeight: 48, paddingHorizontal: 18, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#7CFF00' },
  buttonText: { color: '#080A06', fontSize: 15, fontWeight: '700' },
  secondaryButton: { backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#343434' },
  secondaryText: { color: '#FFFFFF' },
  dangerButton: { backgroundColor: '#351B1B', borderWidth: 1, borderColor: '#713939' },
  dangerText: { color: '#FF7A7A' },
  pressed: { opacity: 0.82 },
});
