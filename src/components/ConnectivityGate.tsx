import { useEffect, useState, type ReactNode } from 'react';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import NetworkErrorModal from './modals/NetworkErrorModal';

function isOnline(state: NetInfoState) {
  return state.isConnected === true && state.isInternetReachable !== false;
}

export default function ConnectivityGate({ children }: { children: ReactNode }) {
  const [offline, setOffline] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let active = true;
    NetInfo.fetch().then(state => { if (active) setOffline(!isOnline(state)); }).catch(() => { if (active) setOffline(true); });
    const unsubscribe = NetInfo.addEventListener(state => {
      if (active) setOffline(!isOnline(state));
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const state = await NetInfo.fetch();
      setOffline(!isOnline(state));
    } finally {
      setRetrying(false);
    }
  };

  return <>
    {children}
    <NetworkErrorModal
      visible={offline}
      onRetry={() => void retry()}
      onCancel={undefined}
      loading={retrying}
      title="No Internet Connection"
      message="Please check your internet connection and try again."
      retryLabel="Retry"
      iconName="wifi-outline"
    />
  </>;
}
