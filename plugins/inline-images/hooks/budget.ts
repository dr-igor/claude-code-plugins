export function shareBudget(total: number, wanted: readonly number[]): readonly number[] {
  const share = Math.floor(total / wanted.length)
  const isModest = wanted.map(bytes => bytes <= share)
  const greedy = wanted.filter((_, index) => !isModest[index])
  if (greedy.length === 0 || greedy.length === wanted.length) return wanted.map(() => share)

  const spent = wanted.reduce((sum, bytes, index) => sum + (isModest[index] ? bytes : 0), 0)
  const greedyShares = shareBudget(total - spent, greedy).values()
  return wanted.map((bytes, index) =>
    isModest[index] ? bytes : (greedyShares.next().value ?? share),
  )
}
