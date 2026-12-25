'use client';

import { useCallback, useEffect, useState } from 'react';

export type ChartLook = 'line' | 'candles';
export const CHART_LOOK_KEY = 'lyra.stockChart.v1';

/**
 * Line or candles, remembered on this device for every stock. It is the line on the server, on the first paint and
 * for a new reader; a saved choice of candles is read straight after.
 */
export function useChartLook(): [ChartLook, (next: ChartLook) => void] {
  const [look, setLook] = useState<ChartLook>('line');
  useEffect(() => {
    try {
      if (window.localStorage.getItem(CHART_LOOK_KEY) === 'candles') setLook('candles');
    } catch {
      // Storage can be blocked: the choice then lasts for this visit only.
    }
  }, []);
  const choose = useCallback((next: ChartLook) => {
    setLook(next);
    try {
      if (next === 'candles') window.localStorage.setItem(CHART_LOOK_KEY, 'candles');
      else window.localStorage.removeItem(CHART_LOOK_KEY);
    } catch {
      // Not remembered, still applied.
    }
  }, []);
  return [look, choose];
}
