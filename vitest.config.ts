import { defineConfig } from 'vitest/config'

// Integration and performance suites both read and write real .xlsm packages and
// measure wall-clock budgets. Running files in parallel makes those numbers depend
// on unrelated CPU/disk contention, so the suite runs one file at a time. The
// budgets themselves are unchanged.
export default defineConfig({
  test: {
    fileParallelism: false
  }
})
