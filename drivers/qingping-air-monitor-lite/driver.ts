import Homey from 'homey';
import { QingpingApiClient } from './lib/QingpingApiClient';
import { QingpingDeviceSummary } from './lib/types';

interface PairSessionState {
  appKey?: string;
  appSecret?: string;
  verified?: boolean;
}

module.exports = class QingpingAirMonitorLiteDriver extends Homey.Driver {
  async onInit(): Promise<void> {
    this.log('Qingping Air Monitor Lite driver ready');
  }

  async onPair(session: Homey.Driver.PairSession): Promise<void> {
    const state: PairSessionState = {};

    session.setHandler('login', async (credentials) => {
      const appKey = credentials?.username?.trim();
      const appSecret = credentials?.password?.trim();

      if (!appKey || !appSecret) {
        throw new Error('Please provide both App Key and App Secret.');
      }

      state.appKey = appKey;
      state.appSecret = appSecret;

      const api = this.createApiClient(state);
      await api.verifyCredentials();
      state.verified = true;

      return true;
    });

    session.setHandler('list_devices', async () => {
      if (!state.verified) {
        throw new Error('Please sign in before listing devices.');
      }

      const api = this.createApiClient(state);
      const devices = await api.listDevices();

      if (!devices.length) {
        return [];
      }

      return devices
        .filter((device): device is QingpingDeviceSummary => Boolean(device.info?.mac))
        .map((device) => ({
          name: device.info?.name || device.info?.mac,
          data: {
            id: device.info.mac,
          },
          store: {
            productId: device.info.product?.id ?? null,
          },
          settings: {
            appKey: state.appKey,
            appSecret: state.appSecret,
          },
        }));
    });

    session.setHandler('disconnect', async () => {
      state.appKey = undefined;
      state.appSecret = undefined;
      state.verified = false;
      return true;
    });
  }

  async onRepair(
    session: Homey.Driver.PairSession,
    device: Homey.Device,
  ): Promise<void> {
    const state: PairSessionState = {
      appKey: device.getSettings().appKey,
      appSecret: device.getSettings().appSecret,
      verified: false,
    };

    session.setHandler('login', async (credentials) => {
      const appKey = credentials?.username?.trim();
      const appSecret = credentials?.password?.trim();

      if (!appKey || !appSecret) {
        throw new Error('Please provide both App Key and App Secret.');
      }

      state.appKey = appKey;
      state.appSecret = appSecret;

      const api = this.createApiClient(state);
      await api.verifyCredentials();
      state.verified = true;

      await device.setSettings({
        appKey,
        appSecret,
      });

      return true;
    });

    session.setHandler('disconnect', async () => {
      state.appKey = undefined;
      state.appSecret = undefined;
      state.verified = false;
      return true;
    });
  }

  private createApiClient(state: PairSessionState): QingpingApiClient {
    if (!state.appKey || !state.appSecret) {
      throw new Error('Missing Qingping credentials.');
    }

    return new QingpingApiClient({
      appKey: state.appKey,
      appSecret: state.appSecret,
      logger: (message, ...args) => this.log(message, ...args),
    });
  }
};
