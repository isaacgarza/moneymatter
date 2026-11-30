<template>
  <Popover.Popover :open="isOpen" @update:open="isOpen = $event">
    <Popover.PopoverTrigger as-child>
      <UiButton>
        <PlusIcon class="size-4" />
        {{ $t('accounts.newAccount') }}
      </UiButton>
    </Popover.PopoverTrigger>
    <Popover.PopoverContent align="end" class="w-52 p-1">
      <component :is="entry.creator" v-for="entry in NEW_ACCOUNT_ENTRIES" :key="entry.key" @created="isOpen = false">
        <UiButton variant="ghost" class="w-full justify-start">
          <component :is="entry.icon" class="size-4" />
          {{ $t(entry.labelKey) }}
        </UiButton>
      </component>
    </Popover.PopoverContent>
  </Popover.Popover>
</template>

<script setup lang="ts">
import UiButton from '@/components/lib/ui/button/Button.vue';
import * as Popover from '@/components/lib/ui/popover';
import { PlusIcon } from '@lucide/vue';
import { ref } from 'vue';

import { NEW_ACCOUNT_ENTRIES } from '../new-account-entries';

const isOpen = ref(false);
</script>
