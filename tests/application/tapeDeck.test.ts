import type { Clip, Take } from '@/application/audio/port'
import { MicFailure } from '@/application/audio/port'
import { MAX_SECONDS, TapeDeck, revealTracks, type Track } from '@/application/deck/tapeDeck'
import { FakeAudio, type FakeClip } from '../fakes/fakeAudio'

/** A take whose save only finishes when the test says so. */
class SlowSaveAudio extends FakeAudio {
  saves: (() => void)[] = []
  override async record(): Promise<Take> {
    const take = await super.record()
    return {
      cancel: take.cancel,
      stop: async () => {
        await new Promise<void>((resolve) => this.saves.push(resolve))
        return take.stop()
      },
    }
  }
}

const lastTrack: Track = { id: 'last', clip: { duration: 1 }, direction: 'forward' }
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))
const playingTrack = (deck: TapeDeck): string | undefined => {
  const state = deck.getSnapshot().deck
  return state.status === 'playing' ? state.track : undefined
}
const names = (clips: Clip[]): string[] => clips.map((clip) => (clip as FakeClip).name)

describe('TapeDeck', () => {
  afterEach(() => vi.useRealTimers())

  it(`stops recording on its own after ${MAX_SECONDS} seconds`, async () => {
    vi.useFakeTimers()
    const deck = new TapeDeck(new FakeAudio())
    const clips: Clip[] = []

    await deck.record((clip) => clips.push(clip))
    expect(deck.getSnapshot().deck.status).toBe('recording')
    await vi.advanceTimersByTimeAsync(MAX_SECONDS * 1000)

    expect(deck.getSnapshot().deck.status).toBe('idle')
    expect(clips).toHaveLength(1)
  })

  it('stays saving when Stop is tapped again before the take is saved', async () => {
    const deck = new TapeDeck(new SlowSaveAudio())
    await deck.record(() => {})

    deck.stop()
    deck.stop()

    expect(deck.getSnapshot().deck.status).toBe('saving')
  })

  it('ignores a new recording while the previous take is still saving', async () => {
    const audio = new SlowSaveAudio()
    const deck = new TapeDeck(audio)
    const clips: Clip[] = []
    await deck.record((clip) => clips.push(clip))
    deck.stop()

    await deck.record((clip) => clips.push(clip))
    audio.saves.shift()?.()
    await flush()

    expect(audio.takes).toBe(1)
    expect(deck.getSnapshot().deck.status).toBe('idle')
    expect(names(clips)).toEqual(['take-1'])
  })

  it('records again once the previous take is saved', async () => {
    const deck = new TapeDeck(new FakeAudio())
    const clips: Clip[] = []

    for (let i = 0; i < 2; i++) {
      await deck.record((clip) => clips.push(clip))
      deck.stop()
      await flush()
    }

    expect(names(clips)).toEqual(['take-1', 'take-2'])
  })

  it.each([
    [new MicFailure('denied'), 'denied'],
    [new Error('boom'), 'unavailable'],
  ])('reports a failed microphone as %j and stays usable', async (failure, problem) => {
    const audio = new FakeAudio()
    audio.failure = failure
    const deck = new TapeDeck(audio)

    await deck.record(() => {})

    expect(deck.getSnapshot()).toEqual({ deck: { status: 'idle' }, problem })
  })

  it('clears the previous problem when a new recording starts', async () => {
    const audio = new FakeAudio()
    audio.failure = new MicFailure('denied')
    const deck = new TapeDeck(audio)
    await deck.record(() => {})
    audio.failure = null

    await deck.record(() => {})

    expect(deck.getSnapshot()).toMatchObject({ deck: { status: 'recording' }, problem: null })
  })

  it('ignores a second tap while the microphone is arming', async () => {
    const audio = new FakeAudio()
    const deck = new TapeDeck(audio)

    const arming = deck.record(() => {})
    expect(deck.getSnapshot().deck.status).toBe('arming')
    await deck.record(() => {})
    await arming

    expect(audio.takes).toBe(1)
  })

  it('does not play while a take is being recorded', async () => {
    const audio = new FakeAudio()
    const deck = new TapeDeck(audio)
    await deck.record(() => {})

    await deck.play(revealTracks({ duration: 1 }, { duration: 1 }))

    expect(audio.played).toEqual([])
    expect(deck.getSnapshot().deck.status).toBe('recording')
  })

  it('reports a take that fails to save and returns to idle', async () => {
    const audio = new FakeAudio()
    const record = audio.record.bind(audio)
    audio.record = async () => ({
      ...(await record()),
      stop: () => Promise.reject(new Error('disk full')),
    })
    const deck = new TapeDeck(audio)
    await deck.record(() => {})

    deck.stop()
    await flush()

    expect(deck.getSnapshot()).toEqual({ deck: { status: 'idle' }, problem: 'saving' })
  })

  it.each([
    ['stops', (deck: TapeDeck) => deck.stop()],
    ['is released', (deck: TapeDeck) => deck.release()],
  ])('forgets the cap of a take that %s', async (_, close) => {
    vi.useFakeTimers()
    const deck = new TapeDeck(new FakeAudio())
    await deck.record(() => {})
    await vi.advanceTimersByTimeAsync((MAX_SECONDS * 1000) / 2)
    close(deck)
    await vi.advanceTimersByTimeAsync(0)
    await deck.record(() => {})

    await vi.advanceTimersByTimeAsync((MAX_SECONDS * 1000) / 2)

    expect(deck.getSnapshot().deck.status).toBe('recording')
  })

  it('notifies subscribers until they unsubscribe', async () => {
    const deck = new TapeDeck(new FakeAudio())
    const listener = vi.fn()
    const unsubscribe = deck.subscribe(listener)

    await deck.record(() => {})
    const calls = listener.mock.calls.length
    unsubscribe()
    deck.release()

    expect(calls).toBeGreaterThan(0)
    expect(listener).toHaveBeenCalledTimes(calls)
  })

  it('plays a playlist in order and returns to idle', async () => {
    const audio = new FakeAudio()
    const deck = new TapeDeck(audio)
    const secret = { duration: 1, name: 'secret' }
    const imitation = { duration: 1, name: 'imitation' }

    const done = deck.play(revealTracks(secret, imitation))
    const tracks = [playingTrack(deck)]
    audio.finishPlayback()
    await flush()
    tracks.push(playingTrack(deck))
    audio.finishPlayback()
    await done

    expect(tracks).toEqual(['original', 'imitation'])
    expect(audio.playlist).toEqual(['secret forward', 'imitation backward'])
    expect(deck.getSnapshot().deck.status).toBe('idle')
  })

  it('does not start the next track once the playlist is stopped', async () => {
    const audio = new FakeAudio()
    const deck = new TapeDeck(audio)
    const clip = { duration: 1, name: 'clip' }

    const done = deck.play(revealTracks(clip, clip))
    deck.stop()
    await done

    expect(audio.playlist).toEqual(['clip forward'])
    expect(deck.getSnapshot().deck.status).toBe('idle')
  })

  it.each([
    ['records', (deck: TapeDeck) => deck.record(() => {}), 'recording'],
    [
      'plays',
      (deck: TapeDeck) => deck.play(revealTracks({ duration: 1 }, { duration: 1 })),
      'playing',
    ],
  ])('silences the playlist when the deck %s again', async (_, interrupt, status) => {
    const deck = new TapeDeck(new FakeAudio())
    let ended = false
    void deck.play([lastTrack]).then(() => (ended = true))

    void interrupt(deck)
    await flush()

    expect(ended).toBe(true)
    expect(deck.getSnapshot().deck.status).toBe(status)
  })

  it('silences the playlist on release', async () => {
    const deck = new TapeDeck(new FakeAudio())
    let ended = false
    void deck.play([lastTrack]).then(() => (ended = true))

    deck.release()
    await flush()

    expect(ended).toBe(true)
  })

  it('cancels the open take on release', async () => {
    let cancelled = false
    const audio = new FakeAudio()
    const record = audio.record.bind(audio)
    audio.record = async () => ({ ...(await record()), cancel: () => (cancelled = true) })
    const deck = new TapeDeck(audio)
    await deck.record(() => {})

    deck.release()

    expect(cancelled).toBe(true)
    expect(deck.getSnapshot().deck.status).toBe('idle')
  })
})
