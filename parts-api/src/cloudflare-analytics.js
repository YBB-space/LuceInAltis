const GRAPHQL_ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const CACHE_MS = 5 * 60 * 1000;
const HISTORY_DAYS = 14;
let cached = null;
let cachedAt = 0;

const sum = (groups, field) => groups.reduce((total, group) => total + (Number(group.sum?.[field]) || 0), 0);
const max = (groups, field) => groups.reduce((value, group) => Math.max(value, Number(group.quantiles?.[field]) || 0), 0);

async function queryCloudflare(token, query) {
  try {
    const response = await fetch(GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const body = await response.json().catch(() => null);
    if (!body?.data || body.errors?.length) return null;
    return body.data.viewer?.accounts?.[0] || null;
  } catch {
    return null;
  }
}

// 차트에 쓰는 최근 14일 기록입니다. 쓰지 않은 날은 Cloudflare가 돌려주지 않으므로 0으로 채웁니다.
function dailyHistory(account, now) {
  const days = Array.from({ length: HISTORY_DAYS }, (_, i) => new Date(now.getTime() - (HISTORY_DAYS - 1 - i) * 864e5).toISOString().slice(0, 10));
  const on = (groups, day) => (groups || []).filter((group) => group.dimensions?.date === day);
  return days.map((day) => {
    const d1 = on(account.d1AnalyticsAdaptiveGroups, day);
    return {
      day,
      requests: sum(on(account.workersInvocationsAdaptive, day), "requests"),
      rows_read: sum(d1, "rowsRead"),
      rows_written: sum(d1, "rowsWritten"),
      neurons: sum(on(account.aiInferenceAdaptiveGroups, day), "totalNeurons"),
      storage_bytes: on(account.d1StorageAdaptiveGroups, day).reduce((total, group) => total + (Number(group.max?.databaseSizeBytes) || 0), 0),
    };
  });
}

export async function cloudflareUsage(env) {
  const token = String(env.CF_ANALYTICS_TOKEN || "");
  const accountTag = String(env.CF_ACCOUNT_ID || "");
  if (!token || !accountTag) return { available: false, reason: "analytics_token_missing" };
  if (cached && Date.now() - cachedAt < CACHE_MS) return { available: true, cached: true, ...cached };

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const start = `${day}T00:00:00.000Z`;
  const end = now.toISOString();
  const storageStart = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000).toISOString();
  const shared = `viewer { accounts(filter: { accountTag: "${accountTag}" }) {`;
  const monthStart = `${day.slice(0, 7)}-01`;
  const coreQuery = `query ALTISUsage { ${shared}
    workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: "${start}", datetime_leq: "${end}" }) {
      sum { requests errors subrequests }
      quantiles { cpuTimeP99 }
      dimensions { scriptName }
    }
    d1AnalyticsAdaptiveGroups(limit: 10000, filter: { date_geq: "${day}", date_leq: "${day}" }) {
      sum { rowsRead rowsWritten readQueries writeQueries queryBatchResponseBytes }
      count
      avg { queryBatchTimeMs }
    }
    d1AnalyticsMonthGroups: d1AnalyticsAdaptiveGroups(limit: 10000, filter: { date_geq: "${monthStart}", date_leq: "${day}" }) {
      sum { rowsRead rowsWritten }
    }
    aiInferenceAdaptiveGroups(limit: 200, filter: { date: "${day}" }) {
      count
      sum { totalNeurons }
    }
  } } }`;
  const storageQuery = `query ALTISStorage { ${shared}
    d1StorageAdaptiveGroups(limit: 10000, filter: { datetime_geq: "${storageStart}", datetime_leq: "${end}" }) {
      dimensions { databaseId datetime }
      max { databaseSizeBytes }
    }
  } } }`;
  const historyStart = new Date(now.getTime() - (HISTORY_DAYS - 1) * 864e5).toISOString().slice(0, 10);
  const historyDates = `date_geq: "${historyStart}", date_leq: "${day}"`;
  const historyQuery = `query ALTISHistory { ${shared}
    workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: "${historyStart}T00:00:00.000Z", datetime_leq: "${end}" }) { sum { requests } dimensions { date } }
    d1AnalyticsAdaptiveGroups(limit: 1000, filter: { ${historyDates} }) { sum { rowsRead rowsWritten } dimensions { date } }
    aiInferenceAdaptiveGroups(limit: 1000, filter: { ${historyDates} }) { sum { totalNeurons } dimensions { date } }
    d1StorageAdaptiveGroups(limit: 1000, filter: { ${historyDates} }) { max { databaseSizeBytes } dimensions { date databaseId } }
  } } }`;
  const [account, storageAccount, historyAccount] = await Promise.all([coreQuery, storageQuery, historyQuery].map((query) => queryCloudflare(token, query)));
  if (!account) return { available: false, reason: "analytics_unavailable" };

  const storageByDatabase = new Map();
  for (const group of storageAccount?.d1StorageAdaptiveGroups || []) {
    const databaseId = group.dimensions?.databaseId;
    if (!databaseId) continue;
    const current = storageByDatabase.get(databaseId);
    if (!current || String(group.dimensions?.datetime || "") > current.datetime) {
      storageByDatabase.set(databaseId, {
        datetime: String(group.dimensions?.datetime || ""),
        bytes: Number(group.max?.databaseSizeBytes) || 0,
      });
    }
  }
  const aiGroups = account.aiInferenceAdaptiveGroups || [];
  const values = {
    period: "UTC day",
    fetched_at: now.toISOString(),
    daily: historyAccount ? dailyHistory(historyAccount, now) : null,
    workers: {
      requests: sum(account.workersInvocationsAdaptive || [], "requests"),
      errors: sum(account.workersInvocationsAdaptive || [], "errors"),
      subrequests: sum(account.workersInvocationsAdaptive || [], "subrequests"),
      // cpuTimeP99는 마이크로초 단위입니다.
      cpu_time_p99_ms: max(account.workersInvocationsAdaptive || [], "cpuTimeP99") / 1000,
      scripts_reported: new Set((account.workersInvocationsAdaptive || []).map((group) => group.dimensions?.scriptName).filter(Boolean)).size,
    },
    d1: {
      rows_read: sum(account.d1AnalyticsAdaptiveGroups || [], "rowsRead"),
      rows_written: sum(account.d1AnalyticsAdaptiveGroups || [], "rowsWritten"),
      read_queries: sum(account.d1AnalyticsAdaptiveGroups || [], "readQueries"),
      write_queries: sum(account.d1AnalyticsAdaptiveGroups || [], "writeQueries"),
      response_bytes: sum(account.d1AnalyticsAdaptiveGroups || [], "queryBatchResponseBytes"),
      // 쿼리 시간은 합계로 제공되지 않아 평균에 횟수를 곱합니다.
      query_time_ms: (account.d1AnalyticsAdaptiveGroups || []).reduce((total, group) => total + (Number(group.avg?.queryBatchTimeMs) || 0) * (Number(group.count) || 0), 0),
      month_rows_read: sum(account.d1AnalyticsMonthGroups || [], "rowsRead"),
      month_rows_written: sum(account.d1AnalyticsMonthGroups || [], "rowsWritten"),
      storage_bytes: storageAccount ? [...storageByDatabase.values()].reduce((total, db) => total + db.bytes, 0) : null,
      databases_reported: storageAccount ? storageByDatabase.size : null,
      storage_latest_at: storageAccount ? [...storageByDatabase.values()].reduce((latest, db) => db.datetime > latest ? db.datetime : latest, "") || null : null,
    },
    workers_ai: {
      neurons: sum(aiGroups, "totalNeurons"),
      requests: aiGroups.reduce((total, group) => total + (Number(group.count) || 0), 0),
    },
  };
  cached = values;
  cachedAt = Date.now();
  return { available: true, cached: false, ...values };
}
