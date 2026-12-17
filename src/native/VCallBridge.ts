import {
  EmitterSubscription,
  NativeEventEmitter,
  NativeModules,
  Platform,
  requireNativeComponent,
  ViewProps,
} from 'react-native';

export type ConnectionState =
  | 'idle'
  | 'listening'
  | 'connecting'
  | 'connected'
  | 'incoming_call'
  | 'calling'
  | 'in_call'
  | 'reconnecting'
  | 'disconnected'
  | 'failed';

export interface ServerInfo {
  ip: string;
  port: number;
  roomId: string;
}

export interface DiscoveredHost {
  serviceName: string;
  roomId: string;
  ip: string;
  port: number;
}

export interface MediaState {
  isMicMuted: boolean;
  isCameraEnabled: boolean;
  isFrontCamera: boolean;
}

export interface VCallEventMap {
  onConnectionStateChanged: { state: ConnectionState; message: string };
  onHostDiscovered: DiscoveredHost;
  onHostLost: { serviceName: string; roomId: string };
  onPeerJoined: { roomId: string; peerName: string };
  onJoinedRoom: { roomId: string };
  onIncomingCall: { roomId: string; callerName: string };
  onCallAccepted: Record<string, never>;
  onCallRejected: { reason: string };
  onCallEnded: { reason: string };
  onMediaStateChanged: MediaState;
  onIceConnectionStateChanged: { state: string };
  onNetworkStatusChanged: { available: boolean };
  onAudioInterruption: { interrupted: boolean };
  onError: { error: string };
}

export interface VCallVideoViewProps extends ViewProps {
  streamType: 'local' | 'remote';
}

export const VCallVideoView =
  Platform.OS === 'android'
    ? requireNativeComponent<VCallVideoViewProps>('VCallVideoView')
    : (() => null);

interface VCallNativeModule {
  startLocalServer(): Promise<ServerInfo>;
  stopLocalServer(): Promise<boolean>;
  startDiscovery(): Promise<boolean>;
  stopDiscovery(): Promise<boolean>;
  connectToHost(ip: string, port: number, roomId?: string | null): Promise<boolean>;
  reconnect(): Promise<boolean>;
  disconnectFromHost(): Promise<boolean>;
  startVideoCall(): Promise<boolean>;
  acceptCall(): Promise<boolean>;
  rejectCall(): Promise<boolean>;
  switchCamera(): void;
  toggleMicrophone(): Promise<boolean>;
  toggleCamera(): Promise<boolean>;
  endCall(): Promise<boolean>;
  releaseResources(): void;
}

const NativeVCall: VCallNativeModule | undefined = NativeModules.VCallModule;

const emitter =
  Platform.OS === 'android' && NativeVCall
    ? new NativeEventEmitter(NativeModules.VCallModule)
    : null;

function requireModule(): VCallNativeModule {
  if (!NativeVCall) {
    throw new Error('VCallModule is only available on Android');
  }
  return NativeVCall;
}

export const VCallBridge = {
  isAvailable(): boolean {
    return Platform.OS === 'android' && Boolean(NativeVCall);
  },

  startLocalServer(): Promise<ServerInfo> {
    return requireModule().startLocalServer();
  },

  stopLocalServer(): Promise<boolean> {
    return NativeVCall ? NativeVCall.stopLocalServer() : Promise.resolve(false);
  },

  startDiscovery(): Promise<boolean> {
    return NativeVCall ? NativeVCall.startDiscovery() : Promise.resolve(false);
  },

  stopDiscovery(): Promise<boolean> {
    return NativeVCall ? NativeVCall.stopDiscovery() : Promise.resolve(false);
  },

  connectToHost(ip: string, port: number, roomId?: string | null): Promise<boolean> {
    return requireModule().connectToHost(ip, port, roomId ?? null);
  },

  reconnect(): Promise<boolean> {
    return NativeVCall ? NativeVCall.reconnect() : Promise.resolve(false);
  },

  disconnectFromHost(): Promise<boolean> {
    return NativeVCall ? NativeVCall.disconnectFromHost() : Promise.resolve(false);
  },

  startVideoCall(): Promise<boolean> {
    return requireModule().startVideoCall();
  },

  acceptCall(): Promise<boolean> {
    return requireModule().acceptCall();
  },

  rejectCall(): Promise<boolean> {
    return NativeVCall ? NativeVCall.rejectCall() : Promise.resolve(false);
  },

  switchCamera(): void {
    NativeVCall?.switchCamera();
  },

  toggleMicrophone(): Promise<boolean> {
    return NativeVCall ? NativeVCall.toggleMicrophone() : Promise.resolve(false);
  },

  toggleCamera(): Promise<boolean> {
    return NativeVCall ? NativeVCall.toggleCamera() : Promise.resolve(true);
  },

  endCall(): Promise<boolean> {
    return NativeVCall ? NativeVCall.endCall() : Promise.resolve(false);
  },

  releaseResources(): void {
    NativeVCall?.releaseResources();
  },

  addListener<K extends keyof VCallEventMap>(
    eventName: K,
    handler: (payload: VCallEventMap[K]) => void,
  ): Pick<EmitterSubscription, 'remove'> {
    if (!emitter) {
      return { remove: () => {} };
    }
    return emitter.addListener(eventName, handler as (payload: unknown) => void);
  },
};
