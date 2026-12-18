<template>
  <div class="draft-route">
    <BpRecommendation :shown="true" />
  </div>
</template>

<script setup lang="ts">
import { usePageFeatureIntro } from '@main-window/shards/feature-intro/usePageFeatureIntro'

import BpRecommendation from './BpRecommendation.vue'

usePageFeatureIntro(() => 'bp')
</script>

<style scoped>
.draft-route {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
</style>
