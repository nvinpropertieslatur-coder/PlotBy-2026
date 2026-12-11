import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AppText } from '../../browse/components/ui';
import { spacing, radius } from '../../browse/theme';
import colorsV1 from '../../theme/colors.v1';
import typographyV1 from '../../theme/typography.v1';
import { getFavouriteProperties, toggleFavouriteProperty } from '../../services/favouritePropertyStore';

const titleFor = item => item.title || item.property_title || item.property_name || item.property_type || item.propertyType || 'Property';
const locationFor = item => [item.address || item.locality, item.city || item.town, item.pincode].filter(Boolean).join(', ');

export default function SavedPlotsScreen({ navigation, route }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await getFavouriteProperties());
    } catch (loadError) {
      setError(loadError?.message || 'Unable to load saved properties.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const remove = async item => {
    try {
      await toggleFavouriteProperty(item);
      setItems(current => current.filter(saved => {
        const sameId = saved.id === item.id;
        const sameSource = (saved.source_table || 'properties') === (item.source_table || 'properties');
        return !sameId || !sameSource;
      }));
    } catch (removeError) {
      Alert.alert('Unable to remove saved property', removeError?.message || 'Please try again.');
    }
  };
  const showBackButton = route?.name !== 'SavedProperties';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        {showBackButton && <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.backButton}>
          <AppText style={styles.back}>‹ Back</AppText>
        </Pressable>}
        <AppText variant="title">Saved Properties</AppText>
        <AppText muted>Your saved properties are kept on this device.</AppText>

        {loading ? <AppText muted>Loading saved properties…</AppText> : null}
        {!!error && <AppText style={styles.error}>{error}</AppText>}

        {!loading && !error && items.map(item => (
          <View key={`${item.source_table || 'properties'}:${item.id}`} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${titleFor(item)}`}
              style={styles.cardBody}
              onPress={() => navigation.navigate('PropertyDetails', {
                propertyId: String(item.id),
                property: item,
                source: 'favourites',
                sourceTable: item.source_table,
              })}
            >
              <AppText variant="title" numberOfLines={1}>{titleFor(item)}</AppText>
              <AppText muted numberOfLines={2}>{locationFor(item) || 'Location not provided'}</AppText>
              {(item.total_amount || item.finalAmount) ? <AppText style={styles.price}>₹{Number(item.total_amount || item.finalAmount).toLocaleString('en-IN')}</AppText> : null}
              <AppText style={styles.openLabel}>View property</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${titleFor(item)} from saved properties`} onPress={() => void remove(item)} style={styles.removeButton}>
              <MaterialCommunityIcons name="bookmark" size={22} color={colorsV1.primaryColor} />
            </Pressable>
          </View>
        ))}

        {!loading && !error && items.length === 0 && (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="bookmark-outline" size={54} color={colorsV1.primaryColor} />
            <AppText variant="title">No saved properties yet</AppText>
            <AppText muted style={styles.emptyCopy}>Tap the bookmark on any property to save it here.</AppText>
            <Pressable onPress={() => navigation.navigate('MainTabs', { screen: 'Property' })} style={styles.button}>
              <AppText style={styles.buttonText}>Explore Properties</AppText>
            </Pressable>
          </View>
        )}
        {!loading && error ? (
          <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.button}>
            <AppText style={styles.buttonText}>Try again</AppText>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colorsV1.backgroundColor },
  content: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  backButton: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
  back: { color: colorsV1.primaryColor, fontFamily: typographyV1.fontFamily, fontSize: 18 },
  card: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderRadius: radius.lg, backgroundColor: colorsV1.backgroundSecondary, borderWidth: 1, borderColor: colorsV1.borderColor, gap: spacing.sm },
  cardBody: { flex: 1, gap: spacing.xs, paddingVertical: spacing.xs },
  price: { color: colorsV1.primaryColor, fontFamily: typographyV1.fontFamily, fontWeight: '800' },
  openLabel: { color: colorsV1.primaryColor, fontFamily: typographyV1.fontFamily, fontWeight: '700', marginTop: spacing.xs },
  removeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  emptyCopy: { textAlign: 'center' },
  button: { alignSelf: 'center', marginTop: spacing.md, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: 999, backgroundColor: colorsV1.primaryColor },
  buttonText: { color: colorsV1.backgroundColor, fontFamily: typographyV1.fontFamily, fontWeight: '800' },
  error: { color: colorsV1.errorColor },
});
