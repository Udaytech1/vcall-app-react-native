export const DEFAULT_SIGNALING_PORT = '8765';
export const MIN_PORT = 1;
export const MAX_PORT = 65535;
export const DEFAULT_ROOM_FALLBACK = 'LOCAL';

export const IPV4_REGEX =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export function validateHostIp(ip: string): string | null {
  const trimmed = ip.trim();
  if (!trimmed) return 'Host IP is required';
  if (!IPV4_REGEX.test(trimmed)) return 'Enter a valid IPv4 address (e.g. 192.168.1.10)';
  return null;
}

export function validatePort(portStr: string): string | null {
  const trimmed = portStr.trim();
  if (!trimmed) return 'Port is required';
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    return `Port must be between ${MIN_PORT} and ${MAX_PORT}`;
  }
  return null;
}
