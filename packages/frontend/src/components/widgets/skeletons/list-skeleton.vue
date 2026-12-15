<template>
  <div class="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
    <div v-for="i in 6" :key="i" class="flex items-center justify-between gap-3">
      <div class="bg-muted h-4 animate-pulse rounded" :class="i % 2 ? 'w-32' : 'w-24'" />
      <div class="bg-muted/60 h-4 w-16 animate-pulse rounded" />
    </div>
  </div>
</template>
