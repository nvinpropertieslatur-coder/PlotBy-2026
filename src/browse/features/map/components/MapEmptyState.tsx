import { MapPinOff } from 'lucide-react-native';
import { AppText } from '@/src/browse/components/ui';
import { colors, spacing } from '@/src/browse/theme';
import { StyleSheet, View } from 'react-native';

export function MapEmptyState() {
  return <View style={styles.card}>
    <MapPinOff size={22} color="#8CFF32" />
    <AppText style={styles.title}>No verified properties found</AppText>
    <AppText muted style={styles.message}>No properties found in this area. Try changing your filters or location.</AppText>
  </View>;
}

const styles = StyleSheet.create({
  card: { width: 250, alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.md, backgroundColor: 'rgba(16,19,16,0.94)', borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
