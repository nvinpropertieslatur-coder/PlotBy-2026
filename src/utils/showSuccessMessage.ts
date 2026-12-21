import { Alert } from '../components/modals/themedAlert';

/** React Native's Alert buttons have no browser implementation. */
export function showSuccessMessage(title: string, message: string, onContinue: () => void) {
  Alert.alert(title, message, [{ text: 'OK', onPress: onContinue }]);
}
