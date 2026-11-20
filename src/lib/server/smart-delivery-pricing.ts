export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}


export function hasUsablePricing(config: Record<string, unknown>, fuelAvailable = false): boolean {
  const base = Number(config.base_fee);
  const costPerKm = Number(config.cost_per_km);
  const costPerMinute = Number(config.cost_per_minute);
  const usesFuelSource = config.use_fuel_observation === true;
  const fuelInputsValid = config.fuel_consumption_l_per_100km !== null && config.fuel_consumption_l_per_100km !== undefined
    && Number(config.fuel_consumption_l_per_100km) > 0
    && Number.isFinite(Number(config.fuel_consumption_l_per_100km))
    && config.maintenance_cost_per_km !== null && config.maintenance_cost_per_km !== undefined
    && config.maintenance_cost_per_km !== "" && Number(config.maintenance_cost_per_km) >= 0
    && Number.isFinite(Number(config.maintenance_cost_per_km));
  const hasBaseFee = config.base_fee !== null && config.base_fee !== undefined && config.base_fee !== ""
    && isFiniteNumber(base) && base >= 0;
  const hasMinuteCost = config.cost_per_minute !== null && config.cost_per_minute !== undefined && config.cost_per_minute !== ""
    && isFiniteNumber(costPerMinute) && costPerMinute >= 0;
  const hasManualKmCost = config.cost_per_km !== null && config.cost_per_km !== undefined && config.cost_per_km !== ""
    && isFiniteNumber(costPerKm) && costPerKm >= 0;
  const kmCostValid = usesFuelSource ? fuelAvailable && fuelInputsValid : hasManualKmCost;
  return hasBaseFee && kmCostValid && hasMinuteCost;
}

export function calculateDeliveryPrice(
  config: Record<string, unknown>,
  distanceMeters: number,
  durationMilliseconds: number,
  subtotal: number,
  currency: string,
  countryMaximum?: number | null,
  fuelObservation?: { value: number; source_name: string; source_url: string | null; observed_at: string; currency: string } | null,
) {
  const usesFuelObservation = config.use_fuel_observation === true;
  if (usesFuelObservation && !fuelObservation) throw new Error("delivery_economic_data_stale");
  if (!hasUsablePricing(config, Boolean(fuelObservation)) || !isFiniteNumber(distanceMeters) || distanceMeters < 0
    || !isFiniteNumber(durationMilliseconds) || durationMilliseconds < 0
    || !isFiniteNumber(subtotal) || subtotal < 0) {
    throw new Error("delivery_pricing_not_configured");
  }
  const distanceKm = distanceMeters / 1000;
  const durationMinutes = durationMilliseconds / 60_000;
  const baseFee = Number(config.base_fee);
  if (usesFuelObservation && (!fuelObservation || fuelObservation.currency.toUpperCase() !== currency.toUpperCase())) {
    throw new Error("delivery_economic_data_stale");
  }
  const fuelConsumption = Number(config.fuel_consumption_l_per_100km ?? 0);
  const maintenanceCostPerKm = Number(config.maintenance_cost_per_km ?? 0);
  const fuelCostPerKm = usesFuelObservation ? Number(fuelObservation!.value) * fuelConsumption / 100 : 0;
  const effectiveCostPerKm = usesFuelObservation ? fuelCostPerKm + maintenanceCostPerKm : Number(config.cost_per_km);
  const distanceCost = distanceKm * effectiveCostPerKm;
  const timeCost = durationMinutes * Number(config.cost_per_minute);
  const operatingCost = distanceCost + timeCost;
  const rawMarginPercent = Number(config.margin_percent ?? 0);
  const rawAccessSurcharge = Number(config.access_surcharge ?? 0);
  const rawMinimum = Number(config.minimum_fee ?? 0);
  const rawConfiguredMaximum = config.maximum_fee == null || config.maximum_fee === "" ? Number.MAX_SAFE_INTEGER : Number(config.maximum_fee);
  if (![rawMarginPercent, rawAccessSurcharge, rawMinimum, rawConfiguredMaximum].every(Number.isFinite)
    || rawMarginPercent < 0 || rawAccessSurcharge < 0 || rawMinimum < 0 || rawConfiguredMaximum < 0
    || (countryMaximum != null && (!Number.isFinite(countryMaximum) || countryMaximum < 0))) {
    throw new Error("delivery_pricing_limits_invalid");
  }
  const marginPercent = Math.min(100, rawMarginPercent);
  const margin = (baseFee + operatingCost) * marginPercent / 100;
  const accessSurcharge = rawAccessSurcharge;
  const rawFee = baseFee + operatingCost + margin + accessSurcharge;
  const minimum = rawMinimum;
  const maximum = Math.min(rawConfiguredMaximum, countryMaximum == null ? Number.MAX_SAFE_INTEGER : countryMaximum);
  if (minimum > maximum) throw new Error("delivery_pricing_limits_invalid");
  const code = currency.toUpperCase();
  const decimals = ["XOF", "XAF", "JPY", "KRW"].includes(code) ? 0 : 2;
  const factor = 10 ** decimals;
  const rawFreeThreshold = Number(config.free_delivery_min_order ?? 0);
  if (!Number.isFinite(rawFreeThreshold) || rawFreeThreshold < 0) throw new Error("delivery_pricing_limits_invalid");
  const freeThreshold = rawFreeThreshold;
  const freeDelivery = freeThreshold > 0 && subtotal >= freeThreshold;
  const finalFee = freeDelivery ? 0 : Math.max(minimum, Math.min(maximum, Math.round(rawFee * factor) / factor));
  return {
    fee: finalFee,
    baseTransportCost: distanceCost,
    operatingCost,
    accessSurcharge,
    margin,
    breakdown: {
      base_fee: baseFee,
      distance_km: Number(distanceKm.toFixed(2)),
      route_distance_cost: Number(distanceCost.toFixed(decimals)),
      cost_per_km_used: Number(effectiveCostPerKm.toFixed(decimals)),
      fuel_price_per_liter: usesFuelObservation ? Number(Number(fuelObservation!.value).toFixed(decimals)) : null,
      fuel_consumption_l_per_100km: usesFuelObservation ? fuelConsumption : null,
      fuel_cost_per_km: usesFuelObservation ? Number(fuelCostPerKm.toFixed(decimals)) : null,
      maintenance_cost_per_km: usesFuelObservation ? Number(maintenanceCostPerKm.toFixed(decimals)) : null,
      fuel_source_name: usesFuelObservation ? fuelObservation!.source_name : null,
      fuel_source_url: usesFuelObservation ? fuelObservation!.source_url : null,
      fuel_observed_at: usesFuelObservation ? fuelObservation!.observed_at : null,
      duration_minutes: Number(durationMinutes.toFixed(1)),
      time_cost: Number(timeCost.toFixed(decimals)),
      operating_cost: Number(operatingCost.toFixed(decimals)),
      margin_percent: marginPercent,
      margin_amount: Number(margin.toFixed(decimals)),
      access_surcharge: accessSurcharge,
      uncapped_total: Number(rawFee.toFixed(decimals)),
      minimum_fee: minimum,
      maximum_fee: maximum === Number.MAX_SAFE_INTEGER ? null : maximum,
      free_delivery_threshold: freeThreshold || null,
      free_delivery_applied: freeDelivery,
      final_fee: finalFee,
    },
  };
}

