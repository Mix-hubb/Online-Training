// API: admin System status (2026-12-01).
import { get } from '../client';

export type Level = 'ok' | 'warning' | 'down' | 'off';

export interface TrafficWindow {
  requests: number;
  errors5xx: number;
  avgMs: number | null;
}

export interface SystemStatus {
  checkedAt: string;
  overall: Level;
  api: {
    status: Level;
    startedAt: string;
    uptimeSec: number;
    version: string | null;
    versionMessage: string | null;
    environment: string;
    node: string;
    memoryMb: number;
  };
  database: {
    status: Level;
    reachable: boolean;
    latencyMs: number;
    error: string | null;
    migrations: { latest: { name: string; finishedAt: string } | null; pending: string[] | null; failed: string[] } | null;
  };
  traffic: {
    status: Level;
    since: string;
    lastHour: TrafficWindow;
    last24h: TrafficWindow;
    p95Ms: number | null;
    recentErrors: { at: string; method: string; path: string; status: number; ms: number }[];
  };
  services: { key: string; label: string; status: Level; detail: string }[];
  activity: { failedOrders24h: number; awaitingSlip: number; slipsPending: number; videosProcessing: number; videosFailed: number } | null;
}

export const status = () => get<SystemStatus>('/admin/system/status');
