import fetch, { RequestInit } from 'node-fetch';
import { QingpingDeviceSummary, QingpingListDevicesResponse } from './types';

interface AccessTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

interface QingpingApiClientOptions {
  appKey: string;
  appSecret: string;
  authBaseUrl?: string;
  apiBaseUrl?: string;
  logger?: (message: string, ...args: unknown[]) => void;
}

const DEFAULT_AUTH_BASE_URL = 'https://oauth.cleargrass.com';
const DEFAULT_API_BASE_URL = 'https://apis.cleargrass.com';

export class QingpingApiClient {
  private readonly appKey: string;
  private readonly appSecret: string;
  private readonly authBaseUrl: string;
  private readonly apiBaseUrl: string;
  private readonly logger?: (message: string, ...args: unknown[]) => void;
  private token?: string;
  private tokenExpiresAt = 0;

  constructor(options: QingpingApiClientOptions) {
    this.appKey = options.appKey;
    this.appSecret = options.appSecret;
    this.authBaseUrl = options.authBaseUrl ?? DEFAULT_AUTH_BASE_URL;
    this.apiBaseUrl = options.apiBaseUrl ?? DEFAULT_API_BASE_URL;
    this.logger = options.logger;
  }

  async verifyCredentials(): Promise<void> {
    await this.getAccessToken(true);
  }

  async listDevices(limit = 50): Promise<QingpingDeviceSummary[]> {
    const response = await this.request<QingpingListDevicesResponse>('/v1/apis/devices', undefined, {
      limit,
    });

    return response.devices ?? [];
  }

  async getDeviceByMac(mac: string): Promise<QingpingDeviceSummary | undefined> {
    const devices = await this.listDevices();
    return devices.find((device) => device.info?.mac === mac);
  }

  async updateReportInterval(mac: string, intervalSeconds: number): Promise<void> {
    const payload = {
      mac: [mac],
      report_interval: intervalSeconds,
      collect_interval: intervalSeconds,
      timestamp: Date.now(),
    };

    await this.request('/v1/apis/devices/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  private async request<T>(
    path: string,
    options?: RequestInit,
    query?: Record<string, string | number | undefined>,
  ): Promise<T> {
    const token = await this.getAccessToken();
    const url = new URL(path, this.apiBaseUrl);
    url.searchParams.set('timestamp', Date.now().toString());

    if (query) {
      Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      });
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    if (options?.headers) {
      Object.assign(headers, options.headers as Record<string, string>);
    }

    const response = await fetch(url.toString(), {
      method: options?.method ?? 'GET',
      body: options?.body,
      headers,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      this.logger?.('Qingping API error %d: %s', response.status, errorBody);
      throw new Error(`Qingping API request failed with status ${response.status}`);
    }

    const rawBody = await response.text();
    if (!rawBody.trim()) {
      return {} as T;
    }

    try {
      return JSON.parse(rawBody) as T;
    } catch (error) {
      this.logger?.('Failed to parse Qingping API response: %s', rawBody);
      throw new Error('Received invalid JSON from Qingping API.');
    }
  }

  private async getAccessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.token && Date.now() < this.tokenExpiresAt - 30_000) {
      return this.token;
    }

    const url = new URL('/oauth2/token', this.authBaseUrl);
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      scope: 'device_full_access',
    });

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.appKey}:${this.appSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      this.logger?.('Qingping OAuth error %d: %s', response.status, errorBody);
      throw new Error('Unable to authenticate with Qingping. Please verify your App Key and Secret.');
    }

    const payload = (await response.json()) as AccessTokenResponse;

    if (!payload.access_token || !payload.expires_in) {
      throw new Error('Received an invalid token response from Qingping.');
    }

    this.token = payload.access_token;
    this.tokenExpiresAt = Date.now() + payload.expires_in * 1000;

    return this.token;
  }
}
