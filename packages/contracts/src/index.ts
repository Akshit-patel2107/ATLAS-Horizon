export type DataType = "LIVE" | "DELAYED" | "EOD" | "HISTORICAL" | "SIMULATED";
export type Freshness = "FRESH" | "STALE" | "UNKNOWN";
export type Quality = "VERIFIED" | "PARTIAL" | "UNVERIFIED";
export type InstrumentType = "EQ" | "IDX" | "FUT" | "OPT" | "ETF" | "MACRO";
export type ClaimType = "FACT" | "CALCULATION" | "INTERPRETATION" | "ASSUMPTION" | "SCENARIO";

export interface MarketDataPoint<T = unknown> {
  instrumentId: string;
  exchange: string;
  timestamp: string;
  receivedAt: string;
  source: string;
  dataType: DataType;
  freshness: Freshness;
  quality: Quality;
  entitlement: string;
  currency: string;
  timeframe?: string;
  payload: T;
}

export interface Instrument {
  instrumentId: string;
  exchange: string;
  symbol: string;
  tradingSymbol: string;
  name: string;
  instrumentType: InstrumentType;
  sector?: string | null;
  lotSize: number;
  tickSize: number;
  expiry?: string | null;
  strike?: number | null;
  optionType?: "CE" | "PE" | null;
  currency: string;
  status: string;
}

export interface QuotePayload {
  symbol?: string;
  name?: string;
  lastPrice: number;
  open: number;
  high: number;
  low: number;
  previousClose: number;
  change: number;
  changePercent: number;
  volume: number;
  bid?: number | null;
  ask?: number | null;
}

export interface CandlePayload {
  timestamp: string;
  timestampIst: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DataQualityReport {
  instrumentId: string;
  totalRecords: number;
  validRecords: number;
  issues: {
    code: string;
    severity: "INFO" | "WARN" | "ERROR";
    message: string;
    timestamp?: string;
  }[];
  quality: Quality;
}

export interface IndicatorSeries {
  name: string;
  period: string;
  ready: boolean;
  insufficientReason?: string | null;
  latest?: number | Record<string, number | string> | null;
  values: (number | null)[];
  extra?: Record<string, (number | string | null)[]>;
}

export interface SectorMetric {
  instrumentId: string;
  name: string;
  close: number;
  changePercent: number;
  relativeStrength: number;
  rsScore: number;
  dataType: DataType;
  timestamp: string;
}

export interface MoverRow {
  isin: string;
  symbol: string;
  name: string;
  close: number;
  changePercent: number;
  volume: number;
  turnoverCr: number;
  relativeVolume: number;
}

export interface MarketIntelligenceSnapshot {
  asOfUtc: string;
  asOfIst: string;
  istClock?: string;
  sessionStatus?: string;
  source: string;
  dataType: DataType;
  freshness: Freshness;
  indices: MarketDataPoint<QuotePayload>[];
  sectors: SectorMetric[];
  topGainers?: MoverRow[];
  topLosers?: MoverRow[];
  volumeSurges?: MoverRow[];
  breadth: {
    advances: number;
    declines: number;
    unchanged: number;
    adRatio?: number;
    newHighs: number;
    newLows: number;
    universeSize: number;
    methodology: string;
  };
  volatility: {
    indiaVix?: number | null;
    realisedVol20d: number | null;
    methodology: string;
  };
  concentration: {
    top10TurnoverSharePct?: number | null;
    top10WeightEstimatePct?: number;
    methodology: string;
  };
  regime?: {
    classification: string;
    factors: string[];
    disclaimer: string;
  };
  globalContext: {
    instrumentId: string;
    name: string;
    close: number;
    changePercent: number;
    currency: string;
    dataType: DataType;
    note: string;
  }[];
}

export interface OptionStrikeRow {
  strike: number;
  callOi: number;
  callOiChange: number;
  callVolume: number;
  callIv: number;
  callLtp: number;
  callGreeks: { delta: number; gamma: number; theta: number; vega: number; rho: number };
  putOi: number;
  putOiChange: number;
  putVolume: number;
  putIv: number;
  putLtp: number;
  putGreeks: { delta: number; gamma: number; theta: number; vega: number; rho: number };
}

export interface OptionChainSnapshot {
  underlying: string;
  spotPrice: number;
  expiry: string;
  daysToExpiry: number;
  riskFreeRate: number;
  dataType: DataType;
  freshness: Freshness;
  source: string;
  timestampIst: string;
  methodologyNote: string;
  pcrOi: number;
  pcrVolume: number;
  maxPain: number;
  ivPercentile?: number | null;
  ivPercentileNote: string;
  strikes: OptionStrikeRow[];
}

export interface RadarHit {
  instrumentId: string;
  symbol: string;
  name: string;
  sector?: string | null;
  lastPrice: number;
  changePercent: number;
  whyDetected: string;
  supportingEvidence: string[];
  metricValues: Record<string, number | string>;
  dataFreshness: Freshness;
  dataType: DataType;
  potentialRisk: string;
  invalidationCondition: string;
  timeframe: string;
}

export interface BacktestResult {
  strategyName: string;
  instrumentId: string;
  timeframe: string;
  dataSource: string;
  dataType: DataType;
  executionModel: string;
  riskFreeRatePct: number;
  transactionCostBps: number;
  slippageBps: number;
  metrics: {
    totalReturnPct: number;
    cagrPct: number;
    maxDrawdownPct: number;
    winRatePct: number;
    profitFactor: number;
    sharpeRatio: number;
    sortinoRatio: number;
    totalTrades: number;
    avgTradePct: number;
    avgHoldingBars: number;
  };
  equityCurve: { timestamp: string; equity: number; drawdownPct: number }[];
  trades: {
    entryTime: string;
    exitTime: string;
    side: "LONG" | "SHORT";
    entryPrice: number;
    exitPrice: number;
    returnPct: number;
    holdingBars: number;
  }[];
}

export interface AIBlock {
  claimType: ClaimType;
  text: string;
  instrument?: string;
  exchange?: string;
  source?: string;
  marketTimestamp?: string;
  retrievalTimestamp?: string;
  timeframe?: string;
  dataStatus?: string;
  methodology?: string;
}

export interface AIQueryResponse {
  query: string;
  language: "en" | "hi" | "gu" | "hinglish";
  domain: string;
  modelMode?: string;
  costEstimate?: { usd: number; inr: number; inputTokens?: number; outputTokens?: number } | null;
  unmatchedNumbersCheck?: {
    passed: boolean;
    unmatched: string[];
  };
  structuredReport?: {
    facts?: string[];
    interpretation?: string[];
    conflictingEvidence?: string[];
    missingData?: string[];
    risks?: string[];
    sourcesWithDates?: (string | { source?: string; as_of?: string; timestamp?: string })[];
    confidence?: string;
  };
  modelGateway: {
    provider: string;
    model: string;
    llmAvailable: boolean;
    note: string;
  };
  agentsInvoked: string[];
  toolCalls: {
    tool: string;
    args: Record<string, unknown>;
    outputSummary: Record<string, unknown>;
  }[];
  blocks: AIBlock[];
  citations: { title: string; layer: "STATIC_KNOWLEDGE" | "HISTORICAL_DATA" | "CURRENT_MARKET"; source: string }[];
  recommendedCanvasIntent?: {
    view: string;
    instrumentId?: string;
  } | null;
}
