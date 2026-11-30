import { renderHook } from '@testing-library/react'
import { useDeck } from '@/presentation/hooks/useDeck'
import { FakeAudio } from '../fakes/fakeAudio'

describe('useDeck', () => {
  it('cancels the open take when the UI goes away', async () => {
    let cancelled = false
    const audio = new FakeAudio()
    const record = audio.record.bind(audio)
    audio.record = async () => ({ ...(await record()), cancel: () => (cancelled = true) })
    const { result, unmount } = renderHook(() => useDeck(audio))
    await result.current.record(() => {})

    unmount()

    expect(cancelled).toBe(true)
  })
})
