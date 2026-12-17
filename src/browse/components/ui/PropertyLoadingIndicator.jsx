import { ActivityIndicator } from 'react-native';
import { colors } from '../../theme';

export function PropertyLoadingIndicator({ accessibilityLabel = 'Loading properties' }) {
  return <ActivityIndicator accessibilityLabel={accessibilityLabel} size="small" color={colors.primary} />;
}
