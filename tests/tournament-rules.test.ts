import test from 'node:test'
import assert from 'node:assert/strict'
import { automaticRounds, nextPlayoffPairs, quarterfinalSeeds } from '../src/lib/tournament-rules'
import { generatePairings } from '../src/lib/swiss-pairing'
test('soglie Mantis e tornei di prova', () => {
  for (const [n,expected] of [[1,1],[2,1],[3,2],[4,3],[8,3],[9,4],[16,4],[17,5],[32,5],[33,6],[64,6],[65,7],[128,7],[129,8],[256,8],[257,9],[512,9],[513,10],[1024,10],[1025,11]]) assert.equal(automaticRounds(n), expected)
})
test('tavoli in classifica e BYE ultimo, mantenendo antiripetizione', () => {
  const players = Array.from({length:9}, (_,i) => ({playerId:String(i), matchPoints:30-i, tiebreaker1:0,tiebreaker2:0,tiebreaker3:0,history:i===0 ? ['1'] : []}))
  const pairs = generatePairings(2,players)
  assert.deepEqual(pairs[0],{player1Id:'0',player2Id:'2',isBye:false})
  assert.equal(pairs.at(-1)?.isBye,true)
  assert.equal(new Set(pairs.flatMap(p => [p.player1Id,p.player2Id]).filter(Boolean)).size,9)
})
test('tabellone fisso dai quarti al campione', () => {
  assert.deepEqual(quarterfinalSeeds,[[1,8],[2,7],[3,6],[4,5]])
  assert.deepEqual(nextPlayoffPairs(['1','2','3','4'],1),[['1','4'],['2','3']])
  assert.deepEqual(nextPlayoffPairs(['1','2'],2),[['1','2']])
})
