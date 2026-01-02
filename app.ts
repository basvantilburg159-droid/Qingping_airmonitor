'use strict';

import Homey from 'homey';
import { MEASUREMENTS, MEASUREMENT_TYPES, MeasurementType } from './lib/measurements';

type ThresholdArgs = {
  device: Homey.Device;
  threshold: number;
};

type ThresholdState = {
  value?: number;
};

module.exports = class MyApp extends Homey.App {
  private readonly measurementTriggers = new Map<string, Homey.FlowCardTriggerDevice>();
  private readonly measurementConditions = new Map<string, Homey.FlowCardCondition>();

  async onInit(): Promise<void> {
    this.registerMeasurementTriggers();
    this.registerMeasurementConditions();
    this.log('Qingping Air Monitor Lite app initialized');
  }

  public async notifyMeasurementUpdated(measurement: MeasurementType, device: Homey.Device, value: number): Promise<void> {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return;
    }

    const config = MEASUREMENTS[measurement];
    if (!config) {
      return;
    }

    const tokens = { value };
    const state: ThresholdState = { value };

    const triggerPromises = (['above', 'below'] as const).map((direction) => {
      const triggerId = config.triggers[direction];
      const trigger = this.measurementTriggers.get(triggerId);

      if (!trigger) {
        return Promise.resolve();
      }

      return trigger.trigger(device, tokens, state).catch((error: Error) => {
        this.error(`Failed to fire flow trigger ${triggerId}`, error.message);
      });
    });

    await Promise.all(triggerPromises);
  }

  private registerMeasurementTriggers(): void {
    MEASUREMENT_TYPES.forEach((measurement) => {
      const config = MEASUREMENTS[measurement];

      (['above', 'below'] as const).forEach((direction) => {
        const triggerId = config.triggers[direction];
        const trigger = this.homey.flow.getDeviceTriggerCard(triggerId);

        trigger.registerRunListener(async (args: ThresholdArgs, state?: ThresholdState) => {
          const threshold = Number(args.threshold);
          const stateValue = typeof state?.value === 'number' ? state.value : undefined;
          const liveValue = stateValue ?? (args.device.getCapabilityValue(config.capability) as number | undefined);

          if (Number.isNaN(threshold) || typeof liveValue !== 'number') {
            return false;
          }

          return direction === 'above' ? liveValue > threshold : liveValue < threshold;
        });

        this.measurementTriggers.set(triggerId, trigger);
      });
    });
  }

  private registerMeasurementConditions(): void {
    MEASUREMENT_TYPES.forEach((measurement) => {
      const config = MEASUREMENTS[measurement];

      (['above', 'below'] as const).forEach((direction) => {
        const conditionId = config.conditions[direction];
        const condition = this.homey.flow.getConditionCard(conditionId);

        condition.registerRunListener(async (args: ThresholdArgs) => {
          const threshold = Number(args.threshold);
          const liveValue = args.device.getCapabilityValue(config.capability) as number | undefined;

          if (Number.isNaN(threshold) || typeof liveValue !== 'number') {
            return false;
          }

          return direction === 'above' ? liveValue > threshold : liveValue < threshold;
        });

        this.measurementConditions.set(conditionId, condition);
      });
    });
  }
};
