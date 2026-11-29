import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'

import { resolveDefaultMdbPath } from '../prisma/mantis-player-import'

test('resolves the optional legacy MDB from the sibling archive repository', () => {
  const appRoot = path.resolve('/workspace/mantis-clone')
  const previous = process.env.MANTIS_MDB_PATH
  delete process.env.MANTIS_MDB_PATH

  try {
    assert.equal(
      resolveDefaultMdbPath(appRoot),
      path.resolve('/workspace/mantis-old/Mantis/Mantis.mdb')
    )
  } finally {
    if (previous !== undefined) {
      process.env.MANTIS_MDB_PATH = previous
    }
  }
})

test('allows an explicit MDB path through MANTIS_MDB_PATH', () => {
  const previous = process.env.MANTIS_MDB_PATH
  process.env.MANTIS_MDB_PATH = '/private/archive/custom.mdb'

  try {
    assert.equal(
      resolveDefaultMdbPath('/workspace/mantis-clone'),
      '/private/archive/custom.mdb'
    )
  } finally {
    if (previous === undefined) {
      delete process.env.MANTIS_MDB_PATH
    } else {
      process.env.MANTIS_MDB_PATH = previous
    }
  }
})
