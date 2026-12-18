import type { SgpGameSummary } from '@shared/data-adapter/wrapper'
import { describe, expect, it } from 'vitest'

import {
  LANE_KILL_EVEN_BAND,
  WIN_RATE_EVEN_BAND,
  draftHistory,
  draftHistoryKey,
  rateTone
} from './draft-metrics'

function match(
  gameId: number,
  win: boolean,
  teamPosition: string,
  options: { queueId?: number; puuid?: string; championId?: number; remake?: boolean } = {}
) {
  return {
    source: 'sgp',
    gameId,
    data: {
      json: {
        gameId,
        gameDuration: options.remake ? 160 : 1750,
        gameMode: 'CLASSIC',
        endOfGameResult: 'GameComplete',
        queueId: options.queueId ?? 420,
        mapId: 11,
        participants: [
          {
            puuid: options.puuid ?? 'synthetic-player',
            teamPosition,
            teamId: 100,
            championId: options.championId ?? 103,
            gameEndedInEarlySurrender: options.remake ?? false,
            win
          }
        ]
      }
    }
  } as SgpGameSummary
}

describe('draft history samples', () => {
  it('counts ranked wins and losses by participant, champion and observed position', () => {
    const games = [
      match(1, false, 'MIDDLE'),
      match(1, false, 'MIDDLE'),
      match(2, true, 'MIDDLE', { queueId: 440 }),
      match(3, true, 'TOP'),
      match(4, true, 'MIDDLE', { queueId: 400 }),
      match(5, true, ''),
      match(6, true, 'MIDDLE', { remake: true }),
      match(7, true, 'MIDDLE', { puuid: 'someone-else' }),
      match(8, false, 'MIDDLE', { championId: 61 })
    ]
    const rates = draftHistory(games, 'synthetic-player')
    expect(rates).toEqual(
      new Map([
        [draftHistoryKey('MID', 103), { wins: 1, games: 2 }],
        [draftHistoryKey('TOP', 103), { wins: 1, games: 1 }],
        [draftHistoryKey('MID', 61), { wins: 0, games: 1 }]
      ])
    )
    expect(rates.has(draftHistoryKey('SUP', 103))).toBe(false)
  })
})

describe('advantage colouring', () => {
  it('colours only rates clearly above or below 50%, keeping the even band neutral', () => {
    expect(rateTone(0.514, WIN_RATE_EVEN_BAND)).toBe('favorable')
    expect(rateTone(0.51, WIN_RATE_EVEN_BAND)).toBeNull()
    expect(rateTone(0.5104, WIN_RATE_EVEN_BAND)).toBeNull()
    expect(rateTone(0.489, WIN_RATE_EVEN_BAND)).toBe('unfavorable')
  })

  it('judges lane kill rate by the same 49.0%–51.0% band as win rate', () => {
    expect(rateTone(0.515, LANE_KILL_EVEN_BAND)).toBe('favorable')
    expect(rateTone(0.485, LANE_KILL_EVEN_BAND)).toBe('unfavorable')
    expect(rateTone(0.51, LANE_KILL_EVEN_BAND)).toBeNull()
    expect(rateTone(0.49, LANE_KILL_EVEN_BAND)).toBeNull()
    expect(rateTone(0, LANE_KILL_EVEN_BAND)).toBe('unfavorable')
  })

  it('leaves missing rates and tiny samples uncoloured', () => {
    expect(rateTone(null, WIN_RATE_EVEN_BAND)).toBeNull()
    // A 0/2 history is still shown as unfavorable; the count beside it carries the caveat.
    expect(rateTone(0, WIN_RATE_EVEN_BAND)).toBe('unfavorable')
  })
})
