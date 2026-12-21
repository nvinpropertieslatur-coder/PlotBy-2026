import { memo, useCallback, type ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Compass, MapPin, Route } from 'lucide-react-native';
import { AppText } from '@/src/browse/components/ui';
import type { Plot } from '@/src/browse/features/map/types';
import { colors, radius, spacing } from '@/src/browse/theme';
import { formatINR, formatPlotArea, formatRatePerSqft } from '../utils/formatters';
import { formatCompactIndianCurrency } from '@/src/utils/priceFormatter';

export const PropertyListCard = memo(function PropertyListCard({ plot, onPress }: { plot: Plot; onPress: (id: string) => void }) {
  const price = plot.finalAmount ?? plot.areaSqft * plot.ratePerSqft;
  const priceLabel = plot.propertyType === 'agriculturalLand' ? formatCompactIndianCurrency(price) : formatINR(price);
  if (plot.propertyType === 'agriculturalLand') {
    return <View style={styles.card}><View style={styles.row}><AppText style={styles.badge}>{plot.propertyType}</AppText><AppText style={styles.price}>{priceLabel}</AppText></View><AppText variant="title" numberOfLines={1}>{plot.propertyType}</AppText><AppText muted numberOfLines={1}>{plot.locality || plot.address || 'Locality not provided'}</AppText><AppText variant="caption" muted>{formatPlotArea(plot.areaSqft)} · {formatRatePerSqft(plot.ratePerSqft)}</AppText><Pressable accessibilityRole="button" accessibilityLabel="View Plot" onPress={() => onPress(plot.id)} style={styles.viewButton}><AppText style={styles.viewButtonText}>View Plot</AppText></Pressable></View>;
  }
  const dimensions = plot.length != null && plot.width != null ? `${plot.length}ft × ${plot.width}ft` : 'Dimensions unavailable';
  const area = Number.isFinite(plot.areaSqft) && plot.areaSqft > 0 ? `(${Number(plot.areaSqft).toLocaleString('en-IN')} sqft)` : '(Area unavailable)';
  const address = [plot.address, plot.town].filter(Boolean).join(', ') || 'Address unavailable';
  const facing = plot.facing?.length ? plot.facing.join(', ') : 'Not provided';
  const roads = plot.roadWidths?.length ? plot.roadWidths.map(value => /ft\b/i.test(value) ? value : `${value} ft`).join(', ') : 'Not provided';
  return <View style={styles.card}>
    <AppText style={styles.dimensions}>{dimensions} {area}</AppText>
    <View style={styles.addressRow}><MapPin size={14} color={colors.primary} /><AppText style={styles.detailText} numberOfLines={2}>Address: {address}</AppText></View>
    <View style={styles.detailRow}><Compass size={14} color={colors.primary} /><AppText style={styles.detailText}>Facing: {facing}</AppText></View>
    <View style={styles.detailRow}><Route size={14} color={colors.primary} /><AppText style={styles.detailText}>Road Size: {roads}</AppText></View>
    <View style={styles.bottomRow}><Pressable accessibilityRole="button" accessibilityLabel="View Plot" onPress={() => onPress(plot.id)} style={styles.viewButton}><AppText style={styles.viewButtonText}>View Plot</AppText></Pressable><View style={styles.priceBlock}><AppText style={styles.price}>{priceLabel}</AppText><AppText style={styles.rate}>{formatRatePerSqft(plot.ratePerSqft)}</AppText></View></View>
  </View>;
});

export function PropertyList({ plots, onPressPlot, headerHeight, footer }: { plots: readonly Plot[]; onPressPlot: (id: string) => void; headerHeight: number; footer?: ReactElement }) {
  const renderItem = useCallback(({ item }: { item: Plot }) => <PropertyListCard plot={item} onPress={onPressPlot} />, [onPressPlot]);
  return <FlatList data={plots} renderItem={renderItem} keyExtractor={(plot) => plot.id} contentContainerStyle={[styles.list, { paddingTop: headerHeight + spacing.xxl }]} initialNumToRender={6} maxToRenderPerBatch={6} windowSize={5} updateCellsBatchingPeriod={40} removeClippedSubviews ListHeaderComponent={<View style={styles.heading}><AppText variant="title">Available Properties</AppText><AppText muted>{plots.length} on this page</AppText></View>} ListFooterComponent={footer} ListEmptyComponent={<AppText muted>No properties found.</AppText>} />;
}

const styles = StyleSheet.create({ list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl * 3, gap: spacing.md }, heading: { gap: spacing.xs, marginBottom: spacing.sm }, card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.xs }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }, badge: { color: colors.primary, fontSize: 12, fontWeight: '700', flexShrink: 1 }, dimensions: { color: colors.text, fontSize: 14, fontWeight: '700' }, price: { color: colors.primary, fontWeight: '800', fontSize: 15 }, addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, padding: 0, borderRadius: radius.sm, backgroundColor: '#172019' }, detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs }, detailText: { color: colors.text, flex: 1, fontSize: 13, lineHeight: 18 }, bottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 0, marginTop: 2 }, priceBlock: { alignItems: 'flex-end', flexShrink: 1 }, rate: { color: colors.muted, fontSize: 11, marginTop: 1 }, viewButton: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: 999, backgroundColor: colors.primary }, viewButtonText: { color: colors.background, fontWeight: '800', fontSize: 13 } });
