# High-Volatility Quantitative Trading Strategy

A rule-based quantitative trading model for high-volatility technology stocks and related indices, including the PHLX Semiconductor Index (SOX) and STAR 50. Combines moving averages, candlestick patterns, volume, and ATR to generate quantitative buy and sell signals.

## Usage

The strategy engine is a standalone CommonJS module for Node.js 18 or later. It uses the standard JavaScript runtime and requires no third-party packages.

Provide an array of OHLCV daily bars in chronological order, with each bar formatted as `[date, open, high, low, close, volume]`. The engine needs at least 125 daily bars for full scoring.

```js
const strategy = require('./strategy3.cjs');

// Load an OHLCV array from your own market data file.
const bars = require('./market-data.json');
const result = strategy.analyze(bars);

if (result) {
  console.log({
    buyScore: result.buy.total,
    sellScore: result.sell.total,
    signal: result.trade.action,
    reason: result.trade.reason,
  });
}
```

`analyze(bars)` calculates the daily trading result, and `analyzeIntraday(bars, partial, volumeRatio)` evaluates an intraday snapshot. `partial` uses the same OHLCV format, with a date later than the last completed daily bar.

## 中文说明

面向高波动科技股及相关指数（费城半导体、科创50）的量化交易模型，结合均线、K线、成交量及ATR生成量化买卖信号。策略模块可在 Node.js 后端独立调用，使用外部提供的日线 OHLCV 数据完成评分。
