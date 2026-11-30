import { act, renderHook } from '@testing-library/react'
import { useProgress } from '@/presentation/hooks/useProgress'

describe('useProgress', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms))

  it('follows the share of the duration elapsed and stops at the end', () => {
    advance(500)
    const startedAt = performance.now()
    const { result } = renderHook(() => useProgress(startedAt, 2))

    advance(1000)
    expect(result.current).toBeCloseTo(0.5, 1)
    advance(5000)
    expect(result.current).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    ['nothing started', null, 2],
    ['an empty duration', 0, 0],
    ['a negative duration', 0, -1],
  ])('stays at zero for %s', (_, startedAt, duration) => {
    const { result } = renderHook(() => useProgress(startedAt, duration))

    advance(1000)

    expect(result.current).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('starts over for a new run and stops ticking when unmounted', () => {
    const { result, rerender, unmount } = renderHook(({ startedAt }) => useProgress(startedAt, 2), {
      initialProps: { startedAt: performance.now() as number | null },
    })
    advance(1000)

    rerender({ startedAt: performance.now() })
    expect(result.current).toBe(0)
    advance(1000)
    expect(result.current).toBeCloseTo(0.5, 1)
    rerender({ startedAt: null })
    expect(result.current).toBe(0)
    unmount()

    expect(vi.getTimerCount()).toBe(0)
  })
})
