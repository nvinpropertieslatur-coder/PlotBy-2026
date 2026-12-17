import { StyleSheet, View } from 'react-native';
import { PropertyLoadingIndicator } from '@/src/browse/components/ui/PropertyLoadingIndicator';

export function MapLoadingState() { return <View accessibilityRole="progressbar" style={styles.container}><PropertyLoadingIndicator accessibilityLabel="Loading property map" /></View>; }

const styles = StyleSheet.create({ container: { alignItems: 'center', justifyContent: 'center' } });
