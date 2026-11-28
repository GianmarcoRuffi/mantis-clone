import assert from 'node:assert/strict'
import test from 'node:test'

import { parsePlayerProfile, toRatingPlayerPayload } from '../src/lib/player-profile'

test('normalizza i campi anagrafici locali mantenendo la data come giorno civile', () => {
  const form = new FormData()
  form.set('isLocal', 'true')
  form.set('address', 'Via delle Carte 10')
  form.set('city', 'Bologna')
  form.set('state', 'BO')
  form.set('postalCode', '40100')
  form.set('country', 'Italia')
  form.set('dateOfBirth', '2001-02-03')
  form.set('gender', 'F')
  form.set('primaryPhone', '+39 051 000000')
  form.set('secondaryPhone', '')
  form.set('primaryEmail', 'giocatrice@example.test')
  form.set('secondaryEmail', '  ')

  const result = parsePlayerProfile(form)

  assert.deepEqual(result, {
    ok: true,
    data: {
      isLocal: true,
      address: 'Via delle Carte 10',
      city: 'Bologna',
      state: 'BO',
      postalCode: '40100',
      country: 'Italia',
      dateOfBirth: new Date('2001-02-03T00:00:00.000Z'),
      gender: 'F',
      primaryPhone: '+39 051 000000',
      secondaryPhone: null,
      primaryEmail: 'giocatrice@example.test',
      secondaryEmail: null,
    },
  })
})

test('accetta i campi locali vuoti senza inventare valori', () => {
  const result = parsePlayerProfile(new FormData())

  assert.deepEqual(result, {
    ok: true,
    data: {
      isLocal: false,
      address: null,
      city: null,
      state: null,
      postalCode: null,
      country: null,
      dateOfBirth: null,
      gender: null,
      primaryPhone: null,
      secondaryPhone: null,
      primaryEmail: null,
      secondaryEmail: null,
    },
  })
})

test('rifiuta date impossibili e valori di sesso non supportati dal form legacy', () => {
  const invalidDate = new FormData()
  invalidDate.set('dateOfBirth', '2021-02-29')
  assert.deepEqual(parsePlayerProfile(invalidDate), { ok: false })

  const invalidGender = new FormData()
  invalidGender.set('gender', 'X')
  assert.deepEqual(parsePlayerProfile(invalidGender), { ok: false })
})

test('non include i dati personali locali nel payload della classifica', () => {
  const player = {
    id: 'player-1',
    firstName: 'Ada',
    lastName: 'Carte',
    udeId: '123456789',
    address: 'Via riservata 1',
    primaryPhone: '+39 000 000',
    primaryEmail: 'private@example.test',
  }

  assert.deepEqual(toRatingPlayerPayload(player), {
    local: 'player-1',
    name: 'Carte Ada',
    official: '123456789',
    link: '',
  })
  assert.doesNotMatch(JSON.stringify(toRatingPlayerPayload(player)), /Via riservata|private@example|000 000/)
})
