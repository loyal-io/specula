import { createMemorySpeculaApi } from './memory-specula-api.ts'
import { runSpeculaApiContract } from './specula-api.contract.ts'

runSpeculaApiContract('memória', (seed) => Promise.resolve(createMemorySpeculaApi(seed)))
