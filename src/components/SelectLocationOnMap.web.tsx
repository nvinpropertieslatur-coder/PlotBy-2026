import { useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, TextInput, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { LeafletMap } from './LeafletMap.web';
import { tileProvider, tileProviderSetupMessage } from '../browse/features/map/tileProvider';

type Coordinate = { latitude: number; longitude: number; address?: string; city?: string; pincode?: string; isConfirmed?: boolean };
type Props = { selectedLocation?: Coordinate | null; onConfirm: (location: Coordinate) => void; buttonStyle?: StyleProp<ViewStyle>; buttonTextStyle?: StyleProp<TextStyle>; showPreview?: boolean };
const defaultCenter = { latitude: 18.4088, longitude: 76.5604 };
export default function SelectLocationOnMap({ selectedLocation, onConfirm, buttonStyle, buttonTextStyle, showPreview = true }: Props) {
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<Coordinate | null>(selectedLocation ?? null);
  const [message, setMessage] = useState('');
  const [searchText, setSearchText] = useState('');
  const [searching, setSearching] = useState(false);
  const [center, setCenter] = useState<Coordinate>(selectedLocation ?? defaultCenter);
  const markers = useMemo(() => draft ? [{ id: 'location', ...draft, label: 'Selected location' }] : [], [draft]);
  const confirm = () => {
    if (!draft) { setMessage('Long-press the map to select a location.'); return; }
    onConfirm({ ...draft, isConfirmed: true }); setVisible(false);
  };
  const searchAddress = async () => {
    const query = searchText.trim();
    if (!query || searching) return;
    setSearching(true);
    setMessage('');
    try {
      const searchQuery = /india/i.test(query) ? query : `${query}, India`;
      const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=${encodeURIComponent(searchQuery)}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Address search failed');
      const results = await response.json();
      const result = results[0];
      if (!result) {
        setMessage('No matching location found. Try adding the town or city.');
        return;
      }
      const point = { latitude: Number(result.lat), longitude: Number(result.lon), address: result.display_name };
      setDraft(point);
      setCenter(point);
      setMessage('');
    } catch {
      setMessage('Could not search this address. Try a nearby town or landmark.');
    } finally {
      setSearching(false);
    }
  };
  const locate = () => navigator.geolocation.getCurrentPosition(position => {
    const point = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    setDraft(point); setCenter(point); setMessage('');
  }, () => setMessage('Current location is unavailable. Select a point manually.'));
  return <>
    <Pressable style={buttonStyle} onPress={() => { setDraft(selectedLocation ?? null); setCenter(selectedLocation ?? defaultCenter); setSearchText(selectedLocation?.address || ''); setMessage(''); setVisible(true); }}><Text style={buttonTextStyle}>{selectedLocation ? 'Change Location' : 'Select location on map'}</Text></Pressable>
    {showPreview && <Text style={{ color: '#A7B0A5' }}>{selectedLocation ? `${selectedLocation.latitude.toFixed(6)}, ${selectedLocation.longitude.toFixed(6)}` : 'Choose a location to see a map preview'}</Text>}
    <Modal visible={visible} transparent onRequestClose={() => setVisible(false)} animationType="slide">
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <View style={{ padding: 16, flexDirection: 'row', gap: 20, alignItems: 'center', backgroundColor: '#121212', borderBottomWidth: 1, borderBottomColor: '#303030' }}><Pressable onPress={() => setVisible(false)}><Text style={{ color: '#7CFF00' }}>Back</Text></Pressable><Text style={{ flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>Select property location</Text><Pressable onPress={locate}><Text style={{ color: '#7CFF00' }}>Use current location</Text></Pressable></View>
        <View style={{ marginHorizontal: 16, marginTop: 12, marginBottom: 10, minHeight: 50, flexDirection: 'row', alignItems: 'center', backgroundColor: '#121212', borderColor: '#303830', borderWidth: 1, borderRadius: 14 }}>
          <TextInput value={searchText} onChangeText={setSearchText} placeholder="Search address, town, or landmark" placeholderTextColor="#888" returnKeyType="search" onSubmitEditing={searchAddress} style={{ flex: 1, minHeight: 48, color: '#fff', paddingHorizontal: 14 }} accessibilityLabel="Search for a land address" />
          <Pressable onPress={searchAddress} disabled={searching} accessibilityRole="button" style={{ width: 44, height: 42, marginRight: 4, borderRadius: 12, backgroundColor: '#7CFF00', alignItems: 'center', justifyContent: 'center' }}>{searching ? <ActivityIndicator color="#000" /> : <Text style={{ color: '#000', fontWeight: '700' }}>Search</Text>}</Pressable>
        </View>
        {!!message && <Text style={{ color: '#FFB84D', marginHorizontal: 18, marginBottom: 8, fontSize: 12 }}>{message}</Text>}
        <View style={{ flex: 1 }}>
          {tileProvider ? <LeafletMap {...center} zoom={15} markers={markers} selectedId="location" tileUrl={tileProvider.urlTemplate} attribution={tileProvider.attribution} onLongPressPick={(latitude, longitude) => { setDraft({ latitude, longitude }); setMessage(''); }} /> : <Text style={{ color: '#FF6666', padding: 20 }}>{tileProviderSetupMessage}</Text>}
        </View>
        <View style={{ padding: 20, gap: 12, backgroundColor: '#121212', borderTopWidth: 1, borderTopColor: '#303030' }}><Text style={{ color: '#B0B0B0' }}>{draft ? `${draft.latitude.toFixed(6)}, ${draft.longitude.toFixed(6)}` : 'Long-press the map to choose a location.'}</Text><Pressable onPress={confirm} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, backgroundColor: '#7CFF00', borderRadius: 14 }}><Text style={{ color: '#000000', fontWeight: '700' }}>Confirm location</Text></Pressable></View>
      </View>
    </Modal>
  </>;
}
