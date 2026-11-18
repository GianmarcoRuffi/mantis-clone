import assert from 'node:assert/strict'
import test from 'node:test'
import { validPassword } from '../src/lib/password-policy'

test('le nuove password richiedono sei caratteri, una maiuscola e un simbolo', () => {
  for (const value of ['Abcde!', 'Àbcde€', '1234_A', 'ABCD!!']) assert.ok(validPassword(value))
  for (const value of ['Abcd!', 'abcdef!', 'Abc123', 'Abcde ', 'A!😀😀', 'A!' + 'a'.repeat(255)]) {
    assert.equal(validPassword(value), false)
  }
})
