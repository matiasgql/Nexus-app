import { Capacitor, registerPlugin } from '@capacitor/core';

export interface HealthAvailabilityResult {
  available: boolean;
  sdkStatus?: string;
  hasPermissions?: boolean;
  hasBackgroundPermission?: boolean;
}

export interface HealthSyncResult {
  ok: boolean;
  summariesSent?: number;
  workoutsSent?: number;
  syncedAt?: string;
  error?: string;
}

export type AndroidWidgetType = 'today' | 'tasks' | 'habits' | 'health' | 'finance';

export interface WidgetDiagnosticsResult {
  registeredCount: number;
  activeCount: number;
  pinSupported: boolean;
  providerNames?: string[];
  error?: string;
}

export interface HealthSyncPlugin {
  isAvailable(): Promise<HealthAvailabilityResult>;
  requestHealthPermissions(): Promise<{ granted: boolean; hasBackgroundPermission?: boolean }>;
  configureSync(options: {
    serverUrl: string;
    apiKey: string;
    intervalHours?: number;
  }): Promise<{ scheduled: boolean }>;
  syncNow(options?: { daysBack?: number }): Promise<HealthSyncResult>;
  refreshWidgets(): Promise<{ ok: boolean }>;
  pinWidget(options: { type: AndroidWidgetType }): Promise<{ supported: boolean; requested: boolean }>;
  getWidgetDiagnostics(): Promise<WidgetDiagnosticsResult>;
  openBatteryOptimizationSettings(): Promise<{ opened: boolean }>;
}

const HealthSync = registerPlugin<HealthSyncPlugin>('HealthSync');

export function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function getHealthBridgeStatus(): Promise<HealthAvailabilityResult> {
  if (!isAndroidNative()) {
    return { available: false, sdkStatus: 'web' };
  }
  try {
    return await HealthSync.isAvailable();
  } catch (err) {
    return { available: false, sdkStatus: String(err) };
  }
}

export async function requestNativeHealthPermissions() {
  if (!isAndroidNative()) return { granted: false };
  return HealthSync.requestHealthPermissions();
}

export async function configureNativeHealthSync(
  serverUrl: string,
  apiKey: string,
  intervalHours = 2
) {
  if (!isAndroidNative()) return { scheduled: false };
  return HealthSync.configureSync({ serverUrl, apiKey, intervalHours });
}

export async function runNativeHealthSyncNow(daysBack = 7): Promise<HealthSyncResult> {
  if (!isAndroidNative()) {
    return { ok: false, error: 'Solo disponible en la app Android' };
  }
  return HealthSync.syncNow({ daysBack });
}

export async function openAndroidBatterySettings() {
  if (!isAndroidNative()) return { opened: false };
  return HealthSync.openBatteryOptimizationSettings();
}

export async function refreshNativeWidgets(): Promise<{ ok: boolean }> {
  if (!isAndroidNative()) return { ok: false };
  try {
    return await HealthSync.refreshWidgets();
  } catch {
    return { ok: false };
  }
}

export async function pinAndroidWidget(
  type: AndroidWidgetType
): Promise<{ supported: boolean; requested: boolean }> {
  if (!isAndroidNative()) return { supported: false, requested: false };
  try {
    return await HealthSync.pinWidget({ type });
  } catch {
    return { supported: false, requested: false };
  }
}

export async function getAndroidWidgetDiagnostics(): Promise<WidgetDiagnosticsResult | null> {
  if (!isAndroidNative()) return null;
  try {
    return await HealthSync.getWidgetDiagnostics();
  } catch {
    return null;
  }
}
