import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../browse/components/ui';
import { colors, radius, spacing, typography } from '../../browse/theme';

const settingOptions = [
  { title: 'Notifications', description: 'Notification delivery status and controls' },
  { title: 'About', description: 'Learn about PlotBy' },
  { title: 'Help', description: 'Answers to common questions' },
  { title: 'Privacy Policy', description: 'How app information is handled' },
  { title: 'Terms and Conditions', description: 'Terms for using PlotBy' },
  { title: 'Support', description: 'Support information' },
];

export default function SettingsScreen({ navigation }) {
  const [showNotificationsInfo, setShowNotificationsInfo] = useState(false);

  const openOption = title => {
    if (title === 'Notifications') {
      setShowNotificationsInfo(true);
      return;
    }
    const routeByTitle = {
      About: 'About',
      Help: 'Help',
      'Privacy Policy': 'Privacy',
      'Terms and Conditions': 'Terms',
      Support: 'ContactSupport',
    };
    navigation.navigate(routeByTitle[title]);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton}>
          <AppText style={styles.back}>‹ Back</AppText>
        </Pressable>
        <AppText variant="title">Settings</AppText>
        <AppText muted>Notifications, policies, and PlotBy support.</AppText>

        <View style={styles.card}>
          {settingOptions.map((option, index) => (
            <View key={option.title}>
              {index > 0 && <View style={styles.divider} />}
              <Pressable accessibilityRole="button" onPress={() => openOption(option.title)} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                <View style={styles.optionCopy}>
                  <AppText style={styles.optionTitle}>{option.title}</AppText>
                  <AppText muted variant="caption">{option.description}</AppText>
                </View>
                <AppText style={styles.chevron}>›</AppText>
              </Pressable>
            </View>
          ))}
        </View>
      </ScrollView>

      <Modal visible={showNotificationsInfo} transparent animationType="fade" onRequestClose={() => setShowNotificationsInfo(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <AppText variant="title">Notifications</AppText>
            <AppText muted>PlotBy notification delivery is not connected yet. Notification preferences will be available after delivery is implemented.</AppText>
            <Pressable accessibilityRole="button" onPress={() => setShowNotificationsInfo(false)} style={styles.closeButton}>
              <AppText style={styles.closeLabel}>Close</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md },
  backButton: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingVertical: spacing.xs },
  back: { color: colors.primary, fontSize: 18 },
  card: { paddingHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  option: { minHeight: 66, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  optionCopy: { flex: 1, gap: spacing.xs },
  optionTitle: { ...typography.body, fontWeight: '600' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  chevron: { color: colors.primary, fontSize: 24 },
  pressed: { opacity: 0.72 },
  modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.72)' },
  modalCard: { width: '100%', maxWidth: 440, gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  closeButton: { minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.md, backgroundColor: colors.primary },
  closeLabel: { color: colors.background, ...typography.label },
});
