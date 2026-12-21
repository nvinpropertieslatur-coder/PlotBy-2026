import { useState } from 'react';
import { LayoutAnimation, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../../components/modals/themedAlert';
import { ChevronDown, Headset, Mail, Phone } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../browse/components/ui';
import { radius, spacing } from '../../browse/theme';
import colors from '../../theme/colors.v1';
import ScreenHeaderV1 from '../../components/ScreenHeaderV1';

const questions = [
  ['How do I post a property?', 'Open Add Property, choose the property type, complete the requested details, and submit the listing.'],
  ['How do I manage my properties?', 'Open My Properties from the profile menu to view and edit listings connected to your account.'],
  ['How does verification work?', 'A PlotBy verification agent reviews submitted information. The listing stays pending until the agent completes the review.'],
  ['Where are Saved Properties?', 'Open a property and tap the bookmark icon. Your saved listings are available from Saved Properties in the profile menu.'],
  ['How do subscriptions work?', 'Open Subscription from the profile menu to review the plans currently available in the app.'],
  ['How do I manage my account?', 'Open Edit Profile from the profile menu to update the personal information available in the app.'],
];

const email = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || '';
const phone = process.env.EXPO_PUBLIC_SUPPORT_PHONE?.trim().replace(/[\s().-]/g, '') || '';
const actions = [
  { title: 'Email Support', Icon: Mail, url: /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email) ? `mailto:${encodeURIComponent(email).replace('%40', '@')}` : null },
  { title: 'Call Support', Icon: Phone, url: /^\+?\d{7,15}$/.test(phone) ? `tel:${phone}` : null },
];

export default function HelpScreen({ navigation }) {
  const [open, setOpen] = useState(null);

  function toggleQuestion(index) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen(current => current === index ? null : index);
  }

  async function openContact(url) {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Unable to open support', 'Check that an email or phone app is available on this device.');
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeaderV1 title="Help & Support" onBack={() => navigation.goBack()} />
        <View style={styles.intro}>
          <Headset color={colors.primaryColor} size={28} />
          <AppText style={styles.questionLabel} muted>We&apos;re here to help you with your PlotBy experience.</AppText>
        </View>

        <AppText style={styles.heading}>Frequently Asked Questions</AppText>
        {questions.map(([question, answer], index) => {
          const expanded = open === index;
          return (
            <View key={question} style={styles.card}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => toggleQuestion(index)} style={styles.question}>
                <AppText style={styles.questionLabel}>{question}</AppText>
                <ChevronDown size={20} color={colors.primaryColor} style={expanded && styles.expandedIcon} />
              </Pressable>
              {expanded && <AppText muted style={styles.answer}>{answer}</AppText>}
            </View>
          );
        })}

        <View style={[styles.card, styles.contact]}>
          <AppText style={styles.heading}>Contact Support</AppText>
          <AppText muted>Need help with PlotBy? Our support team is here to assist you.</AppText>
          {actions.map(({ title, Icon, url }) => (
            <Pressable key={title} disabled={!url} accessibilityRole="button" accessibilityState={{ disabled: !url }} style={styles.action} onPress={() => void openContact(url)}>
              <Icon size={20} color={url ? colors.primaryColor : colors.textMuted} />
              <AppText style={styles.questionLabel} muted={!url}>{title}</AppText>
              {!url && <AppText muted>Not configured</AppText>}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backgroundColor },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.xl, gap: spacing.md },
  intro: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  heading: { color: colors.primaryColor, fontSize: 17, fontWeight: '700' },
  card: { backgroundColor: colors.cardBackground, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderColor },
  question: { minHeight: 52, padding: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  questionLabel: { flex: 1 },
  expandedIcon: { transform: [{ rotate: '180deg' }] },
  answer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, lineHeight: 22 },
  contact: { marginTop: spacing.md, padding: spacing.lg, gap: spacing.md },
  action: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});

