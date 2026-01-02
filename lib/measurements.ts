export type MeasurementType = 'temperature' | 'humidity' | 'co2' | 'pm25' | 'pm10' | 'battery';

export interface MeasurementDescriptor {
  capability: string;
  triggers: {
    above: string;
    below: string;
  };
  conditions: {
    above: string;
    below: string;
  };
}

export const MEASUREMENTS: Record<MeasurementType, MeasurementDescriptor> = {
  temperature: {
    capability: 'measure_temperature',
    triggers: {
      above: 'temperature_above_threshold',
      below: 'temperature_below_threshold',
    },
    conditions: {
      above: 'temperature_is_above',
      below: 'temperature_is_below',
    },
  },
  humidity: {
    capability: 'measure_humidity',
    triggers: {
      above: 'humidity_above_threshold',
      below: 'humidity_below_threshold',
    },
    conditions: {
      above: 'humidity_is_above',
      below: 'humidity_is_below',
    },
  },
  co2: {
    capability: 'measure_co2',
    triggers: {
      above: 'co2_above_threshold',
      below: 'co2_below_threshold',
    },
    conditions: {
      above: 'co2_is_above',
      below: 'co2_is_below',
    },
  },
  pm25: {
    capability: 'measure_pm25',
    triggers: {
      above: 'pm25_above_threshold',
      below: 'pm25_below_threshold',
    },
    conditions: {
      above: 'pm25_is_above',
      below: 'pm25_is_below',
    },
  },
  pm10: {
    capability: 'measure_pm10',
    triggers: {
      above: 'pm10_above_threshold',
      below: 'pm10_below_threshold',
    },
    conditions: {
      above: 'pm10_is_above',
      below: 'pm10_is_below',
    },
  },
  battery: {
    capability: 'measure_battery',
    triggers: {
      above: 'battery_above_threshold',
      below: 'battery_below_threshold',
    },
    conditions: {
      above: 'battery_is_above',
      below: 'battery_is_below',
    },
  },
};

export const MEASUREMENT_TYPES = Object.keys(MEASUREMENTS) as MeasurementType[];
