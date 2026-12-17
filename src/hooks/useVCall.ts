import { useCallback, useEffect, useReducer, useRef } from 'react';
import { Alert, AppState, BackHandler } from 'react-native';
import { DEFAULT_ROOM_FALLBACK, DEFAULT_SIGNALING_PORT } from '@/constants/config';
import {
  ConnectionState,
  DiscoveredHost,
  MediaState,
  ServerInfo,
  VCallBridge,
} from '@/native/VCallBridge';
import {
  checkMediaPermissions,
  MediaPermissionResult,
  openAppSettings,
  requestMediaPermissions,
} from '@/utils/permissions';

export type Mode = 'host' | 'client';

interface VCallState {
  mode: Mode;
  connectionState: ConnectionState;
  statusMessage: string;
  iceState: string;
  networkAvailable: boolean;
  audioInterrupted: boolean;
  serverInfo: ServerInfo | null;
  peerName: string | null;
  incomingCall: { visible: boolean; callerName: string; roomId: string };
  isDiscovering: boolean;
  discoveredHosts: DiscoveredHost[];
  manualIp: string;
  manualPort: string;
  manualRoomId: string;
  joinedRoomId: string;
  mediaState: MediaState;
  permissions: MediaPermissionResult;
}

type VCallAction =
  | { type: 'SET_MODE'; mode: Mode }
  | { type: 'SET_CONNECTION_STATE'; state: ConnectionState; message: string }
  | { type: 'SET_STATUS_MESSAGE'; message: string }
  | { type: 'SET_ICE_STATE'; iceState: string }
  | { type: 'SET_NETWORK_AVAILABLE'; available: boolean }
  | { type: 'SET_AUDIO_INTERRUPTED'; interrupted: boolean }
  | { type: 'SET_SERVER_INFO'; info: ServerInfo | null }
  | { type: 'SET_PEER_NAME'; peerName: string | null }
  | { type: 'SET_INCOMING_CALL'; visible: boolean; callerName?: string; roomId?: string }
  | { type: 'SET_DISCOVERING'; isDiscovering: boolean }
  | { type: 'UPSERT_HOST'; host: DiscoveredHost }
  | { type: 'REMOVE_HOST'; serviceName: string }
  | { type: 'CLEAR_HOSTS' }
  | { type: 'SET_MANUAL_IP'; ip: string }
  | { type: 'SET_MANUAL_PORT'; port: string }
  | { type: 'SET_MANUAL_ROOM_ID'; roomId: string }
  | { type: 'SET_JOINED_ROOM_ID'; roomId: string }
  | { type: 'SET_MEDIA_STATE'; mediaState: MediaState }
  | { type: 'SET_PERMISSIONS'; permissions: MediaPermissionResult }
  | { type: 'CALL_ENDED'; reason: string };

const INITIAL_STATE: VCallState = {
  mode: 'host',
  connectionState: 'idle',
  statusMessage: 'Select Host or Client mode to begin',
  iceState: '',
  networkAvailable: true,
  audioInterrupted: false,
  serverInfo: null,
  peerName: null,
  incomingCall: { visible: false, callerName: '', roomId: '' },
  isDiscovering: false,
  discoveredHosts: [],
  manualIp: '',
  manualPort: DEFAULT_SIGNALING_PORT,
  manualRoomId: '',
  joinedRoomId: '',
  mediaState: { isMicMuted: false, isCameraEnabled: true, isFrontCamera: true },
  permissions: { granted: false, camera: 'denied', microphone: 'denied' },
};

function vcallReducer(state: VCallState, action: VCallAction): VCallState {
  switch (action.type) {
    case 'SET_MODE':
      return {
        ...state,
        mode: action.mode,
        discoveredHosts: [],
        joinedRoomId: '',
        serverInfo: null,
        peerName: null,
      };
    case 'SET_CONNECTION_STATE':
      return {
        ...state,
        connectionState: action.state,
        statusMessage: action.message,
        incomingCall:
          action.state === 'idle' || action.state === 'disconnected'
            ? { ...state.incomingCall, visible: false }
            : state.incomingCall,
      };
    case 'SET_STATUS_MESSAGE':
      return { ...state, statusMessage: action.message };
    case 'SET_ICE_STATE':
      return { ...state, iceState: action.iceState };
    case 'SET_NETWORK_AVAILABLE':
      return { ...state, networkAvailable: action.available };
    case 'SET_AUDIO_INTERRUPTED':
      return { ...state, audioInterrupted: action.interrupted };
    case 'SET_SERVER_INFO':
      return { ...state, serverInfo: action.info, peerName: null };
    case 'SET_PEER_NAME':
      return { ...state, peerName: action.peerName };
    case 'SET_INCOMING_CALL':
      return {
        ...state,
        incomingCall: {
          visible: action.visible,
          callerName: action.callerName ?? state.incomingCall.callerName,
          roomId: action.roomId ?? state.incomingCall.roomId,
        },
      };
    case 'SET_DISCOVERING':
      return { ...state, isDiscovering: action.isDiscovering };
    case 'UPSERT_HOST':
      return {
        ...state,
        discoveredHosts: [
          ...state.discoveredHosts.filter(h => h.serviceName !== action.host.serviceName),
          action.host,
        ],
      };
    case 'REMOVE_HOST':
      return {
        ...state,
        discoveredHosts: state.discoveredHosts.filter(h => h.serviceName !== action.serviceName),
      };
    case 'CLEAR_HOSTS':
      return { ...state, discoveredHosts: [] };
    case 'SET_MANUAL_IP':
      return { ...state, manualIp: action.ip };
    case 'SET_MANUAL_PORT':
      return { ...state, manualPort: action.port };
    case 'SET_MANUAL_ROOM_ID':
      return { ...state, manualRoomId: action.roomId };
    case 'SET_JOINED_ROOM_ID':
      return { ...state, joinedRoomId: action.roomId };
    case 'SET_MEDIA_STATE':
      return { ...state, mediaState: action.mediaState };
    case 'SET_PERMISSIONS':
      return { ...state, permissions: action.permissions };
    case 'CALL_ENDED':
      return {
        ...state,
        incomingCall: { ...state.incomingCall, visible: false },
        iceState: '',
        audioInterrupted: false,
        statusMessage: action.reason,
      };
    default:
      return state;
  }
}

export function useVCall() {
  const [state, dispatch] = useReducer(vcallReducer, INITIAL_STATE);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  const isInCallView =
    state.connectionState === 'calling' ||
    state.connectionState === 'in_call' ||
    (state.connectionState === 'reconnecting' && Boolean(state.iceState));

  const refreshPermissions = useCallback(async () => {
    const status = await checkMediaPermissions();
    dispatch({ type: 'SET_PERMISSIONS', permissions: status });
    return status.granted;
  }, []);

  const ensurePermissions = useCallback(async (): Promise<boolean> => {
    if (await refreshPermissions()) return true;

    const result = await requestMediaPermissions();
    dispatch({ type: 'SET_PERMISSIONS', permissions: result });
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
      VCallBridge.addListener('onConnectionStateChanged', ({ state: connState, message }) => {
        dispatch({ type: 'SET_CONNECTION_STATE', state: connState, message });
      }),
      VCallBridge.addListener('onHostDiscovered', host => {
        dispatch({ type: 'UPSERT_HOST', host });
      }),
      VCallBridge.addListener('onHostLost', ({ serviceName }) => {
        dispatch({ type: 'REMOVE_HOST', serviceName });
      }),
      VCallBridge.addListener('onPeerJoined', ({ peerName }) => {
        dispatch({ type: 'SET_PEER_NAME', peerName });
      }),
      VCallBridge.addListener('onJoinedRoom', ({ roomId }) => {
        dispatch({ type: 'SET_JOINED_ROOM_ID', roomId });
      }),
      VCallBridge.addListener('onIncomingCall', ({ roomId, callerName }) => {
        dispatch({ type: 'SET_INCOMING_CALL', visible: true, callerName, roomId });
      }),
      VCallBridge.addListener('onCallAccepted', () => {
        dispatch({ type: 'SET_STATUS_MESSAGE', message: 'Call accepted, connecting video...' });
      }),
      VCallBridge.addListener('onCallRejected', ({ reason }) => {
        Alert.alert('Call Declined', reason || 'Host declined the call.');
      }),
      VCallBridge.addListener('onCallEnded', ({ reason }) => {
        dispatch({ type: 'CALL_ENDED', reason: reason || 'Call ended' });
      }),
      VCallBridge.addListener('onMediaStateChanged', mediaState => {
        dispatch({ type: 'SET_MEDIA_STATE', mediaState });
      }),
      VCallBridge.addListener('onIceConnectionStateChanged', ({ state: iceState }) => {
        dispatch({ type: 'SET_ICE_STATE', iceState });
      }),
      VCallBridge.addListener('onNetworkStatusChanged', ({ available }) => {
        dispatch({ type: 'SET_NETWORK_AVAILABLE', available });
      }),
      VCallBridge.addListener('onAudioInterruption', ({ interrupted }) => {
        dispatch({ type: 'SET_AUDIO_INTERRUPTED', interrupted });
      }),
      VCallBridge.addListener('onError', ({ error }) => {
        dispatch({ type: 'SET_STATUS_MESSAGE', message: `Error: ${error}` });
      }),
    ];

    return () => {
      appStateSub.remove();
      subs.forEach(sub => sub.remove());
      VCallBridge.releaseResources();
    };
  }, [refreshPermissions]);

  // Confirm before leaving an active call via Android hardware Back button
  useEffect(() => {
    if (!isInCallView) return;

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      Alert.alert('End Video Call?', 'Pressing back will end the current call.', [
        { text: 'Stay in Call', style: 'cancel' },
        { text: 'End Call', style: 'destructive', onPress: () => VCallBridge.endCall() },
      ]);
      return true;
    });

    return () => backSub.remove();
  }, [isInCallView]);

  const switchMode = useCallback(
    async (nextMode: Mode) => {
      if (nextMode === state.mode) return;
      if (state.serverInfo) {
        await VCallBridge.stopLocalServer();
      }
      if (state.isDiscovering) {
        await VCallBridge.stopDiscovery();
        dispatch({ type: 'SET_DISCOVERING', isDiscovering: false });
      }
      await VCallBridge.disconnectFromHost();
      dispatch({ type: 'SET_MODE', mode: nextMode });
    },
    [state.mode, state.serverInfo, state.isDiscovering],
  );

  const startServer = useCallback(async () => {
    if (!(await ensurePermissions())) return;
    try {
      const info = await VCallBridge.startLocalServer();
      dispatch({ type: 'SET_SERVER_INFO', info });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to start local server';
      Alert.alert('Server Error', message);
    }
  }, [ensurePermissions]);

  const stopServer = useCallback(async () => {
    await VCallBridge.stopLocalServer();
    dispatch({ type: 'SET_SERVER_INFO', info: null });
  }, []);

  const acceptCall = useCallback(async () => {
    const ok = await ensurePermissions();
    dispatch({ type: 'SET_INCOMING_CALL', visible: false });
    if (!ok) {
      await VCallBridge.rejectCall();
      return;
    }
    await VCallBridge.acceptCall();
  }, [ensurePermissions]);

  const rejectCall = useCallback(async () => {
    dispatch({ type: 'SET_INCOMING_CALL', visible: false });
    await VCallBridge.rejectCall();
  }, []);

  const toggleDiscovery = useCallback(async () => {
    if (state.isDiscovering) {
      await VCallBridge.stopDiscovery();
      dispatch({ type: 'SET_DISCOVERING', isDiscovering: false });
    } else {
      dispatch({ type: 'CLEAR_HOSTS' });
      await VCallBridge.startDiscovery();
      dispatch({ type: 'SET_DISCOVERING', isDiscovering: true });
    }
  }, [state.isDiscovering]);

  const connectToHost = useCallback(
    async (ip: string, port: number, roomId?: string) => {
      const trimmedIp = ip.trim();
      if (state.isDiscovering) {
        await VCallBridge.stopDiscovery();
        dispatch({ type: 'SET_DISCOVERING', isDiscovering: false });
      }
      dispatch({ type: 'SET_MANUAL_IP', ip: trimmedIp });
      dispatch({ type: 'SET_MANUAL_PORT', port: String(port) });
      if (roomId) dispatch({ type: 'SET_MANUAL_ROOM_ID', roomId });
      await VCallBridge.connectToHost(trimmedIp, port, roomId || null);
    },
    [state.isDiscovering],
  );

  const startCall = useCallback(async () => {
    if (!(await ensurePermissions())) return;
    await VCallBridge.startVideoCall();
  }, [ensurePermissions]);

  const setManualIp = useCallback((ip: string) => dispatch({ type: 'SET_MANUAL_IP', ip }), []);
  const setManualPort = useCallback(
    (port: string) => dispatch({ type: 'SET_MANUAL_PORT', port }),
    [],
  );
  const setManualRoomId = useCallback(
    (roomId: string) => dispatch({ type: 'SET_MANUAL_ROOM_ID', roomId }),
    [],
  );

  const activeRoomId =
    state.serverInfo?.roomId || state.joinedRoomId || state.manualRoomId || DEFAULT_ROOM_FALLBACK;

  return {
    ...state,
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
    setManualIp,
    setManualPort,
    setManualRoomId,
  };
}
