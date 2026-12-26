export type ExtensionLang = "en" | "id";

export interface ShipBrickConfig {
  language: ExtensionLang;
  apiUrl: string;
  webUrl: string;
  apiToken: string;
  adbPath: string;
  connectionMode: "direct" | "tunnel";
  localTunnelPort: number;
  autoConnectAdb: boolean;
  autoHeartbeat: boolean;
}

export interface HealthResponse {
  status: string;
  service: string;
  engine: string;
  timestamp: string;
}

export interface EmulatorLogEntry {
  ts: string;
  level: "info" | "cmd" | "success" | "warn" | "error";
  message: string;
}

export interface EmulatorStatus {
  hostPlatform: string;
  hostArch: string;
  hostTotalRamGb: number;
  hostFreeDiskGb: number;
  limaInstalled: boolean;
  limaPath: string | null;
  vmName: string;
  vmStatus:
    | "not_created"
    | "stopped"
    | "running"
    | "starting"
    | "stopping"
    | "error";
  androidRunning: boolean;
  scrcpyRunning: boolean;
  adbConnected: boolean;
  adbHostPort?: number;
  adbEndpoint?: string;
  hostAdbReachable?: boolean;
  adbTunnelUrl?: string;
  flutterConnectCommand?: string;
  streamUrl: string;
  operationInProgress: string | null;
  lastError: string | null;
  safeguards: {
    ephemeralMode: boolean;
    diskCapGb: number;
    vmDiskActualMb: number;
    ramCapGb: number;
    dockerLogRotation: string;
    autoSleepMinutes: number;
    idleRemainingSec: number | null;
    singleAndroidImage: string;
  };
  logs: EmulatorLogEntry[];
}

export interface DeviceLabSnapshot {
  language: ExtensionLang;
  serverOnline: boolean;
  serverError: string | null;
  health: HealthResponse | null;
  emulator: EmulatorStatus | null;
  adbCliConnected: boolean;
  adbEndpoint: string;
  tunnelActive: boolean;
  checkedAt: string;
}

export type WebviewCommandMessage =
  | { type: "refresh" }
  | { type: "openPanel" }
  | { type: "startEmulator" }
  | { type: "stopEmulator" }
  | { type: "resetEmulator" }
  | { type: "connectAdb" }
  | { type: "disconnectAdb" }
  | { type: "runFlutter" }
  | { type: "installApk" }
  | { type: "openDashboard" }
  | { type: "toggleLanguage" }
  | { type: "copyCommand"; command: string };
