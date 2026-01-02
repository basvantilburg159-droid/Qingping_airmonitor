import Homey from 'homey';
import { MeasurementType } from '../../lib/measurements';
import { QingpingApiClient } from './lib/QingpingApiClient';
import { QingpingDeviceSummary } from './lib/types';

const REPORT_INTERVAL_SECONDS = 60;
const BATTERY_ALARM_THRESHOLD = 20;
const STORE_KEY_REPORT_INTERVAL = 'reportIntervalConfigured';

type DeviceSettingValue = string | number | boolean | null | undefined;
type DeviceSettings = Record<string, DeviceSettingValue>;
type QingpingApp = Homey.App & {
  notifyMeasurementUpdated?: (measurement: MeasurementType, device: Homey.Device, value: number) => Promise<void>;
};

module.exports = class QingpingAirMonitorLiteDevice extends Homey.Device {
  private api?: QingpingApiClient;
  private pollHandle?: NodeJS.Timeout;

  async onInit(): Promise<void> {
    this.log('Qingping Air Monitor Lite device initialized');
    await this.initializeApi();
    await this.syncDeviceData();
    this.startPolling();
  }

  async onSettings(event: {
    oldSettings: DeviceSettings;
    newSettings: DeviceSettings;
    changedKeys: string[];
  }): Promise<string | void> {
    const { newSettings, changedKeys } = event;
    const credentialsChanged = changedKeys.includes('appKey') || changedKeys.includes('appSecret');

    if (credentialsChanged) {
      await this.initializeApi(newSettings);
      await this.clearStoredReportInterval();
      await this.syncDeviceData();
    }
  }

  async onDeleted(): Promise<void> {
    this.stopPolling();
  }

  private async initializeApi(settings?: DeviceSettings): Promise<void> {
    const appKey = this.readStringSetting('appKey', settings);
    const appSecret = this.readStringSetting('appSecret', settings);

    if (!appKey || !appSecret) {
      await this.setUnavailable('Missing Qingping credentials.');
      this.api = undefined;
      return;
    }

    this.api = new QingpingApiClient({
      appKey,
      appSecret,
      logger: (message, ...args) => this.log(message, ...args),
    });
  }

  private startPolling(): void {
    this.stopPolling();

    this.pollHandle = this.homey.setInterval(() => {
      this.syncDeviceData().catch((error: Error) => {
        this.error('Polling failed', error.message);
      });
    }, REPORT_INTERVAL_SECONDS * 1000);
  }

  private stopPolling(): void {
    if (this.pollHandle) {
      this.homey.clearInterval(this.pollHandle);
      this.pollHandle = undefined;
    }
  }

  private readSettingValue(key: string, settings?: DeviceSettings): DeviceSettingValue {
    if (settings && Object.prototype.hasOwnProperty.call(settings, key)) {
      return settings[key];
    }

    return this.getSetting(key) as DeviceSettingValue;
  }

  private readStringSetting(key: string, settings?: DeviceSettings): string | undefined {
    const rawValue = this.readSettingValue(key, settings);

    if (typeof rawValue === 'string') {
      const trimmed = rawValue.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }

    return undefined;
  }

  private getDeviceMac(): string {
    const data = this.getData();
    const mac = (data.id ?? data.mac) as string | undefined;

    if (!mac) {
      throw new Error('Device does not have a MAC address in its data object.');
    }

    return mac;
  }

  private async syncDeviceData(): Promise<void> {
    if (!this.api) {
      await this.initializeApi();
    }

    if (!this.api) {
      return;
    }

    try {
      const mac = this.getDeviceMac();
      this.log('Syncing data for device', mac);
      const device = await this.api.getDeviceByMac(mac);

      if (!device) {
        await this.setUnavailable('Device not found in your Qingping account.');
        return;
      }

      const desiredInterval = this.getDesiredReportInterval();
      await this.ensureReportInterval(mac, desiredInterval);

      this.log('Received Qingping payload', {
        mac,
        timestamp: device.data?.timestamp?.value,
        capabilities: {
          temperature: device.data?.temperature?.value,
          humidity: device.data?.humidity?.value,
          co2: device.data?.co2?.value,
          pm10: device.data?.pm10?.value,
          pm25: device.data?.pm25?.value,
          battery: device.data?.battery?.value,
        },
      });

      await this.updateCapabilities(device);
      await this.setAvailable();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.error('Failed to sync Qingping data', message);
      await this.setUnavailable('Unable to reach Qingping cloud service.');
    }
  }

  private getDesiredReportInterval(): number {
    return REPORT_INTERVAL_SECONDS;
  }

  private async ensureReportInterval(mac: string, desiredInterval: number): Promise<void> {
    if (!this.api) {
      return;
    }

    const configuredInterval = this.getStoreValue(STORE_KEY_REPORT_INTERVAL);
    if (typeof configuredInterval === 'number' && configuredInterval === desiredInterval) {
      return;
    }

    try {
      await this.api.updateReportInterval(mac, desiredInterval);
      await this.setStoreValue(STORE_KEY_REPORT_INTERVAL, desiredInterval);
      this.log('Updated Qingping report interval to %ds', desiredInterval);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.error('Failed to update Qingping report interval', message);
    }
  }

  private async clearStoredReportInterval(): Promise<void> {
    try {
      await this.unsetStoreValue(STORE_KEY_REPORT_INTERVAL);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.error('Failed to reset stored report interval', message);
    }
  }

  private async updateCapabilities(device: QingpingDeviceSummary): Promise<void> {
    const { data } = device;
    if (!data) {
      return;
    }

    await this.updateCapabilityValue('measure_temperature', data.temperature?.value, 'temperature');
    await this.updateCapabilityValue('measure_humidity', data.humidity?.value, 'humidity');
    await this.updateCapabilityValue('measure_co2', data.co2?.value, 'co2');
    await this.updateCapabilityValue('measure_pm10', data.pm10?.value, 'pm10');
    await this.updateCapabilityValue('measure_pm25', data.pm25?.value, 'pm25');
    await this.updateCapabilityValue('measure_battery', data.battery?.value, 'battery');
    await this.updateBatteryAlarm(data.battery?.value);
  }

  private async updateCapabilityValue(capability: string, value?: number, measurement?: MeasurementType): Promise<void> {
    if (!this.hasCapability(capability) || typeof value !== 'number') {
      return;
    }

    const currentValue = this.getCapabilityValue(capability);
    if (currentValue === value) {
      return;
    }

    try {
      await this.setCapabilityValue(capability, value);
      if (measurement) {
        await this.emitMeasurementEvent(measurement, value);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.error(`Failed to update ${capability}`, message);
    }
  }

  private async emitMeasurementEvent(measurement: MeasurementType, value: number): Promise<void> {
    const app = this.homey.app as QingpingApp;
    if (!app?.notifyMeasurementUpdated) {
      return;
    }

    try {
      await app.notifyMeasurementUpdated(measurement, this, value);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.error(`Failed to emit measurement event for ${measurement}`, message);
    }
  }

  private async updateBatteryAlarm(batteryPercentage?: number): Promise<void> {
    if (!this.hasCapability('alarm_battery')) {
      return;
    }

    const alarmActive = typeof batteryPercentage === 'number' && batteryPercentage <= BATTERY_ALARM_THRESHOLD;
    const currentValue = this.getCapabilityValue('alarm_battery');

    if (currentValue === alarmActive) {
      return;
    }

    try {
      await this.setCapabilityValue('alarm_battery', alarmActive);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.error('Failed to update alarm_battery', message);
    }
  }
};
