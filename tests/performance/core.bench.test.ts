import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeModule } from '../../src/core/vba/analysis/analyzer'
import { formatModule } from '../../src/core/vba/analysis/formatter'
import { readVbaProject } from '../../src/core/vba/ovba/reader'
import { writeVbaProject } from '../../src/core/vba/ovba/writer'

const fixture = new Uint8Array(readFileSync('tests/fixtures/sample.xlsm'))

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : Math.round(sorted[middle])
}

function largeModule(lines: number): string {
  const chunks: string[] = ['Option Explicit', '']
  for (let index = 0; index < lines / 12; index++) {
    chunks.push(`Public Function Fn${index}(a As Long, b As Long) As Long`)
    chunks.push('    Dim total As Long')
    chunks.push('    Dim i As Long')
    chunks.push('    For i = 1 To a')
    chunks.push('        total = total + i + b')
    chunks.push('    Next i')
    chunks.push('')
    chunks.push('    If total > 0 Then')
    chunks.push('        Fn' + index + ' = total')
    chunks.push('    Else')
    chunks.push('        Fn' + index + ' = 0')
    chunks.push('    End If')
    chunks.push('End Function')
    chunks.push('')
  }
  return chunks.join('\n')
}

describe('performance baseline', () => {
  it('reads, analyses and writes the real project within budget', async () => {
    const readTimes: number[] = []
    for (let iteration = 0; iteration < 5; iteration++) {
      const started = performance.now()
      const read = await readVbaProject(fixture, 'sample.xlsm')
      readTimes.push(performance.now() - started)
      expect(read.project.modules).toHaveLength(10)
    }

    const read = await readVbaProject(fixture, 'sample.xlsm')
    const analysisTimes: number[] = []
    for (let iteration = 0; iteration < 3; iteration++) {
      const started = performance.now()
      for (const module of read.project.modules) analyzeModule(module.content)
      analysisTimes.push(performance.now() - started)
    }

    const utils = read.project.modules.find((module) => module.name === 'Utils')!
    const writeTimes: number[] = []
    for (let iteration = 0; iteration < 3; iteration++) {
      const started = performance.now()
      await writeVbaProject(
        { container: read.vbaContainer, package: fixture, entryName: read.zipEntryName },
        read.project,
        [
          {
            module: { ...utils, content: utils.content + `\n' perf ${iteration}\n` },
            original: utils
          }
        ]
      )
      writeTimes.push(performance.now() - started)
    }

    const result = {
      fixtureBytes: fixture.length,
      modules: read.project.modules.length,
      sourceChars: read.project.modules.reduce((total, module) => total + module.content.length, 0),
      readMsMedian: median(readTimes),
      analysisAllModulesMsMedian: median(analysisTimes),
      writeSingleModuleMsMedian: median(writeTimes),
      readSamples: readTimes.map((value) => Math.round(value)),
      analysisSamples: analysisTimes.map((value) => Math.round(value)),
      writeSamples: writeTimes.map((value) => Math.round(value))
    }
    writeFileSync(join(tmpdir(), 'vbacode-perf.json'), JSON.stringify(result, null, 2))
    console.log('PERF', JSON.stringify(result))
    expect(result.readMsMedian).toBeLessThan(1500)
    expect(result.analysisAllModulesMsMedian).toBeLessThan(500)
    expect(result.writeSingleModuleMsMedian).toBeLessThan(1000)
  })

  it('handles a 5.000-line module without pathological slowdown', () => {
    const source = largeModule(5000)
    const started = performance.now()
    const diagnostics = analyzeModule(source)
    const analysisMs = performance.now() - started
    const formatStart = performance.now()
    const formatted = formatModule(source)
    const formatMs = performance.now() - formatStart
    console.log(
      'LARGE',
      JSON.stringify({
        chars: source.length,
        analysisMs: Math.round(analysisMs),
        formatMs: Math.round(formatMs),
        diagnostics: diagnostics.length
      })
    )
    expect(analysisMs).toBeLessThan(2000)
    expect(formatMs).toBeLessThan(2000)
    expect(formatted.length).toBeGreaterThan(70_000)
  })
})
