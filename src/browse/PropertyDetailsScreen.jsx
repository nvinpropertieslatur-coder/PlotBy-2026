import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Alert } from '../components/modals/themedAlert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getPropertyDetails, deleteProperty, normalizePropertyRecord } from '../services/propertyService';
import { subscribeToPropertyChanges } from '../services/propertyRealtimeService';
import { getDisplayPropertyStatus } from '../services/propertyStatus';
import { isFavouriteProperty, toggleFavouriteProperty } from '../services/favouritePropertyStore';
import { supabase } from '../lib/supabase';
import { AppText } from './components/ui';
import { colors, radius, spacing } from './theme';
import { formatCompactIndianCurrency, formatPriceInLakhsCrores, formatRatePerSqft } from '../utils/priceFormatter';
import { isNetworkError } from '../utils/networkUtils';
import { NetworkErrorModal, ActionConfirmModal } from '../components/modals';

const valueOr = (value, fallback = 'Not provided') => value == null || value === '' ? fallback : String(value);

function getVerificationStatusLabel(property) {
  if (!property) return 'Verification unavailable';
  return getDisplayPropertyStatus(property).replaceAll('_', ' ').replace(/^\w/, value => value.toUpperCase());
}

export default function PropertyDetailsScreen({ route, navigation }) {
  const incomingPlot = route.params?.plot || route.params?.property;
  const isProfileSource = route.params?.source === 'profile';

  const [record, setRecord] = useState(() => {
    if (incomingPlot) {
      return {
        id: incomingPlot.id,
        title: incomingPlot.title || incomingPlot.property_title || incomingPlot.property_name || incomingPlot.propertyType || incomingPlot.property_type || 'Property',
        property_type: incomingPlot.propertyType || incomingPlot.property_type || incomingPlot.type || 'Property',
        total_amount: incomingPlot.finalAmount ?? incomingPlot.total_amount ?? (incomingPlot.areaSqft && incomingPlot.ratePerSqft ? incomingPlot.areaSqft * incomingPlot.ratePerSqft : undefined),
        rate_per_sqft: incomingPlot.ratePerSqft ?? incomingPlot.rate_per_sqft,
        total_area: incomingPlot.areaSqft ?? incomingPlot.total_area,
        length: incomingPlot.length,
        width: incomingPlot.width,
        address: incomingPlot.address || incomingPlot.locality,
        city: incomingPlot.town || incomingPlot.city,
        pincode: incomingPlot.pincode,
        latitude: incomingPlot.latitude,
        longitude: incomingPlot.longitude,
        facing: incomingPlot.facing || incomingPlot.primaryFacing,
        facing_details: incomingPlot.facing_details || incomingPlot.facingDetails,
        road_details: incomingPlot.road_details || incomingPlot.roadDetails,
        fir_extension: incomingPlot.fir_extension || incomingPlot.firExtension,
        agent_full_name: incomingPlot.contactName || incomingPlot.agent_full_name,
        agent_contact_number: incomingPlot.contactNumber || incomingPlot.agent_contact_number,
        description: incomingPlot.description,
        status: incomingPlot.status,
        listing_status: incomingPlot.listing_status,
        verification_status: incomingPlot.verification_status,
        land_details: incomingPlot.landDetails,
        area_unit: incomingPlot.area_unit,
        rate_per_unit: incomingPlot.rate_per_unit,
        discount_percent: incomingPlot.discount_percent,
        contact_name: incomingPlot.contact_name || incomingPlot.contactName,
        contact_number: incomingPlot.contact_number || incomingPlot.contactNumber,
        contact_role: incomingPlot.contact_role,
        land_type: incomingPlot.land_type,
        road_access: incomingPlot.road_access,
        water_sources: incomingPlot.water_sources,
        agriculture_details: incomingPlot.agriculture_details,
        social_media_link: incomingPlot.social_media_link,
        maha_rera_registered: incomingPlot.maha_rera_registered,
        maha_rera_registration_number: incomingPlot.maha_rera_registration_number,
        na_layout: incomingPlot.na_layout,
        sanctioned_under: incomingPlot.sanctioned_under,
        qr_code_number: incomingPlot.qr_code_number,
        source_table: incomingPlot.sourceTable || incomingPlot.source_table || route.params?.sourceTable,
      };
    }
    return null;
  });

  const [mode, setMode] = useState(null);
  const [canManage, setCanManage] = useState(false);
  const [message, setMessage] = useState(incomingPlot ? '' : 'Loading property…');
  const [bookmarked, setBookmarked] = useState(false);
  const [showNetworkModal, setShowNetworkModal] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!incomingPlot) setMessage('Loading property…');
    setShowNetworkModal(false);
    try {
      const result = await getPropertyDetails(route.params.propertyId, route.params?.sourceTable || incomingPlot?.source_table);
      if (result?.property) {
        setRecord(result.property);
        setMode(result.mode);
        setCanManage(result.canManage);
        setMessage('');
      } else if (!incomingPlot) {
        setMessage('Property is not available in this workspace.');
      }
    } catch (error) {
      if (isNetworkError(error)) {
        setShowNetworkModal(true);
        if (!incomingPlot) setMessage('');
      } else if (!incomingPlot) {
        setMessage(error?.message || 'Unable to load property.');
      }
    } finally {
      setRetrying(false);
    }
  }, [incomingPlot, route.params]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void load();
    const unsubscribe = subscribeToPropertyChanges(event => {
      if (event.kind === 'foreground' || event.kind === 'reconnected') { void load(); return; }
      const sourceTable = route.params?.sourceTable || incomingPlot?.source_table || incomingPlot?.sourceTable || 'properties';
      const eventRecord = event.eventType === 'DELETE' ? event.oldRecord : event.record;
      if (event.table !== sourceTable || String(eventRecord?.id) !== String(route.params?.propertyId || incomingPlot?.id)) return;
      if (event.eventType === 'DELETE') {
        setRecord(null);
        setMessage('This property is no longer available.');
      } else {
        setRecord(normalizePropertyRecord(event.record, event.table));
        setMessage('');
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      if (active) void load();
    });
    return () => {
      active = false;
      unsubscribe();
      subscription.unsubscribe();
    };
  }, [load, incomingPlot?.id, incomingPlot?.sourceTable, incomingPlot?.source_table, route.params?.propertyId, route.params?.sourceTable]));

  useEffect(() => {
    const item = record || incomingPlot;
    if (!item) return;
    let active = true;
    void isFavouriteProperty(item).then(value => {
      if (active) setBookmarked(value);
    }).catch(() => {});
    return () => { active = false; };
  }, [record, incomingPlot]);

  const toggleBookmark = async () => {
    const item = record || incomingPlot;
    if (!item) return;
    try {
      const saved = await toggleFavouriteProperty(item);
      setBookmarked(saved);
    } catch (error) {
      Alert.alert('Unable to update saved properties', error.message);
    }
  };

  const title = record?.title || record?.property_title || record?.property_name || 'Property';
  const type = record?.property_type || record?.type || 'Property';
  const location = [record?.address, record?.city, record?.pincode].filter(Boolean).join(', ');
  const facing = Array.isArray(record?.facing) ? record.facing.join(', ') : record?.facing;
  const isAgriculture = record?.source_table === 'agricultural_properties' || record?.property_type === 'agriculturalLand';
  const formatDisplayedPrice = value => isAgriculture ? formatCompactIndianCurrency(value) : formatPriceInLakhsCrores(value);

  const remove = async () => {
    try {
      setDeleting(true);
      await deleteProperty(route.params.propertyId, record?.source_table || route.params?.sourceTable);
      setShowDeleteModal(false);
      Alert.alert('Property deleted', 'The property was deleted successfully.', [
        { text: 'OK', onPress: () => navigation.goBack() }
      ]);
    } catch (error) {
      setShowDeleteModal(false);
      Alert.alert('Unable to delete', error.message);
    } finally {
      setDeleting(false);
    }
  };

  const confirmDelete = () => {
    if (!isProfileSource || !canManage) return;
    setShowDeleteModal(true);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable onPress={() => navigation.goBack()} style={styles.iconButton} accessibilityLabel="Back">
             <MaterialCommunityIcons name='keyboard-backspace' size={32} color={colors.primary} />
          </Pressable>
          {record?.length != null && record?.width != null && <View style={{backgroundColor:'#7CFF3D', padding : 10 , borderRadius:20 }}>
            <AppText variant="title" style={{color:'black', fontWeight:500}}> {record.length} ft X {record.width} ft</AppText>
          </View>}
          <Pressable onPress={toggleBookmark} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={bookmarked ? 'Remove from saved properties' : 'Save property'}>
            <MaterialCommunityIcons name={bookmarked ? 'heart' : 'heart-outline'} size={22} color={colors.primary} />
          </Pressable>
        </View>

        {!!message && <AppText style={styles.message}>{message}</AppText>}

        {record && (
          <>
            <View style={styles.overview}>
              
              <AppText style={styles.price}>{formatDisplayedPrice(record.total_amount)}</AppText>
            </View>
            <Section title="Property specifications">
              <Detail label="Total area" value={record.total_area ? `${record.total_area} ${isAgriculture ? record.area_unit || 'acre' : 'sq.ft.'}` : null} />
              <Detail label="Length" value={record.length} />
              <Detail label="Width" value={record.width} />
              <Detail label={isAgriculture ? `Rate per ${record.area_unit || 'acre'}` : 'Rate per sq.ft.'} value={isAgriculture ? formatDisplayedPrice(record.rate_per_unit) : formatRatePerSqft(record.rate_per_sqft)} />
              {isAgriculture && <Detail label="Discount" value={record.discount_percent == null ? null : `${record.discount_percent}%`} />}
              <Detail label="Facing" value={facing} />
              
              {!isAgriculture && <Detail label="Road details" value={record.road_details} />}
              
            </Section>
            {isAgriculture && (
              <Section title="Agricultural land details">
                <Detail label="Land type" value={record.land_type} />
                <Detail label="Road access" value={record.road_access} />
                {(record.water_sources || []).map((source, index) => <Detail key={`${source.type}-${index}`} label={source.type} value={source.quantity || 0} />)}
                <Detail label="State" value={record.agriculture_details?.state} />
                <Detail label="Town" value={record.agriculture_details?.town} />
                <Detail label="Road options" value={record.agriculture_details?.roadAccess?.join(', ')} />
                <Detail label="Land options" value={record.agriculture_details?.landType?.join(', ')} />
                <Detail label="Water options" value={record.agriculture_details?.waterSource?.join(', ')} />
              </Section>
            )}
            {record.land_details && Object.keys(record.land_details).length > 0 && (
              <Section title="Land rate and water sources">
                <Detail label="Land type" value={record.land_details.land_type} />
                <Detail label="Road access" value={record.land_details.road_type} />
                <Detail label="Land area" value={`${record.land_details.acres || 0} Acre, ${record.land_details.guntha || 0} Guntha`} />
                <Detail label="Rate per acre" value={formatDisplayedPrice(record.land_details.rate_per_acre)} />
                <Detail label="Basic price" value={formatDisplayedPrice(record.land_details.basic_price)} />
                <Detail label="Discount" value={record.land_details.discount == null ? null : `${record.land_details.discount}%`} />
                <Detail label="Final land price" value={formatDisplayedPrice(record.land_details.final_price)} />
                {(record.land_details.water_sources || []).map((source, index) => (
                  <Detail key={`${source.type}-${index}`} label={source.type} value={source.quantity || 0} />
                ))}
              </Section>
            )}
            <Section title="Location details">
              <Detail label="Address" value={record.address} />
              <Detail label="City" value={record.city} />
              <Detail label="Pincode" value={record.pincode} />
            </Section>
            <Section title="Additional information">
              <Detail label="RERA registered" value={record.maha_rera_registered == null ? null : record.maha_rera_registered ? 'Yes' : 'No'} />
              <Detail label="NA Layout" value={record.na_layout} />
              <Detail label="Sanctioned under" value={record.sanctioned_under} />
              <Detail label="MahaRERA registration number" value={record.maha_rera_registration_number} />
              <Detail label="Agent / owner" value={record.contact_name || record.agent_full_name} />
              <Detail label="Contact" value={record.contact_number || record.agent_contact_number} />
              {record.description && <AppText style={styles.description}>{record.description}</AppText>}
              {record.rejection_reason && <Detail label="Rejection reason" value={record.rejection_reason} />}
            </Section>
            {isProfileSource && canManage && (
              <Pressable onPress={confirmDelete} style={styles.delete}>
                <AppText style={{ color: colors.error }}>Delete Property</AppText>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>

      {/* Network Error Modal */}
      <NetworkErrorModal
        visible={showNetworkModal}
        loading={retrying}
        onRetry={() => {
          setRetrying(true);
          void load();
        }}
        onCancel={() => {
          setShowNetworkModal(false);
          navigation.goBack();
        }}
        cancelLabel="Go Back"
      />

      {/* Action / Delete Confirmation Modal */}
      <ActionConfirmModal
        visible={showDeleteModal}
        loading={deleting}
        title="Delete property?"
        message={mode === 'guest'
          ? 'Remove this property from this device?'
          : 'Are you sure you want to delete this property? This action cannot be undone.'}
        confirmLabel="Delete Property"
        cancelLabel="Keep Property"
        onConfirm={remove}
        onCancel={() => setShowDeleteModal(false)}
        danger={true}
      />

    </SafeAreaView>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <AppText variant="title" style={styles.sectionTitle}>{title}</AppText>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Detail({ label, value }) {
  return (
    <View style={styles.detail}>
      <AppText muted>{label}</AppText>
      <AppText style={styles.detailValue}>{valueOr(value)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  topBar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.78)' },
  iconText: { fontSize: 34, lineHeight: 38, color: colors.primary },
  status: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.primary },
  statusText: { color: colors.background, fontWeight: '800', textTransform: 'capitalize' },
  message: { padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.lg },
  overview: { gap: spacing.xs },
  type: { color: colors.primary, fontWeight: '700', textTransform: 'capitalize' },
  price: { marginTop: spacing.sm, color: colors.primary, fontSize: 28, fontWeight: '800' },
  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 19 },
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  detail: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: spacing.sm },
  detailValue: { flex: 1, textAlign: 'right' },
  description: { lineHeight: 22 },
  delete: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center' },
});
