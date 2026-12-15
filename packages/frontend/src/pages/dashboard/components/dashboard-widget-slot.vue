<script lang="ts" setup>
import type { DashboardWidgetConfig } from '@/api/user-settings';
import { Button } from '@/components/lib/ui/button';
import { DesktopOnlyTooltip } from '@/components/lib/ui/tooltip';
import WidgetSkeleton from '@/components/widgets/components/widget-skeleton.vue';
import type { WidgetConfigOption, WidgetSize } from '@/components/widgets/widget-registry';
import { WIDGET_REGISTRY } from '@/components/widgets/widget-registry';
import { cn } from '@/lib/utils';
import { GripVerticalIcon, XIcon } from '@lucide/vue';
import { computed, h, provide, toRef } from 'vue';

import type { Period } from '../types';
import { clampColSpan, getFittingSizes } from '../utils/dashboard-columns';
import { getWidgetComponent } from '../utils/widget-component-cache';

const props = defineProps<{
  widgetConfig: DashboardWidgetConfig;
  /** Column count of the grid this slot sits in; the stored colSpan is clamped to it. */
  columns: number;
  isEditMode: boolean;
  canRemove: boolean;
  currentPeriod: Period;
}>();

const emit = defineEmits<{
  remove: [widgetId: string];
  resize: [widgetId: string, colSpan: number, rowSpan: number];
  'config-change': [widgetId: string, key: string, value: unknown];
}>();

provide('dashboard-widget-stretch', true);
provide('dashboard-widget-config', toRef(props, 'widgetConfig'));

const def = computed(() => WIDGET_REGISTRY[props.widgetConfig.widgetId]);

const asyncComponent = computed(() => {
  const definition = def.value;
  if (!definition) return null;
  return getWidgetComponent({
    widgetId: definition.id,
    loader: definition.component,
    loadingComponent: () => h(WidgetSkeleton, { skeleton: definition.skeleton }),
  });
});

const ROW_SPAN_CLASSES: Record<number, string> = {
  1: '',
  2: 'row-span-2',
};

const colSpanStyle = computed(() => ({
  gridColumn: `span ${clampColSpan({ colSpan: props.widgetConfig.colSpan, columns: props.columns })}`,
}));
const fittingSizes = computed(() =>
  def.value ? getFittingSizes({ sizes: def.value.allowedSizes, columns: props.columns }) : [],
);
const rowSpanClass = computed(() => ROW_SPAN_CLASSES[props.widgetConfig.rowSpan ?? 1] ?? '');

const componentProps = computed(() => {
  if (!def.value) return {};
  return def.value.needsPeriod ? { selectedPeriod: props.currentPeriod } : {};
});

const isSizeActive = (size: WidgetSize) =>
  props.widgetConfig.colSpan === size.colSpan && (props.widgetConfig.rowSpan ?? 1) === size.rowSpan;

const isConfigChoiceActive = ({ option, value }: { option: WidgetConfigOption; value: string }) =>
  (props.widgetConfig.config?.[option.key] ?? option.defaultValue ?? '') === value;
</script>

<template>
  <div
    v-if="def"
    :data-widget-id="widgetConfig.widgetId"
    :class="['relative h-full', rowSpanClass]"
    :style="colSpanStyle"
  >
    <!-- Edit-mode only: always-on isolation would trap widgets' fixed z-50 panels
         (spike-transactions-panel, balance-trend tooltip) under the header. -->
    <div :class="cn('h-full', isEditMode && 'relative isolate')" :inert="isEditMode">
      <component :is="asyncComponent" v-bind="componentProps" />
    </div>

    <!-- Edit overlay -->
    <div
      v-if="isEditMode"
      class="border-primary/50 pointer-events-none absolute inset-0 z-(--z-over-default) rounded-lg border-2 border-dashed"
    >
      <!-- Bottom toolbar -->
      <div
        class="bg-background/80 pointer-events-auto absolute right-0 bottom-0 left-0 flex items-center justify-between rounded-b-lg border-t px-2 py-1.5 backdrop-blur-sm"
      >
        <!-- Drag handle -->
        <div class="drag-handle cursor-grab p-1 active:cursor-grabbing">
          <GripVerticalIcon class="text-muted-foreground size-6" />
        </div>

        <div class="flex items-center gap-2">
          <!-- Size buttons -->
          <div v-if="fittingSizes.length > 1" class="flex items-center gap-0.5 rounded-md border p-0.5">
            <button
              v-for="size in fittingSizes"
              :key="`${size.colSpan}x${size.rowSpan}`"
              :class="[
                'rounded px-2 py-0.5 text-xs transition-colors',
                isSizeActive(size) ? 'bg-primary text-primary-foreground' : 'hover:bg-hover text-muted-foreground',
              ]"
              :aria-pressed="isSizeActive(size)"
              @click="emit('resize', widgetConfig.widgetId, size.colSpan, size.rowSpan)"
            >
              {{ size.label }}
            </button>
          </div>

          <!-- Config option buttons -->
          <div
            v-for="option in def.configOptions ?? []"
            :key="option.key"
            role="group"
            :aria-label="$t(option.label)"
            class="flex items-center gap-0.5 rounded-md border p-0.5"
          >
            <button
              v-for="choice in option.choices"
              :key="choice.value"
              :class="[
                'rounded px-2 py-0.5 text-xs transition-colors',
                isConfigChoiceActive({ option, value: choice.value })
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-hover text-muted-foreground',
              ]"
              :aria-pressed="isConfigChoiceActive({ option, value: choice.value })"
              @click="emit('config-change', widgetConfig.widgetId, option.key, choice.value)"
            >
              {{ $t(choice.label) }}
            </button>
          </div>
        </div>

        <DesktopOnlyTooltip :content="$t('dashboard.editMode.removeWidget')">
          <Button
            variant="destructive"
            size="icon-sm"
            :disabled="!canRemove"
            :aria-label="$t('dashboard.editMode.removeWidget')"
            @click="emit('remove', widgetConfig.widgetId)"
          >
            <XIcon class="size-3.5" />
          </Button>
        </DesktopOnlyTooltip>
      </div>
    </div>
  </div>
</template>
