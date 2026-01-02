export interface QingpingValue {
  value?: number;
}

export interface QingpingSensorBlock {
  battery?: QingpingValue;
  temperature?: QingpingValue;
  humidity?: QingpingValue;
  co2?: QingpingValue;
  pm10?: QingpingValue;
  pm25?: QingpingValue;
  timestamp?: QingpingValue;
}

export interface QingpingDeviceInfo {
  name?: string;
  mac?: string;
  product?: {
    id?: number;
    name?: string;
    en_name?: string;
  };
  version?: string;
  created_at?: number;
  status?: {
    offline?: boolean;
  };
}

export interface QingpingDeviceSummary {
  info: QingpingDeviceInfo;
  data?: QingpingSensorBlock;
}

export interface QingpingListDevicesResponse {
  total?: number;
  devices: QingpingDeviceSummary[];
}
