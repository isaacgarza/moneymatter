<template>
  <nav v-if="items.length > 0" :aria-label="$t('breadcrumbs.navLabel')" class="min-w-0">
    <ol class="flex min-w-0 items-center gap-1.5 text-sm">
      <li
        v-for="(item, index) in items"
        :key="item.key"
        :class="[
          'flex min-w-0 items-center gap-1.5',
          // Phones fit the parent and the current page only; earlier ancestors return from `sm`.
          index < items.length - 2 && 'hidden sm:flex',
        ]"
      >
        <ChevronRightIcon v-if="index > 0" class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        <RouterLink
          v-if="item.location"
          :to="item.location"
          class="text-muted-foreground hover:text-foreground truncate transition-colors"
        >
          {{ item.label }}
        </RouterLink>
        <span
          v-else
          class="text-foreground truncate font-medium"
          :aria-current="index === items.length - 1 ? 'page' : undefined"
        >
          {{ item.label }}
        </span>
      </li>
    </ol>
  </nav>
</template>

<script setup lang="ts">
import { useBreadcrumbs } from '@/composable/use-breadcrumbs';
import { ChevronRightIcon } from '@lucide/vue';
import { RouterLink } from 'vue-router';

const { items } = useBreadcrumbs();
</script>
