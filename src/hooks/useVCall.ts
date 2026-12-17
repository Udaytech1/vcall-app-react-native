import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import {
  ConnectionState,
  DiscoveredHost,
  MediaState,
  ServerInfo,
  VCallBridge,
} from '../native/VCallBridge';
import {
  checkMediaPermissions,
  MediaPermissionResult,
  openAppSettings,
  requestMediaPermissions,
} from '../utils/permissions';

export type Mode = 'host' | 'client';

export function useVCall() {
  const [mode, setMode] = useState<Mode>('host');
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [statusMessage, setStatusMessage] = useState('Select Host or Client mode to begin');
  const [iceState, setIceState] = useState('');
  const [networkAvailable, setNetworkAvailable] = useState(true);
  const [audioInterrupted, setAudioInterrupted] = useState(false);

  // Host state
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [peerName, setPeerName] = useState<string | null>(null);
  const [incomingCall, setIncomingCall] = useState({
    visible: false,
    callerName: '',
    roomId: '',
  });

  // Client state
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveredHosts, setDiscoveredHosts] = useState<DiscoveredHost[]>([]);
  const [manualIp, setManualIp] = useState('');
  const [manualPort, setManualPort] = useState('8765');
  const [manualRoomId, setManualRoomId] = useState('');
  const [joinedRoomId, setJoinedRoomId] = useState('');

  // Media & permissions
  const [mediaState, setMediaState] = useState<MediaState>({
    isMicMuted: false,
    isCameraEnabled: true,
    isFrontCamera: true,
  });
  const [permissions, setPermissions] = useState<MediaPermissionResult>({
    granted: false,
    camera: 'denied',
    microphone: 'denied',
  });

  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  const refreshPermissions = useCallback(async () => {
    const status = await checkMediaPermissions();
    setPermissions(status);
    return status.granted;
  }, []);

  const ensurePermissions = useCallback(async (): Promise<boolean> => {
    if (await refreshPermissions()) return true;

    const result = await requestMediaPermissions();
    setPermissions(result);
    if (!result.granted) {
      const blocked = result.camera === 'blocked' || result.microphone === 'blocked';
      Alert.alert(
        'Camera & Microphone Required',
        blocked
          ? 'Permissions were permanently denied. Please enable Camera and Microphone in App Settings.'
          : 'Camera and Microphone permissions are required for video calls.',
        blocked
          ? [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => openAppSettings() },
            ]
          : [{ text: 'OK' }],
      );
      return false;
    }
    return true;
  }, [refreshPermissions]);

  useEffect(() => {
    refreshPermissions();

    const appStateSub = AppState.addEventListener('change', nextState => {
      if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
        refreshPermissions();
      }
      appStateRef.current = nextState;
    });

    const subs = [
      VCallBridge.addListener('onConnectionStateChanged', ({ state, message }) => {
        setConnectionState(state);
        setStatusMessage(message);
        if (state === 'idle' || state === 'disconnected') {
          setIncomingCall(prev => ({ ...prev, visible: false }));
        }
      }),
      VCallBridge.addListener('onHostDiscovered', host => {
        setDiscoveredHosts(prev => [
          ...prev.filter(item => item.serviceName !== host.serviceName),
          host,
        ]);
      }),
      VCallBridge.addListener('onHostLost', ({ serviceName }) => {
        setDiscoveredHosts(prev => prev.filter(item => item.serviceName !== serviceName));
      }),
      VCallBridge.addListener('onPeerJoined', ({ peerName: name }) => setPeerName(name)),
      VCallBridge.addListener('onJoinedRoom', ({ roomId }) => setJoinedRoomId(roomId)),
      VCallBridge.addListener('onIncomingCall', ({ roomId, callerName }) => {
        setIncomingCall({ visible: true, callerName, roomId });
      }),
      VCallBridge.addListener('onCallAccepted', () => {
        setStatusMessage('Call accepted, connecting video...');
      }),
      VCallBridge.addListener('onCallRejected', ({ reason }) => {
        Alert.alert('Call Declined', reason || 'Host declined the call.');
      }),
      VCallBridge.addListener('onCallEnded', ({ reason }) => {
        setIncomingCall(prev => ({ ...prev, visible: false }));
        setIceState('');
        setAudioInterrupted(false);
        setStatusMessage(reason || 'Call ended');
      }),
      VCallBridge.addListener('onMediaStateChanged', setMediaState),
      VCallBridge.addListener('onIceConnectionStateChanged', ({ state }) => setIceState(state)),
      VCallBridge.addListener('onNetworkStatusChanged', ({ available }) =>
        setNetworkAvailable(available),
      ),
      VCallBridge.addListener('onAudioInterruption', ({ interrupted }) =>
        setAudioInterrupted(interrupted),
      ),
      VCallBridge.addListener('onError', ({ error }) => setStatusMessage(`Error: ${error}`)),
    ];

    return () => {
      appStateSub.remove();
      subs.forEach(sub => sub.remove());
      VCallBridge.releaseResources();
    };
  }, [refreshPermissions]);

  const switchMode = useCallback(
    async (nextMode: Mode) => {
      if (nextMode === mode) return;
      if (serverInfo) {
        await VCallBridge.stopLocalServer();
        setServerInfo(null);
        setPeerName(null);
      }
      if (isDiscovering) {
        await VCallBridge.stopDiscovery();
        setIsDiscovering(false);
      }
      await VCallBridge.disconnectFromHost();
      setDiscoveredHosts([]);
      setJoinedRoomId('');
      setMode(nextMode);
    },
    [mode, serverInfo, isDiscovering],
  );

  const startServer = useCallback(async () => {
    if (!(await ensurePermissions())) return;
    try {
      const info = await VCallBridge.startLocalServer();
      setServerInfo(info);
      setPeerName(null);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to start local server';
      Alert.alert('Server Error', message);
    }
  }, [ensurePermissions]);

  const stopServer = useCallback(async () => {
    await VCallBridge.stopLocalServer();
    setServerInfo(null);
    setPeerName(null);
  }, []);

  const acceptCall = useCallback(async () => {
    const ok = await ensurePermissions();
    setIncomingCall(prev => ({ ...prev, visible: false }));
    if (!ok) {
      await VCallBridge.rejectCall();
      return;
    }
    await VCallBridge.acceptCall();
  }, [ensurePermissions]);

  const rejectCall = useCallback(async () => {
    setIncomingCall(prev => ({ ...prev, visible: false }));
    await VCallBridge.rejectCall();
  }, []);

  const toggleDiscovery = useCallback(async () => {
    if (isDiscovering) {
      await VCallBridge.stopDiscovery();
      setIsDiscovering(false);
    } else {
      setDiscoveredHosts([]);
      await VCallBridge.startDiscovery();
      setIsDiscovering(true);
    }
  }, [isDiscovering]);

  const connectToHost = useCallback(
    async (ip: string, port: number, roomId?: string) => {
      const trimmedIp = ip.trim();
      if (!trimmedIp || !Number.isFinite(port) || port <= 0 || port > 65535) {
        Alert.alert('Invalid Host', 'Please enter a valid Host IP and Port (1–65535).');
        return;
      }
      if (isDiscovering) {
        await VCallBridge.stopDiscovery();
        setIsDiscovering(false);
      }
      setManualIp(trimmedIp);
      setManualPort(String(port));
      if (roomId) setManualRoomId(roomId);
      await VCallBridge.connectToHost(trimmedIp, port, roomId || null);
    },
    [isDiscovering],
  );

  const startCall = useCallback(async () => {
    if (!(await ensurePermissions())) return;
    await VCallBridge.startVideoCall();
  }, [ensurePermissions]);

  const activeRoomId = serverInfo?.roomId || joinedRoomId || manualRoomId || 'LOCAL';
  const isInCallView =
    connectionState === 'calling' ||
    connectionState === 'in_call' ||
    (connectionState === 'reconnecting' && Boolean(iceState));

  return {
    mode,
    connectionState,
    statusMessage,
    iceState,
    networkAvailable,
    audioInterrupted,
    serverInfo,
    peerName,
    incomingCall,
    isDiscovering,
    discoveredHosts,
    manualIp,
    setManualIp,
    manualPort,
    setManualPort,
    manualRoomId,
    setManualRoomId,
    mediaState,
    permissions,
    activeRoomId,
    isInCallView,
    ensurePermissions,
    switchMode,
    startServer,
    stopServer,
    acceptCall,
    rejectCall,
    toggleDiscovery,
    connectToHost,
    startCall,
  };
}
