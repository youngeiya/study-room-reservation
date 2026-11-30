<script setup lang="ts">
// 서비스 로고(public/logo.svg). 정사각형이라 높이만 정한다.
withDefaults(defineProps<{ height?: number }>(), { height: 44 })
</script>

<template>
  <img
    src="/logo.svg"
    alt="자리잡"
    class="brand-logo"
    :style="{ height: `${height}px` }"
    draggable="false"
  />
</template>

<style scoped>
.brand-logo {
  width: auto;
  flex: none;
  user-select: none;
}
</style>
