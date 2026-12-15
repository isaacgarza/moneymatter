<template>
  <div class="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
    <div v-for="i in 4" :key="i" class="flex flex-col gap-1.5">
      <div class="flex items-center justify-between gap-2">
        <div class="bg-muted h-4 w-28 animate-pulse rounded" />
        <div class="bg-muted/60 h-3.5 w-16 animate-pulse rounded" />
      </div>
      <div class="bg-muted/40 h-2 w-full animate-pulse rounded-full" />
    </div>
  </div>
</template>
