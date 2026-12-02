<script setup lang="ts">
// Admin System status (2026-12-01): is the API running, can it reach the database, how fast does it answer,
// which services are set up, and what failed recently. Refreshes every 30 s while the tab is visible.
// The interval is created synchronously in onMounted and cleared on unmount; polling stops on 401/403.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import * as api from '@/api/admin/system';
import { ApiError, errorMessage } from '@/api/client';
import { dateTime } from '@/utils/format';

const REFRESH_MS = 30_000;
const s = ref<api.SystemStatus | null>(null);
const err = ref('');
const busy = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;

async function load() {
  if (busy.value) return;
  busy.value = true;
  try {
    s.value = await api.status();
    err.value = '';
  } catch (e) {
    err.value = errorMessage(e);
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) stop();
  } finally {
    busy.value = false;
  }
}
function stop() {
  if (timer) clearInterval(timer);
  timer = undefined;
}
onMounted(() => {
  timer = setInterval(() => {
    if (!document.hidden) void load();
  }, REFRESH_MS);
  void load();
});
onBeforeUnmount(stop);

const LABEL: Record<api.Level, string> = { ok: 'Running', warning: 'Needs attention', down: 'Failed', off: 'Not set up' };
const PILL: Record<api.Level, string> = { ok: 'success', warning: 'warning', down: 'danger', off: 'neutral' };
const ICON: Record<api.Level, string> = { ok: 'mdi-check-circle', warning: 'mdi-alert', down: 'mdi-close-circle', off: 'mdi-minus-circle' };

const banner = computed(() => {
  const o = s.value?.overall;
  if (o === 'down') return { cls: 'danger', icon: ICON.down, text: 'Something has failed. See the red items below.' };
  if (o === 'warning') return { cls: 'warning', icon: ICON.warning, text: 'Everything is up, but some items need attention.' };
  return { cls: 'success', icon: ICON.ok, text: 'All systems are running.' };
});

function uptime(sec: number) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}
const ms = (v: number | null) => (v === null ? '—' : `${v} ms`);
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB');
</script>

<template>
  <div class="admin-page">
    <AdminPageHeader title="System status" subtitle="Server, database and services. Refreshes every 30 seconds.">
      <span v-if="s" class="text-caption text-muted">Updated {{ time(s.checkedAt) }}</span>
      <v-btn variant="outlined" prepend-icon="mdi-refresh" :loading="busy" @click="load">Refresh</v-btn>
    </AdminPageHeader>

    <div v-if="err" class="callout danger mb-4" role="alert">
      <v-icon icon="mdi-close-circle" color="error" aria-hidden="true" />
      <span>Could not load the status: {{ err }}. The API may be down; the last result is shown below.</span>
    </div>

    <v-skeleton-loader v-if="!s && !err" type="card@3" color="surface" />

    <div v-if="s" class="d-flex flex-column ga-6">
      <div class="callout" :class="banner.cls" role="status">
        <v-icon :icon="banner.icon" aria-hidden="true" />
        <span class="font-weight-medium">{{ banner.text }}</span>
      </div>

      <div class="tiles">
        <div class="stat panel">
          <span class="stat-label">API</span>
          <span class="pill" :class="PILL[s.api.status]"><v-icon :icon="ICON[s.api.status]" size="14" aria-hidden="true" />{{ LABEL[s.api.status] }}</span>
          <span class="stat-note">Up {{ uptime(s.api.uptimeSec) }} · since {{ dateTime(s.api.startedAt) }}</span>
          <span class="stat-note">
            Version <code>{{ s.api.version ?? 'local' }}</code> · {{ s.api.environment }} · {{ s.api.memoryMb }} MB
          </span>
        </div>
        <div class="stat panel">
          <span class="stat-label">Database</span>
          <span class="pill" :class="PILL[s.database.status]">
            <v-icon :icon="ICON[s.database.status]" size="14" aria-hidden="true" />{{ s.database.reachable ? (s.database.status === 'ok' ? 'Connected' : 'Connected, check migrations') : 'Failed' }}
          </span>
          <span class="stat-note">Answered in {{ ms(s.database.latencyMs) }}</span>
          <span v-if="s.database.error" class="stat-note text-error">Error {{ s.database.error }}</span>
        </div>
        <div class="stat panel">
          <span class="stat-label">Response time · last hour</span>
          <span class="stat-value">{{ ms(s.traffic.lastHour.avgMs) }}</span>
          <span class="stat-note">Average of {{ s.traffic.lastHour.requests }} requests · p95 {{ ms(s.traffic.p95Ms) }}</span>
        </div>
        <div class="stat panel">
          <span class="stat-label">Server errors (5xx)</span>
          <span class="stat-value" :class="{ 'text-error': s.traffic.lastHour.errors5xx }">{{ s.traffic.lastHour.errors5xx }}</span>
          <span class="stat-note">Last hour · {{ s.traffic.last24h.errors5xx }} in 24 h ({{ s.traffic.last24h.requests }} requests)</span>
        </div>
      </div>

      <section class="panel" aria-labelledby="svc-h">
        <div class="panel-head"><h2 id="svc-h" class="h2">Services</h2></div>
        <ul class="rows">
          <li v-for="x in s.services" :key="x.key">
            <span style="min-width: 0">
              <span class="d-block font-weight-medium">{{ x.label }}</span>
              <span class="d-block text-caption text-muted mt-1">{{ x.detail }}</span>
            </span>
            <span class="pill" :class="PILL[x.status]"><v-icon :icon="ICON[x.status]" size="14" aria-hidden="true" />{{ LABEL[x.status] }}</span>
          </li>
        </ul>
      </section>

      <section v-if="s.activity" class="panel pa-5 d-flex flex-column ga-4" aria-labelledby="act-h">
        <h2 id="act-h" class="h2">Payments and videos</h2>
        <div class="attn">
          <router-link to="/admin/revenue" class="callout" :class="{ danger: s.activity.failedOrders24h }">
            <span class="flex-grow-1">Failed payments (24 h)</span><strong>{{ s.activity.failedOrders24h }}</strong>
          </router-link>
          <router-link to="/admin/payments/review" class="callout" :class="{ warning: s.activity.slipsPending }">
            <span class="flex-grow-1">Payment slips to review</span><strong>{{ s.activity.slipsPending }}</strong>
          </router-link>
          <div class="callout">
            <span class="flex-grow-1">Bank transfers waiting for a slip</span><strong>{{ s.activity.awaitingSlip }}</strong>
          </div>
          <router-link to="/admin/courses" class="callout" :class="{ danger: s.activity.videosFailed }">
            <span class="flex-grow-1">Videos failed to encode</span><strong>{{ s.activity.videosFailed }}</strong>
          </router-link>
          <div class="callout">
            <span class="flex-grow-1">Videos still processing</span><strong>{{ s.activity.videosProcessing }}</strong>
          </div>
        </div>
      </section>

      <section class="panel pa-5 d-flex flex-column ga-3" aria-labelledby="db-h">
        <h2 id="db-h" class="h2">Database migrations</h2>
        <p v-if="!s.database.migrations" class="text-body-2 text-muted mb-0">Not available while the database cannot be reached.</p>
        <template v-else>
          <p class="text-body-2 mb-0">
            Latest applied:
            <code>{{ s.database.migrations.latest?.name ?? 'none' }}</code>
            <span v-if="s.database.migrations.latest" class="text-muted"> · {{ dateTime(s.database.migrations.latest.finishedAt) }}</span>
          </p>
          <div v-if="s.database.migrations.failed.length" class="callout danger">
            <span>Failed: <code v-for="m in s.database.migrations.failed" :key="m" class="mr-2">{{ m }}</code></span>
          </div>
          <div v-if="s.database.migrations.pending?.length" class="callout warning">
            <span>Not applied yet: <code v-for="m in s.database.migrations.pending" :key="m" class="mr-2">{{ m }}</code></span>
          </div>
          <p v-if="!s.database.migrations.failed.length && !s.database.migrations.pending?.length" class="text-body-2 text-muted mb-0">
            All migrations applied.
          </p>
        </template>
      </section>

      <section class="panel" aria-labelledby="err-h">
        <div class="panel-head"><h2 id="err-h" class="h2">Recent server errors</h2></div>
        <div v-if="!s.traffic.recentErrors.length" class="pa-5 text-body-2 text-muted">No server errors since the last restart.</div>
        <div v-else class="table-scroll">
          <table class="data-table" style="min-width: 560px">
            <caption class="sr-only">Recent server errors</caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Request</th>
                <th scope="col">Status</th>
                <th scope="col" class="text-right">Took</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(e, i) in s.traffic.recentErrors" :key="i">
                <td class="text-no-wrap">{{ dateTime(e.at) }}</td>
                <td><code>{{ e.method }} {{ e.path }}</code></td>
                <td><span class="pill danger">{{ e.status }}</span></td>
                <td class="text-right text-no-wrap">{{ e.ms }} ms</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <p class="text-caption text-muted mb-0">
        Response times and error counts are kept in the server's memory and start again at every deploy or restart
        (current count since {{ dateTime(s.traffic.since) }}). Railway's Metrics and Logs tabs keep the longer history.
      </p>
    </div>
  </div>
</template>

<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
@media (max-width: 1279px) {
  .tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 520px) {
  .tiles {
    grid-template-columns: minmax(0, 1fr);
  }
}
.tiles .stat {
  gap: 6px;
}
.tiles .pill {
  align-self: flex-start;
}
.h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.attn {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
}
.attn strong {
  font-size: 18px;
}
.rows {
  list-style: none;
  margin: 0;
  padding: 0;
}
.rows li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--ot-border);
  font-size: 14px;
}
.rows li:last-child {
  border-bottom: 0;
}
code {
  font-size: 12px;
  word-break: break-all;
}
</style>
