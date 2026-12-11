import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../browse/components/ui';
import { colors, radius, spacing, typography } from '../../browse/theme';
import appConfig from '../../../app.json';

const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || '';
const supportPhone = process.env.EXPO_PUBLIC_SUPPORT_PHONE?.trim().replace(/[\s().-]/g, '') || '';
const validSupportEmail = /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(supportEmail);
const validSupportPhone = /^\+?\d{7,15}$/.test(supportPhone);

const infoByTitle = {
  'Privacy Policy': [
    ['Information used by PlotBy', 'Property details submitted in the app are stored in the connected Supabase project to provide listings and property management. If sign-in is enabled, Supabase handles the authentication session.'],
    ['Saved properties and settings', 'Saved properties and app settings are stored on this device using local app storage.'],
    ['Your choices', 'Only submit information you are authorized to share. You can remove locally saved properties from the Saved Properties screen.'],
  ],
  'Terms & Conditions': [
    ['Property information', 'You are responsible for providing accurate property details and for having permission to submit them.'],
    ['Verification', 'Verification is a review of the information submitted to PlotBy. It is not a title search, legal opinion, or guarantee of a transaction.'],
    ['Using the app', 'Use PlotBy lawfully and do not submit misleading, unlawful, or third-party information without permission.'],
  ],
  'Contact Support': [
    ['Support channels', 'No email address or phone support channel is configured in this app yet.'],
    ['Before contacting support', 'Keep the affected property ID and a description of the issue available when a support channel is added.'],
  ],
};

export default function InfoScreen({ navigation, route }) {
  const title = route.params?.title || 'PlotBy';
  const isAbout = title === 'About PlotBy';
  const legalSections = infoByTitle[title] || [];

  async function openSupport(url) {
    try { await Linking.openURL(url); }
    catch { Alert.alert('Unable to open support', 'Check that a suitable app is available on this device.'); }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton}>
          <AppText style={styles.back}>‹ Back</AppText>
        </Pressable>
        {isAbout && (
          <View style={styles.brandMark}>
            <AppText style={styles.brandText}>P</AppText>
          </View>
        )}
        <AppText variant="title">{title}</AppText>
        {isAbout && (
          <View style={styles.card}>
            <AppText muted style={styles.description}>PlotBy is a real estate property platform for discovering and managing plot and agricultural land listings.</AppText>
            <InfoSection title="Application name" description="PlotBy" />
            <InfoSection title="Application description" description="Real Estate Property Platform" />
            <InfoSection title="Version" description={appConfig.expo.version} />
          </View>
        )}
        {!!legalSections.length && (
          <View style={styles.card}>
            {legalSections.map(([heading, answer]) => <InfoSection key={heading} title={heading} description={answer} />)}
          </View>
        )}
        {title === 'Contact Support' && (
          <View style={styles.card}>
            {validSupportEmail && <Pressable accessibilityRole="button" onPress={() => void openSupport(`mailto:${supportEmail}`)} style={styles.supportButton}><AppText style={styles.supportText}>Email support · {supportEmail}</AppText></Pressable>}
            {validSupportPhone && <Pressable accessibilityRole="button" onPress={() => void openSupport(`tel:${supportPhone}`)} style={styles.supportButton}><AppText style={styles.supportText}>Call support · {supportPhone}</AppText></Pressable>}
            {!validSupportEmail && !validSupportPhone && <AppText muted>No support email or phone channel is configured in this app yet.</AppText>}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoSection({ title, description }) {
  return (
    <View style={styles.feature}>
      <View style={styles.featureCopy}>
        <AppText style={styles.featureTitle}>{title}</AppText>
        <AppText muted style={styles.featureDescription}>{description}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.xl, gap: spacing.lg },
  backButton: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
  back: { color: colors.primary, fontSize: 18 },
  brandMark: { width: 68, height: 68, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  brandText: { color: colors.background, ...typography.display },
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  description: { lineHeight: 24 },
  subheading: { color: colors.primary, marginTop: spacing.sm },
  feature: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  featureCopy: { flex: 1, gap: spacing.xs },
  featureTitle: { fontWeight: '700' },
  featureDescription: { lineHeight: 20 },
  tagline: { marginTop: spacing.md },
  supportButton: { minHeight: 48, justifyContent: 'center' },
  supportText: { color: colors.primary, ...typography.label },
});
