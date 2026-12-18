<template>
  <div class="camp-composition">
    <table class="camp-table" data-pinned-header>
      <thead>
        <tr>
          <th scope="col">{{ jungleText('campOwner') }}</th>
          <th v-for="(_, camp) in campIds" :key="camp" scope="col">
            {{ jungleText(`camp${camp}` as 'camp0') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="owner in complete ? [0, 1, 2] : [0, 1]" :key="owner">
          <th scope="row">
            {{ jungleText(owner === 0 ? 'own' : owner === 1 ? 'enemy' : 'unknown') }}
          </th>
          <td v-for="(_, camp) in campIds" :key="camp">
            <b>{{
              evidence.camps ? jungleText('count', { count: evidence.counts[camp][owner] }) : '—'
            }}</b
            ><span>{{ formatMetric(jointRate(evidence, camp, owner), 'pct') }}</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<script setup lang="ts">
import { formatMetric } from '../metric-defs'
import { campIds, jointRate, type JungleEvidence } from './analysis'
import { useJungleText } from './copy'
const jungleText = useJungleText()
defineProps<{ evidence: JungleEvidence; complete?: boolean }>()
</script>
<style scoped>
.camp-composition {
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.camp-table {
  width: 100%;
  min-width: 590px;
  table-layout: fixed;
  /* The pinned header moves (the owning view's useStickyTableHeader); cells own their borders. */
  border-collapse: separate;
  border-spacing: 0;
  font-size: 14px;
}
.camp-table th,
.camp-table td {
  padding: 8px 4px;
  border-top: 1px solid var(--ma-grid);
  text-align: right;
  vertical-align: middle;
}
/* The header carries the line under it, so the line stays with the header while pinned. */
.camp-table thead th {
  position: relative;
  z-index: 3;
  transform: translateY(var(--ma-table-header-offset, 0px));
  border-top: 0;
  border-bottom: 1px solid var(--ma-grid);
  background: var(--la-color-bg-primary);
}
.camp-table tbody tr:first-child > * {
  border-top: 0;
}
.camp-table th:first-child {
  width: 85px;
  text-align: left;
  position: sticky;
  left: var(--jungle-sticky-width, 200px);
  background: var(--la-color-bg-primary);
  z-index: 2;
}
.camp-table thead th:first-child {
  z-index: 4;
}
.camp-table td b {
  font-size: 14px;
  white-space: nowrap;
  font-weight: 600;
  margin-right: 8px;
}
.camp-table td span {
  font-size: 14px;
  color: var(--ma-muted);
  font-weight: 400;
  white-space: nowrap;
}
</style>
