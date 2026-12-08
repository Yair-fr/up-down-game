// chart.js — wrapper around TradingView Lightweight Charts (Apache-2.0, pinned version).
// Attribution: the library's default TradingView logo is kept (attributionLogo: true),
// and index.html links to tradingview.com, as the library's NOTICE requires.
import {
  createChart,
  CandlestickSeries,
  LineStyle,
} from 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.3.0/dist/lightweight-charts.standalone.production.mjs';
import { toBars } from './charts.js';

const UP = '#26a69a';
const DOWN = '#ef5350';

export function createGameChart(container) {
  const chart = createChart(container, {
    autoSize: true,
    layout: {
      background: { color: '#131722' },
      textColor: '#b2b5be',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      attributionLogo: true,
    },
    grid: {
      vertLines: { color: 'rgba(42, 46, 57, 0.6)' },
      horzLines: { color: 'rgba(42, 46, 57, 0.6)' },
    },
    rightPriceScale: { borderColor: '#2a2e39' },
    timeScale: {
      visible: false,          // synthetic data: no dates on screen
      shiftVisibleRangeOnNewBar: false,   // keep the frame still while candles are revealed
      lockVisibleTimeRangeOnResize: true,
    },
    localization: { timeFormatter: () => '' },
    crosshair: { vertLine: { labelVisible: false } },
    handleScroll: false,
    handleScale: false,
  });

  const series = chart.addSeries(CandlestickSeries, {
    upColor: UP, downColor: DOWN,
    borderUpColor: UP, borderDownColor: DOWN,
    wickUpColor: UP, wickDownColor: DOWN,
    priceLineVisible: false,
  });

  let guessLine = null;
  let meta = null;   // { epoch, day, visible }

  return {
    /** Shows the visible part of a chart and marks the decision price. */
    show(chartData, pool) {
      meta = { epoch: pool.epoch, day: pool.day, visible: chartData.candles.length };
      series.setData(toBars(chartData.candles, pool.epoch, pool.day));
      if (guessLine) series.removePriceLine(guessLine);
      const last = chartData.candles[chartData.candles.length - 1][3];
      guessLine = series.createPriceLine({
        price: last,
        color: '#787b86',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'נקודת הניחוש',
      });
      // Frame = visible candles + empty room on the right where the hidden ones will appear.
      const total = chartData.candles.length + chartData.future.length;
      chart.timeScale().setVisibleLogicalRange({ from: -0.5, to: total - 0.5 });
    },

    /**
     * Reveals hidden candles one by one. Resolves when done.
     * onTick(i, isUpCandle) is called per candle (sound).
     */
    reveal(futureRows, { stepMs = 110, onTick } = {}) {
      const bars = toBars(futureRows, meta.epoch, meta.day, meta.visible);
      return new Promise((resolve) => {
        let i = 0;
        const step = () => {
          if (i >= bars.length) { resolve(); return; }
          const b = bars[i];
          series.update(b);
          onTick?.(i, b.close >= b.open);
          i += 1;
          setTimeout(step, stepMs);
        };
        step();
      });
    },

    destroy() { chart.remove(); },
  };
}
