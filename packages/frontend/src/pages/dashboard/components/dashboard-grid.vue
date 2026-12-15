<script lang="ts" setup>
import { LayoutGridIcon } from '@lucide/vue';
import { useElementSize } from '@vueuse/core';
import { computed, provide, ref } from 'vue';
import { VueDraggable } from 'vue-draggable-plus';

import { useDashboardLayout } from '../composables/use-dashboard-layout';
import type { Period } from '../types';
import { getColumnCount } from '../utils/dashboard-columns';
import DashboardAddWidgetPanel from './dashboard-add-widget-panel.vue';
import DashboardWidgetSlot from './dashboard-widget-slot.vue';

defineProps<{
  currentPeriod: Period;
}>();

const {
  isEditMode,
  activeWidgets,
  draftWidgets,
  displayWidgets,
  availableWidgets,
  enterEditMode,
  saveLayout,
  cancelEdit,
  removeWidget,
  addWidget,
  resizeWidget,
  updateWidgetConfig,
  saveWidgetConfigDirect,
} = useDashboardLayout();

provide('dashboard-save-widget-config', saveWidgetConfigDirect);

defineExpose({
  isEditMode,
  enterEditMode,
  saveLayout,
  cancelEdit,
});

// The columns follow the measured width of this container, not the viewport: the sidebar takes a
// variable share of the viewport, so a viewport breakpoint fires at the wrong moments.
const containerRef = ref<HTMLElement | null>(null);
const { width: containerWidth } = useElementSize(containerRef);
const columns = computed(() => getColumnCount({ width: containerWidth.value }));

const GRID_CLASSES = 'grid gap-4 [grid-auto-flow:dense]';
// Rows get a fixed height only when widgets sit side by side; a single column keeps content height.
const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${columns.value}, minmax(0, 1fr))`,
  gridAutoRows: columns.value > 1 ? '24rem' : undefined,
}));
</script>

<template>
  <div ref="containerRef">
    <template v-if="displayWidgets.length === 0">
      <div class="text-muted-foreground flex flex-col items-center justify-center gap-3 py-20">
        <LayoutGridIcon class="size-12 opacity-50" />
        <p class="text-sm">{{ $t('dashboard.editMode.emptyState') }}</p>
      </div>
    </template>

    <!-- Edit mode: draggable grid -->
    <VueDraggable
      v-else-if="isEditMode"
      v-model="draftWidgets"
      handle=".drag-handle"
      :animation="200"
      :class="GRID_CLASSES"
      :style="gridStyle"
    >
      <DashboardWidgetSlot
        v-for="widget in draftWidgets"
        :key="widget.widgetId"
        :widget-config="widget"
        :columns="columns"
        :is-edit-mode="true"
        :can-remove="draftWidgets.length > 1"
        :current-period="currentPeriod"
        @remove="(widgetId) => removeWidget({ widgetId })"
        @resize="(widgetId, colSpan, rowSpan) => resizeWidget({ widgetId, colSpan, rowSpan })"
        @config-change="(widgetId, key, value) => updateWidgetConfig({ widgetId, key, value })"
      />
    </VueDraggable>

    <!-- Normal mode: static grid -->
    <div v-else :class="GRID_CLASSES" :style="gridStyle">
      <DashboardWidgetSlot
        v-for="widget in activeWidgets"
        :key="widget.widgetId"
        :widget-config="widget"
        :columns="columns"
        :is-edit-mode="false"
        :can-remove="false"
        :current-period="currentPeriod"
      />
    </div>

    <div v-if="isEditMode" class="mt-6">
      <DashboardAddWidgetPanel :available-widgets="availableWidgets" @add="(id) => addWidget({ widgetId: id })" />
    </div>
  </div>
</template>
