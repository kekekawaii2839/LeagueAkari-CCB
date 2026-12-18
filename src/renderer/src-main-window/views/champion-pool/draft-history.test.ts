import type { SgpGameSummary } from '@shared/data-adapter/wrapper'
import { expect, it } from 'vitest'

import { recentRankedGames } from './draft-history'
import { draftHistory, draftHistoryKey } from './draft-metrics'

const game = (gameId: number, gameCreation: number, queueId: number, win = true) =>
  ({
    source: 'sgp',
    gameId,
    data: {
      json: {
        gameId,
        gameCreation,
        gameDuration: 1750,
        gameMode: 'CLASSIC',
        endOfGameResult: 'GameComplete',
        queueId,
        mapId: 11,
        participants: [
          {
            puuid: 'synthetic-player',
            teamPosition: 'MIDDLE',
            teamId: 100,
            championId: 103,
            gameEndedInEarlySurrender: false,
            win
          }
        ]
      }
    }
  }) as SgpGameSummary

it('merges solo/duo and flex by start time before applying the game window', () => {
  const solo = [game(5, 500, 420), game(3, 300, 420, false), game(1, 100, 420)]
  const flex = [game(4, 400, 440, false), game(2, 200, 440), game(5, 500, 420)]
  const recent = recentRankedGames([solo, flex], 3)
  expect(recent.map((item) => item.gameId)).toEqual([5, 4, 3])
  // The window counts ranked games overall, not games on this champion.
  expect(draftHistory(recent, 'synthetic-player').get(draftHistoryKey('MID', 103))).toEqual({
    games: 3,
    wins: 1
  })
})

it('drops summaries that cannot be dated instead of guessing their order', () => {
  const broken = { source: 'sgp', gameId: 9, data: {} } as unknown as SgpGameSummary
  expect(recentRankedGames([[broken, game(1, 100, 420)]], 20).map((g) => g.gameId)).toEqual([1])
})
