import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../../components/modals/themedAlert';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowRight, Building2, CheckCircle2, Compass, FileText, Globe2, MapPin,
  Sprout, Users, WalletCards,
} from 'lucide-react-native';
import { AppText } from '../../browse/components/ui';
import { colors, radius, spacing, typography } from '../../browse/theme';
import appConfig from '../../../app.json';

const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || '';
const supportPhone = process.env.EXPO_PUBLIC_SUPPORT_PHONE?.trim().replace(/[\s().-]/g, '') || '';
const validSupportEmail = /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(supportEmail);
const validSupportPhone = /^\+?\d{7,15}$/.test(supportPhone);
const propertyDisclaimer = 'PlotBy serves as a platform for property discovery and connects buyers with property agents and builders. Users are responsible for independently verifying property ownership, legal documents, land boundaries, approvals, and other relevant details before entering into any transaction. Listing information and availability should be confirmed with the respective agent.';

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
  Disclaimer: [['Property transactions', propertyDisclaimer]],
  'Contact Support': [
    ['Support channels', 'Contact options are shown below when configured for this app.'],
    ['Before contacting support', 'Keep the affected property ID and a description of the issue available.'],
  ],
};

const services = [
  { Icon: Building2, title: 'Residential Properties', description: 'Discover residential plots and properties.' },
  { Icon: Sprout, title: 'Agricultural Land', description: 'Explore agricultural land listings.' },
  { Icon: MapPin, title: 'Location-Based Search', description: 'Find properties around the locations that matter to you.' },
  { Icon: Users, title: 'Direct Agent Contact', description: 'Connect with the agent listed for a property.' },
  { Icon: FileText, title: 'Property Information', description: 'Review property details and listed availability.' },
];

const steps = [
  ['01', 'Explore', 'Browse available properties.'],
  ['02', 'Discover', 'Review property details and locations.'],
  ['03', 'Connect', 'Contact the respective agent.'],
  ['04', 'Proceed', 'Independently verify the property before proceeding.'],
];

const reasons = [
  'Simple and user-friendly interface',
  'Residential and agricultural property categories',
  'Location-based property discovery',
  'Convenient agent communication',
  'Property availability information',
];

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
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton}>
          <AppText style={styles.back}>‹ Back</AppText>
        </Pressable>

        {isAbout ? (
          <>
            <View style={styles.hero}>
              <View style={styles.brandMark}><AppText style={styles.brandText}>P</AppText></View>
              <AppText style={styles.brandName}>PlotBy</AppText>
              <AppText style={styles.tagline}>Find Your Land. Build Your Future.</AppText>
              <AppText muted style={styles.heroDescription}>Your trusted platform for discovering residential plots, properties, and agricultural land.</AppText>
            </View>

            <InfoPanel title="About PlotBy" Icon={Globe2}>
              <AppText muted style={styles.paragraph}>PlotBy is a real estate platform designed to simplify buying, selling, and discovering properties. We connect property buyers with agents and builders through an easy-to-use digital platform. Our goal is to make property discovery convenient, accessible, and transparent.</AppText>
            </InfoPanel>

            <View style={styles.twoColumn}>
              <InfoPanel title="Our Mission" Icon={Compass} compact>
                <AppText muted style={styles.paragraph}>To simplify the property discovery process by connecting buyers, agents, and builders through technology and making real estate information more accessible.</AppText>
              </InfoPanel>
              <InfoPanel title="Our Vision" Icon={Globe2} compact>
                <AppText muted style={styles.paragraph}>To build a reliable digital platform that makes finding and exploring properties easier for everyone.</AppText>
              </InfoPanel>
            </View>

            <InfoPanel title="Our Services" Icon={Building2}>
              <View style={styles.serviceList}>
                {services.map(({ Icon, title: serviceTitle, description }) => (
                  <View key={serviceTitle} style={styles.serviceRow}>
                    <View style={styles.smallIcon}><Icon size={17} color={colors.primary} /></View>
                    <View style={styles.copy}>
                      <AppText style={styles.rowTitle}>{serviceTitle}</AppText>
                      <AppText muted variant="caption">{description}</AppText>
                    </View>
                  </View>
                ))}
              </View>
            </InfoPanel>

            <InfoPanel title="How PlotBy Works" Icon={ArrowRight}>
              <View style={styles.stepList}>
                {steps.map(([number, stepTitle, description]) => (
                  <View key={number} style={styles.stepRow}>
                    <View style={styles.stepNumber}><AppText style={styles.stepNumberText}>{number}</AppText></View>
                    <View style={styles.copy}>
                      <AppText style={styles.rowTitle}>{stepTitle}</AppText>
                      <AppText muted variant="caption">{description}</AppText>
                    </View>
                  </View>
                ))}
              </View>
            </InfoPanel>

            <InfoPanel title="Why Choose PlotBy?" Icon={CheckCircle2}>
              <View style={styles.reasonList}>
                {reasons.map(reason => (
                  <View key={reason} style={styles.reasonRow}>
                    <CheckCircle2 size={16} color={colors.primary} />
                    <AppText muted style={styles.reasonText}>{reason}</AppText>
                  </View>
                ))}
              </View>
            </InfoPanel>

            <InfoPanel title="Contact Us" Icon={Users}>
              {validSupportEmail || validSupportPhone ? (
                <View style={styles.contactList}>
                  {validSupportEmail && <ContactButton label={supportEmail} type="Email" onPress={() => void openSupport(`mailto:${supportEmail}`)} />}
                  {validSupportPhone && <ContactButton label={supportPhone} type="Call" onPress={() => void openSupport(`tel:${supportPhone}`)} />}
                </View>
              ) : <AppText muted style={styles.paragraph}>Contact details are not configured for this app yet.</AppText>}
            </InfoPanel>

            <InfoPanel title="Property Disclaimer" Icon={FileText}>
              <AppText muted style={styles.paragraph}>{propertyDisclaimer}</AppText>
            </InfoPanel>

            <View style={styles.legalPanel}>
              <AppText style={styles.panelTitle}>Legal Information</AppText>
              <LegalLink title="Privacy Policy" onPress={() => navigation.navigate('Privacy')} />
              <LegalLink title="Terms and Conditions" onPress={() => navigation.navigate('Terms')} />
              <LegalLink title="Disclaimer" onPress={() => navigation.navigate('Disclaimer')} />
            </View>

            <View style={styles.appInfo}>
              <WalletCards size={18} color={colors.primary} />
              <AppText style={styles.appInfoName}>PlotBy</AppText>
              <AppText muted variant="caption">Version {appConfig.expo.version}</AppText>
              <AppText muted variant="caption">© 2026 PlotBy. All rights reserved.</AppText>
            </View>
          </>
        ) : (
          <>
            <AppText variant="title">{title}</AppText>
            {!!legalSections.length && (
              <View style={styles.panel}>
                {legalSections.map(([heading, answer]) => <InfoSection key={heading} title={heading} description={answer} />)}
              </View>
            )}
            {title === 'Contact Support' && (
              <View style={styles.panel}>
                {validSupportEmail && <ContactButton label={supportEmail} type="Email" onPress={() => void openSupport(`mailto:${supportEmail}`)} />}
                {validSupportPhone && <ContactButton label={supportPhone} type="Call" onPress={() => void openSupport(`tel:${supportPhone}`)} />}
                {!validSupportEmail && !validSupportPhone && <AppText muted>No support email or phone channel is configured in this app yet.</AppText>}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoPanel({ title, Icon, compact = false, children }) {
  return (
    <View style={[styles.panel, compact && styles.compactPanel]}>
      <View style={styles.panelHeading}>
        <View style={styles.panelIcon}><Icon size={17} color={colors.primary} /></View>
        <AppText style={styles.panelTitle}>{title}</AppText>
      </View>
      {children}
    </View>
  );
}

function InfoSection({ title, description }) {
  return <View style={styles.feature}><AppText style={styles.rowTitle}>{title}</AppText><AppText muted style={styles.paragraph}>{description}</AppText></View>;
}

function ContactButton({ label, type, onPress }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.contactButton, pressed && styles.pressed]}><AppText muted variant="caption">{type}</AppText><AppText style={styles.contactText}>{label}</AppText><ArrowRight size={16} color={colors.primary} /></Pressable>;
}

function LegalLink({ title, onPress }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}><FileText size={16} color={colors.primary} /><AppText style={styles.legalText}>{title}</AppText><ArrowRight size={16} color={colors.muted} /></Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md },
  backButton: { alignSelf: 'flex-start', minHeight: 42, justifyContent: 'center', paddingRight: spacing.md },
  back: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  hero: { alignItems: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  brandMark: { width: 58, height: 58, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  brandText: { color: colors.background, fontSize: 34, fontWeight: '900' },
  brandName: { marginTop: spacing.sm, ...typography.display, color: colors.text },
  tagline: { marginTop: spacing.xs, color: colors.primary, ...typography.label, textAlign: 'center' },
  heroDescription: { maxWidth: 440, marginTop: spacing.md, lineHeight: 22, textAlign: 'center' },
  twoColumn: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md },
  panel: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  compactPanel: { flex: 1, padding: spacing.md },
  panelHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  panelIcon: { width: 30, height: 30, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(124,255,61,0.09)' },
  panelTitle: { ...typography.label, color: colors.text, fontWeight: '700', flex: 1 },
  paragraph: { lineHeight: 22 },
  serviceList: { gap: spacing.md },
  serviceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  smallIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: 'rgba(124,255,61,0.07)' },
  copy: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, ...typography.label, fontWeight: '600' },
  stepList: { gap: spacing.sm },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  stepNumber: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(124,255,61,0.09)', borderWidth: 1, borderColor: colors.border },
  stepNumberText: { color: colors.primary, ...typography.caption, fontWeight: '700' },
  reasonList: { gap: spacing.sm },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reasonText: { flex: 1 },
  contactList: { gap: spacing.sm },
  contactButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.elevated },
  contactText: { flex: 1, color: colors.primary, ...typography.label },
  legalPanel: { gap: spacing.xs, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  legalLink: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  legalText: { flex: 1, ...typography.label, color: colors.text },
  appInfo: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg },
  appInfoName: { color: colors.text, ...typography.label, fontWeight: '700' },
  feature: { gap: spacing.xs, paddingVertical: spacing.sm },
  pressed: { opacity: 0.72 },
});
