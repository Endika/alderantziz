import { newRound, roundReducer, type Round } from '@/domain/round/round'

type Clip = string
const start = (): Round<Clip> => newRound<Clip>()

describe('roundReducer', () => {
  it('plays a full round from secret to reveal', () => {
    let round = start()
    round = roundReducer(round, { type: 'recorded', clip: 'secret' })
    round = roundReducer(round, { type: 'advanced' })
    round = roundReducer(round, { type: 'recorded', clip: 'imitation' })
    round = roundReducer(round, { type: 'advanced' })

    expect(round).toEqual({ phase: 'reveal', secret: 'secret', imitation: 'imitation' })
  })

  it.each([
    [
      { phase: 'secret', secret: 'secret', imitation: 'take' },
      { phase: 'secret', secret: null, imitation: 'take' },
    ],
    [
      { phase: 'imitate', secret: 'secret', imitation: 'take' },
      { phase: 'imitate', secret: 'secret', imitation: null },
    ],
  ] satisfies [Round<Clip>, Round<Clip>][])(
    'clears only the clip of the current phase: %j',
    (round, cleared) => {
      expect(roundReducer(round, { type: 'cleared' })).toEqual(cleared)
    },
  )

  it('ignores recordings and clears once revealed', () => {
    const revealed: Round<Clip> = { phase: 'reveal', secret: 'secret', imitation: 'take' }

    expect(roundReducer(revealed, { type: 'recorded', clip: 'late' })).toBe(revealed)
    expect(roundReducer(revealed, { type: 'cleared' })).toBe(revealed)
    expect(roundReducer(revealed, { type: 'advanced' })).toBe(revealed)
  })

  it('drops every clip on a new round', () => {
    const revealed: Round<Clip> = { phase: 'reveal', secret: 'secret', imitation: 'take' }

    expect(roundReducer(revealed, { type: 'restarted' })).toEqual(start())
  })
})
